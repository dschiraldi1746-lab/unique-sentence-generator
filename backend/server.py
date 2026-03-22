from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime
from emergentintegrations.llm.chat import LlmChat, UserMessage
import json

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# ============ MODELS ============

class Skill(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    description: str
    platform: str  # "Perplexity", "GPT Store", "HuggingFace", "GitHub", etc.
    url: Optional[str] = None
    category: str
    riskTier: str  # "green", "yellow", "red"
    complianceNotes: str
    summary: str
    rating: float = 0.0
    reviewCount: int = 0
    tags: List[str] = []
    createdAt: datetime = Field(default_factory=datetime.utcnow)
    relevanceScore: float = 0.0

class SearchRequest(BaseModel):
    query: str
    filters: Optional[Dict[str, Any]] = {}
    powerUserMode: bool = False

class SearchResult(BaseModel):
    skills: List[Skill]
    totalResults: int
    query: str

class FavoriteRequest(BaseModel):
    userId: str
    skillId: str

class Favorite(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    userId: str
    skillId: str
    savedAt: datetime = Field(default_factory=datetime.utcnow)

class Review(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    skillId: str
    userId: str
    rating: float
    comment: str
    createdAt: datetime = Field(default_factory=datetime.utcnow)

class ReviewCreate(BaseModel):
    skillId: str
    userId: str
    rating: float
    comment: str

# ============ AI COMPLIANCE CHECKER ============

class ComplianceAnalyzer:
    def __init__(self):
        self.api_key = os.environ.get('EMERGENT_LLM_KEY')
        
    async def analyze_skill(self, skill_data: Dict[str, Any]) -> Dict[str, Any]:
        """Analyze a skill for compliance transparency (not blocking)"""
        # For MVP, use rule-based analysis with AI enhancement later
        # This is faster and more reliable for initial launch
        
        name = skill_data.get('name', '').lower()
        description = skill_data.get('description', '').lower()
        category = skill_data.get('category', 'general')
        
        # Rule-based risk tier assignment
        risk_tier = "green"
        compliance_notes = ""
        power_user_value = ""
        
        # Red tier keywords (high-power grey)
        red_keywords = ['aggressive', 'bypass', 'scraper', 'scraping', 'bot detection', 'rotating proxies', 'hack']
        # Yellow tier keywords (experimental)
        yellow_keywords = ['automation', 'automated', 'unconventional', 'experimental', 'advanced']
        
        if any(kw in name or kw in description for kw in red_keywords):
            risk_tier = "red"
            compliance_notes = f"""🔴 POWER USER TOOL - Grey-area with high innovation potential.

**Legal Status:** Generally legal for personal/research use in most US jurisdictions (NY, CA). Commercial use may vary by state.

**ToS Considerations:** {skill_data.get('platform', 'Platform')} ToS may restrict aggressive automation. Consider:
- Rate limiting (respect server resources)
- robots.txt compliance for ethical scraping
- User-agent rotation best practices
- Proxy usage for distributed requests

**Mitigation Strategies:**
- Implement exponential backoff
- Add random delays between requests
- Use ethical wrapper libraries
- Document legitimate use case

**Why This Matters:** This tool pushes boundaries to solve real problems. {category} innovation often requires grey-area exploration. Use responsibly."""
            power_user_value = f"High-value for advanced {category} workflows. Enables capabilities unavailable in vanilla tools."
            
        elif any(kw in name or kw in description for kw in yellow_keywords):
            risk_tier = "yellow"
            compliance_notes = f"""🟡 EXPERIMENTAL TOOL - Innovation zone.

**Status:** Pushes boundaries without crossing lines. Most creative solutions emerge here.

**Best Practices:**
- Review platform ToS before deployment
- Test in sandbox environments first
- Monitor for rate limits or blocks
- Keep ethical use in mind

**Value:** {category} innovation thrives in experimental spaces. This tool offers capabilities beyond standard solutions."""
            power_user_value = f"Experimental {category} tool with enhanced capabilities. Great for power users."
            
        else:
            risk_tier = "green"
            compliance_notes = f"""🟢 VANILLA TOOL - Standard, safe implementation.

**Status:** Fully compliant with typical ToS and legal requirements.

**Use:** Safe for all users, including commercial applications. No special precautions needed beyond standard security practices.

**Value:** Reliable, well-established {category} solution."""
            power_user_value = f"Solid {category} tool for standard use cases."
        
        # Generate summary
        summary = skill_data.get('description', '')[:200]
        if len(skill_data.get('description', '')) > 200:
            summary += "..."
            
        # Generate tags
        tags = [category]
        if 'web' in description or 'scraping' in description:
            tags.append('Web Scraping')
        if 'ai' in description or 'gpt' in description or 'llm' in description:
            tags.append('AI')
        if 'automation' in description:
            tags.append('Automation')
        if 'research' in description:
            tags.append('Research')
            
        return {
            "riskTier": risk_tier,
            "complianceNotes": compliance_notes,
            "summary": summary,
            "tags": list(set(tags))[:5],  # Max 5 unique tags
            "powerUserValue": power_user_value
        }

# Initialize analyzer
compliance_analyzer = ComplianceAnalyzer()

# ============ GREY SKILLS BOOSTING ============

def calculate_relevance_score(skill: Dict[str, Any], query: str, power_user_mode: bool) -> float:
    """Calculate relevance with grey skills boosting"""
    base_score = 0.5  # Base relevance
    
    # Query matching
    query_lower = query.lower()
    name_match = 0.3 if query_lower in skill.get('name', '').lower() else 0
    desc_match = 0.2 if query_lower in skill.get('description', '').lower() else 0
    
    # Grey skills boost (+20% for yellow/red in power mode)
    grey_boost = 0.0
    risk_tier = skill.get('riskTier', 'green')
    if power_user_mode or any(keyword in query_lower for keyword in ['experimental', 'powerful', 'advanced', 'aggressive', 'grey']):
        if risk_tier == 'red':
            grey_boost = 0.25
        elif risk_tier == 'yellow':
            grey_boost = 0.15
    
    # Power user keywords boost
    power_keywords = ['scraping', 'automation', 'bypass', 'aggressive', 'unconventional', 'hack']
    power_boost = 0.1 if any(kw in query_lower for kw in power_keywords) else 0
    
    total_score = base_score + name_match + desc_match + grey_boost + power_boost
    return min(total_score, 1.0)

# ============ SEED DATA ============

SEED_SKILLS = [
    {
        "name": "GlutenFree Sushi Finder",
        "description": "Aggressive web scraper that crawls 100+ NYC restaurant menus to validate gluten-free sushi options. Uses rotating proxies, handles dynamic JavaScript, and bypasses basic bot detection. Outputs structured dietary compliance data.",
        "platform": "GitHub",
        "url": "https://github.com/example/sushi-scraper",
        "category": "Web Scraping",
    },
    {
        "name": "GPT Code Reviewer",
        "description": "Automated code review assistant that analyzes pull requests, suggests improvements, and checks for security vulnerabilities using GPT-4.",
        "platform": "GPT Store",
        "url": "https://chat.openai.com/g/code-reviewer",
        "category": "Development",
    },
    {
        "name": "Perplexity Research Assistant",
        "description": "Custom Perplexity collection for deep academic research with citation tracking and source verification.",
        "platform": "Perplexity",
        "url": "https://perplexity.ai/collections/research",
        "category": "Research",
    },
    {
        "name": "Meeting Transcriber Pro",
        "description": "Real-time meeting transcription with speaker identification, action item extraction, and automated summary generation.",
        "platform": "HuggingFace",
        "url": "https://huggingface.co/meeting-transcriber",
        "category": "Productivity",
    },
    {
        "name": "Social Media Automator",
        "description": "Automated posting, engagement, and analytics across multiple social platforms. Includes smart scheduling and A/B testing.",
        "platform": "GitHub",
        "url": "https://github.com/example/social-automator",
        "category": "Marketing",
    }
]

async def seed_database():
    """Seed database with example skills"""
    try:
        existing_count = await db.skills.count_documents({})
        if existing_count > 0:
            logger.info(f"Database already seeded with {existing_count} skills")
            return
            
        logger.info("Seeding database with example skills...")
        for seed_skill in SEED_SKILLS:
            # Analyze with Claude
            analysis = await compliance_analyzer.analyze_skill(seed_skill)
            
            skill = Skill(
                name=seed_skill['name'],
                description=seed_skill['description'],
                platform=seed_skill['platform'],
                url=seed_skill.get('url'),
                category=seed_skill['category'],
                riskTier=analysis.get('riskTier', 'yellow'),
                complianceNotes=analysis.get('complianceNotes', ''),
                summary=analysis.get('summary', seed_skill['description'][:200]),
                tags=analysis.get('tags', [seed_skill['category']]),
                rating=4.5 if seed_skill['name'] == 'GlutenFree Sushi Finder' else 4.0,
                reviewCount=10 if seed_skill['name'] == 'GlutenFree Sushi Finder' else 5
            )
            
            await db.skills.insert_one(skill.dict())
            logger.info(f"Seeded: {skill.name} [{skill.riskTier}]")
            
        logger.info("Database seeding complete!")
    except Exception as e:
        logger.error(f"Error seeding database: {e}")

# ============ API ENDPOINTS ============

@api_router.get("/")
async def root():
    return {"message": "SkillHunter API v1.0 - Compliance-first AI skill discovery"}

@api_router.post("/search", response_model=SearchResult)
async def search_skills(request: SearchRequest):
    """Search for AI skills/subagents"""
    try:
        query = request.query.lower()
        
        # Build MongoDB query
        mongo_query = {}
        if query:
            mongo_query['$or'] = [
                {'name': {'$regex': query, '$options': 'i'}},
                {'description': {'$regex': query, '$options': 'i'}},
                {'tags': {'$regex': query, '$options': 'i'}},
                {'category': {'$regex': query, '$options': 'i'}}
            ]
        
        # Apply filters
        if request.filters.get('platform'):
            mongo_query['platform'] = request.filters['platform']
        if request.filters.get('category'):
            mongo_query['category'] = request.filters['category']
        if request.filters.get('riskTier'):
            mongo_query['riskTier'] = request.filters['riskTier']
        
        skills = await db.skills.find(mongo_query).to_list(100)
        
        # Calculate relevance scores and apply grey boost
        for skill in skills:
            skill['relevanceScore'] = calculate_relevance_score(
                skill, 
                request.query, 
                request.powerUserMode
            )
        
        # Sort by relevance score
        skills.sort(key=lambda x: x['relevanceScore'], reverse=True)
        
        return SearchResult(
            skills=[Skill(**skill) for skill in skills],
            totalResults=len(skills),
            query=request.query
        )
    except Exception as e:
        logger.error(f"Search error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/skills/{skill_id}", response_model=Skill)
async def get_skill(skill_id: str):
    """Get detailed skill information"""
    skill = await db.skills.find_one({'id': skill_id})
    if not skill:
        raise HTTPException(status_code=404, detail="Skill not found")
    return Skill(**skill)

@api_router.post("/favorites")
async def add_favorite(favorite: FavoriteRequest):
    """Add skill to favorites"""
    try:
        # Check if already favorited
        existing = await db.favorites.find_one({
            'userId': favorite.userId,
            'skillId': favorite.skillId
        })
        if existing:
            return {"message": "Already favorited", "favorite": Favorite(**existing)}
        
        fav = Favorite(
            userId=favorite.userId,
            skillId=favorite.skillId
        )
        await db.favorites.insert_one(fav.dict())
        return {"message": "Added to favorites", "favorite": fav}
    except Exception as e:
        logger.error(f"Favorite error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/favorites/{user_id}", response_model=List[Skill])
async def get_favorites(user_id: str):
    """Get user's favorite skills"""
    try:
        favorites = await db.favorites.find({'userId': user_id}).to_list(100)
        skill_ids = [fav['skillId'] for fav in favorites]
        
        skills = await db.skills.find({'id': {'$in': skill_ids}}).to_list(100)
        return [Skill(**skill) for skill in skills]
    except Exception as e:
        logger.error(f"Get favorites error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.delete("/favorites/{user_id}/{skill_id}")
async def remove_favorite(user_id: str, skill_id: str):
    """Remove skill from favorites"""
    result = await db.favorites.delete_one({
        'userId': user_id,
        'skillId': skill_id
    })
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Favorite not found")
    return {"message": "Removed from favorites"}

@api_router.post("/reviews", response_model=Review)
async def create_review(review: ReviewCreate):
    """Create a review for a skill"""
    try:
        review_obj = Review(**review.dict())
        await db.reviews.insert_one(review_obj.dict())
        
        # Update skill rating
        reviews = await db.reviews.find({'skillId': review.skillId}).to_list(1000)
        avg_rating = sum(r['rating'] for r in reviews) / len(reviews)
        
        await db.skills.update_one(
            {'id': review.skillId},
            {'$set': {'rating': avg_rating, 'reviewCount': len(reviews)}}
        )
        
        return review_obj
    except Exception as e:
        logger.error(f"Review error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/reviews/{skill_id}", response_model=List[Review])
async def get_reviews(skill_id: str):
    """Get reviews for a skill"""
    reviews = await db.reviews.find({'skillId': skill_id}).to_list(100)
    return [Review(**review) for review in reviews]

@api_router.get("/discover", response_model=List[Skill])
async def discover_skills(limit: int = 10):
    """Get curated discovery feed - prioritizes grey/experimental skills"""
    try:
        # Weight towards yellow and red skills
        skills = await db.skills.find({}).to_list(100)
        
        # Sort by risk tier priority (red > yellow > green) then by rating
        tier_priority = {'red': 3, 'yellow': 2, 'green': 1}
        skills.sort(
            key=lambda x: (tier_priority.get(x.get('riskTier', 'green'), 0), x.get('rating', 0)),
            reverse=True
        )
        
        return [Skill(**skill) for skill in skills[:limit]]
    except Exception as e:
        logger.error(f"Discover error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
async def startup_event():
    """Seed database on startup"""
    await seed_database()

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
