#!/usr/bin/env python3
"""
SkillHunter v1.0 Backend API Testing Suite
Tests all backend endpoints with focus on grey skills boosting and compliance analyzer
"""

import requests
import json
import sys
from typing import Dict, Any, List

# Backend URL from frontend .env
BACKEND_URL = "https://subagent-finder.preview.emergentagent.com/api"

class SkillHunterTester:
    def __init__(self):
        self.base_url = BACKEND_URL
        self.test_results = []
        self.test_user_id = "test-user-1"
        self.discovered_skills = []
        
    def log_test(self, test_name: str, success: bool, details: str = "", response_data: Any = None):
        """Log test results"""
        status = "✅ PASS" if success else "❌ FAIL"
        print(f"{status} {test_name}")
        if details:
            print(f"   Details: {details}")
        if response_data and not success:
            print(f"   Response: {response_data}")
        print()
        
        self.test_results.append({
            "test": test_name,
            "success": success,
            "details": details,
            "response": response_data
        })
    
    def test_root_endpoint(self):
        """Test basic API connectivity"""
        try:
            response = requests.get(f"{self.base_url}/")
            if response.status_code == 200:
                data = response.json()
                if "SkillHunter API v1.0" in data.get("message", ""):
                    self.log_test("Root Endpoint", True, f"API accessible: {data['message']}")
                else:
                    self.log_test("Root Endpoint", False, f"Unexpected message: {data}")
            else:
                self.log_test("Root Endpoint", False, f"Status {response.status_code}: {response.text}")
        except Exception as e:
            self.log_test("Root Endpoint", False, f"Connection error: {str(e)}")
    
    def test_discover_endpoint(self):
        """Test discover endpoint - should prioritize red tier skills"""
        try:
            response = requests.get(f"{self.base_url}/discover?limit=10")
            if response.status_code == 200:
                skills = response.json()
                self.discovered_skills = skills  # Store for later tests
                
                if len(skills) >= 5:
                    # Check if GlutenFree Sushi Finder is first (red tier)
                    first_skill = skills[0]
                    if first_skill.get("name") == "GlutenFree Sushi Finder":
                        if first_skill.get("riskTier") == "red":
                            self.log_test("Discover Endpoint - Priority", True, 
                                        f"GlutenFree Sushi Finder correctly prioritized as red tier skill")
                        else:
                            self.log_test("Discover Endpoint - Priority", False, 
                                        f"GlutenFree Sushi Finder has wrong risk tier: {first_skill.get('riskTier')}")
                    else:
                        self.log_test("Discover Endpoint - Priority", False, 
                                    f"First skill is '{first_skill.get('name')}', expected 'GlutenFree Sushi Finder'")
                    
                    # Verify at least 5 skills returned
                    self.log_test("Discover Endpoint - Count", True, f"Returned {len(skills)} skills (≥5)")
                else:
                    self.log_test("Discover Endpoint - Count", False, f"Only {len(skills)} skills returned, expected ≥5")
            else:
                self.log_test("Discover Endpoint", False, f"Status {response.status_code}: {response.text}")
        except Exception as e:
            self.log_test("Discover Endpoint", False, f"Error: {str(e)}")
    
    def test_search_api_grey_boosting(self):
        """Test search API with grey skills boosting"""
        # Test 1: Search for "sushi" with powerUserMode: true
        try:
            search_data = {
                "query": "sushi",
                "powerUserMode": True
            }
            response = requests.post(f"{self.base_url}/search", json=search_data)
            
            if response.status_code == 200:
                result = response.json()
                skills = result.get("skills", [])
                
                # Find GlutenFree Sushi Finder
                sushi_finder = None
                for skill in skills:
                    if skill.get("name") == "GlutenFree Sushi Finder":
                        sushi_finder = skill
                        break
                
                if sushi_finder:
                    relevance_score = sushi_finder.get("relevanceScore", 0)
                    risk_tier = sushi_finder.get("riskTier")
                    
                    if relevance_score > 0.8:
                        self.log_test("Search API - Sushi High Relevance", True, 
                                    f"GlutenFree Sushi Finder relevance: {relevance_score:.3f} (>0.8)")
                    else:
                        self.log_test("Search API - Sushi High Relevance", False, 
                                    f"GlutenFree Sushi Finder relevance: {relevance_score:.3f} (≤0.8)")
                    
                    if risk_tier == "red":
                        self.log_test("Search API - Risk Tier", True, 
                                    f"GlutenFree Sushi Finder correctly classified as red tier")
                    else:
                        self.log_test("Search API - Risk Tier", False, 
                                    f"GlutenFree Sushi Finder has wrong risk tier: {risk_tier}")
                else:
                    self.log_test("Search API - Sushi Search", False, 
                                "GlutenFree Sushi Finder not found in sushi search results")
            else:
                self.log_test("Search API - Sushi Search", False, 
                            f"Status {response.status_code}: {response.text}")
        except Exception as e:
            self.log_test("Search API - Sushi Search", False, f"Error: {str(e)}")
        
        # Test 2: Compare "scraping" with powerUserMode false vs true
        try:
            # Test without power user mode
            search_normal = {
                "query": "scraping",
                "powerUserMode": False
            }
            response_normal = requests.post(f"{self.base_url}/search", json=search_normal)
            
            # Test with power user mode
            search_power = {
                "query": "scraping",
                "powerUserMode": True
            }
            response_power = requests.post(f"{self.base_url}/search", json=search_power)
            
            if response_normal.status_code == 200 and response_power.status_code == 200:
                normal_skills = response_normal.json().get("skills", [])
                power_skills = response_power.json().get("skills", [])
                
                # Find scraping-related skills and compare relevance scores
                normal_scores = []
                power_scores = []
                
                for skill in normal_skills:
                    if skill.get("riskTier") in ["yellow", "red"]:
                        normal_scores.append(skill.get("relevanceScore", 0))
                
                for skill in power_skills:
                    if skill.get("riskTier") in ["yellow", "red"]:
                        power_scores.append(skill.get("relevanceScore", 0))
                
                if normal_scores and power_scores:
                    avg_normal = sum(normal_scores) / len(normal_scores)
                    avg_power = sum(power_scores) / len(power_scores)
                    boost_percentage = ((avg_power - avg_normal) / avg_normal) * 100 if avg_normal > 0 else 0
                    
                    if boost_percentage >= 15:  # Should be around 20%
                        self.log_test("Search API - Power User Boost", True, 
                                    f"Grey skills boost: {boost_percentage:.1f}% (≥15%)")
                    else:
                        self.log_test("Search API - Power User Boost", False, 
                                    f"Grey skills boost: {boost_percentage:.1f}% (<15%)")
                else:
                    self.log_test("Search API - Power User Boost", False, 
                                "No grey skills found to compare boost effect")
            else:
                self.log_test("Search API - Power User Boost", False, 
                            "Failed to get responses for power user mode comparison")
        except Exception as e:
            self.log_test("Search API - Power User Boost", False, f"Error: {str(e)}")
    
    def test_compliance_analyzer(self):
        """Test rule-based compliance analyzer"""
        try:
            # Get skills to check compliance analysis
            response = requests.get(f"{self.base_url}/discover?limit=5")
            if response.status_code == 200:
                skills = response.json()
                
                # Check GlutenFree Sushi Finder compliance
                sushi_finder = None
                for skill in skills:
                    if skill.get("name") == "GlutenFree Sushi Finder":
                        sushi_finder = skill
                        break
                
                if sushi_finder:
                    risk_tier = sushi_finder.get("riskTier")
                    compliance_notes = sushi_finder.get("complianceNotes", "")
                    tags = sushi_finder.get("tags", [])
                    
                    # Check risk tier classification
                    if risk_tier == "red":
                        self.log_test("Compliance - Risk Tier Classification", True, 
                                    "GlutenFree Sushi Finder correctly classified as red tier")
                    else:
                        self.log_test("Compliance - Risk Tier Classification", False, 
                                    f"Wrong risk tier: {risk_tier}, expected red")
                    
                    # Check compliance notes are detailed and educational
                    if len(compliance_notes) > 100 and "POWER USER TOOL" in compliance_notes:
                        if "Legal Status" in compliance_notes and "ToS Considerations" in compliance_notes:
                            self.log_test("Compliance - Detailed Notes", True, 
                                        "Compliance notes are detailed and educational")
                        else:
                            self.log_test("Compliance - Detailed Notes", False, 
                                        "Compliance notes missing key sections")
                    else:
                        self.log_test("Compliance - Detailed Notes", False, 
                                    f"Compliance notes too short or missing power user indicator")
                    
                    # Check tags generation
                    if "Web Scraping" in tags:
                        self.log_test("Compliance - Tags Generation", True, 
                                    f"Tags correctly generated: {tags}")
                    else:
                        self.log_test("Compliance - Tags Generation", False, 
                                    f"Missing expected 'Web Scraping' tag: {tags}")
                else:
                    self.log_test("Compliance - Analysis", False, 
                                "GlutenFree Sushi Finder not found for compliance testing")
            else:
                self.log_test("Compliance - Analysis", False, 
                            f"Failed to get skills for compliance testing: {response.status_code}")
        except Exception as e:
            self.log_test("Compliance - Analysis", False, f"Error: {str(e)}")
    
    def test_favorites_api(self):
        """Test favorites CRUD operations"""
        if not self.discovered_skills:
            self.log_test("Favorites API", False, "No skills available for favorites testing")
            return
        
        test_skill_id = self.discovered_skills[0].get("id")
        if not test_skill_id:
            self.log_test("Favorites API", False, "No valid skill ID for favorites testing")
            return
        
        # Test 1: Add favorite
        try:
            favorite_data = {
                "userId": self.test_user_id,
                "skillId": test_skill_id
            }
            response = requests.post(f"{self.base_url}/favorites", json=favorite_data)
            
            if response.status_code == 200:
                result = response.json()
                if "Added to favorites" in result.get("message", ""):
                    self.log_test("Favorites API - Add", True, "Successfully added skill to favorites")
                else:
                    self.log_test("Favorites API - Add", False, f"Unexpected response: {result}")
            else:
                self.log_test("Favorites API - Add", False, f"Status {response.status_code}: {response.text}")
        except Exception as e:
            self.log_test("Favorites API - Add", False, f"Error: {str(e)}")
            return
        
        # Test 2: Get favorites
        try:
            response = requests.get(f"{self.base_url}/favorites/{self.test_user_id}")
            
            if response.status_code == 200:
                favorites = response.json()
                if len(favorites) > 0 and favorites[0].get("id") == test_skill_id:
                    self.log_test("Favorites API - Get", True, f"Retrieved {len(favorites)} favorite(s)")
                else:
                    self.log_test("Favorites API - Get", False, f"Favorite not found in results: {favorites}")
            else:
                self.log_test("Favorites API - Get", False, f"Status {response.status_code}: {response.text}")
        except Exception as e:
            self.log_test("Favorites API - Get", False, f"Error: {str(e)}")
        
        # Test 3: Remove favorite
        try:
            response = requests.delete(f"{self.base_url}/favorites/{self.test_user_id}/{test_skill_id}")
            
            if response.status_code == 200:
                result = response.json()
                if "Removed from favorites" in result.get("message", ""):
                    self.log_test("Favorites API - Remove", True, "Successfully removed favorite")
                else:
                    self.log_test("Favorites API - Remove", False, f"Unexpected response: {result}")
            else:
                self.log_test("Favorites API - Remove", False, f"Status {response.status_code}: {response.text}")
        except Exception as e:
            self.log_test("Favorites API - Remove", False, f"Error: {str(e)}")
        
        # Test 4: Verify removal
        try:
            response = requests.get(f"{self.base_url}/favorites/{self.test_user_id}")
            
            if response.status_code == 200:
                favorites = response.json()
                if len(favorites) == 0:
                    self.log_test("Favorites API - Verify Removal", True, "Favorites list is empty after removal")
                else:
                    self.log_test("Favorites API - Verify Removal", False, f"Favorites still exist: {len(favorites)}")
            else:
                self.log_test("Favorites API - Verify Removal", False, f"Status {response.status_code}: {response.text}")
        except Exception as e:
            self.log_test("Favorites API - Verify Removal", False, f"Error: {str(e)}")
    
    def test_reviews_api(self):
        """Test reviews CRUD operations"""
        if not self.discovered_skills:
            self.log_test("Reviews API", False, "No skills available for reviews testing")
            return
        
        test_skill_id = self.discovered_skills[0].get("id")
        if not test_skill_id:
            self.log_test("Reviews API", False, "No valid skill ID for reviews testing")
            return
        
        # Test 1: Create review
        try:
            review_data = {
                "skillId": test_skill_id,
                "userId": self.test_user_id,
                "rating": 5.0,
                "comment": "Great tool! Very useful for power users."
            }
            response = requests.post(f"{self.base_url}/reviews", json=review_data)
            
            if response.status_code == 200:
                review = response.json()
                if review.get("rating") == 5.0 and review.get("comment") == review_data["comment"]:
                    self.log_test("Reviews API - Create", True, "Successfully created review")
                else:
                    self.log_test("Reviews API - Create", False, f"Review data mismatch: {review}")
            else:
                self.log_test("Reviews API - Create", False, f"Status {response.status_code}: {response.text}")
        except Exception as e:
            self.log_test("Reviews API - Create", False, f"Error: {str(e)}")
            return
        
        # Test 2: Get reviews
        try:
            response = requests.get(f"{self.base_url}/reviews/{test_skill_id}")
            
            if response.status_code == 200:
                reviews = response.json()
                if len(reviews) > 0:
                    found_review = False
                    for review in reviews:
                        if review.get("userId") == self.test_user_id and review.get("rating") == 5.0:
                            found_review = True
                            break
                    
                    if found_review:
                        self.log_test("Reviews API - Get", True, f"Retrieved {len(reviews)} review(s)")
                    else:
                        self.log_test("Reviews API - Get", False, "Created review not found in results")
                else:
                    self.log_test("Reviews API - Get", False, "No reviews returned")
            else:
                self.log_test("Reviews API - Get", False, f"Status {response.status_code}: {response.text}")
        except Exception as e:
            self.log_test("Reviews API - Get", False, f"Error: {str(e)}")
        
        # Test 3: Verify skill rating update
        try:
            response = requests.get(f"{self.base_url}/skills/{test_skill_id}")
            
            if response.status_code == 200:
                skill = response.json()
                review_count = skill.get("reviewCount", 0)
                rating = skill.get("rating", 0)
                
                if review_count > 0 and rating > 0:
                    self.log_test("Reviews API - Skill Update", True, 
                                f"Skill rating updated: {rating:.1f} ({review_count} reviews)")
                else:
                    self.log_test("Reviews API - Skill Update", False, 
                                f"Skill not updated: rating={rating}, count={review_count}")
            else:
                self.log_test("Reviews API - Skill Update", False, f"Status {response.status_code}: {response.text}")
        except Exception as e:
            self.log_test("Reviews API - Skill Update", False, f"Error: {str(e)}")
    
    def run_all_tests(self):
        """Run all backend API tests"""
        print("🚀 Starting SkillHunter v1.0 Backend API Tests")
        print(f"Backend URL: {self.base_url}")
        print("=" * 60)
        
        # Test in priority order
        self.test_root_endpoint()
        self.test_discover_endpoint()  # Get skills for other tests
        self.test_search_api_grey_boosting()  # HIGH PRIORITY
        self.test_compliance_analyzer()  # HIGH PRIORITY
        self.test_favorites_api()  # MEDIUM PRIORITY
        self.test_reviews_api()  # LOW PRIORITY
        
        # Summary
        print("=" * 60)
        print("📊 TEST SUMMARY")
        print("=" * 60)
        
        passed = sum(1 for result in self.test_results if result["success"])
        total = len(self.test_results)
        
        print(f"Total Tests: {total}")
        print(f"Passed: {passed}")
        print(f"Failed: {total - passed}")
        print(f"Success Rate: {(passed/total)*100:.1f}%")
        
        if total - passed > 0:
            print("\n❌ FAILED TESTS:")
            for result in self.test_results:
                if not result["success"]:
                    print(f"  - {result['test']}: {result['details']}")
        
        return passed == total

if __name__ == "__main__":
    tester = SkillHunterTester()
    success = tester.run_all_tests()
    sys.exit(0 if success else 1)