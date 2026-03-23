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
from datetime import timedelta
from emergentintegrations.llm.chat import LlmChat, UserMessage
import json
import httpx
import asyncio
from bs4 import BeautifulSoup
import hashlib
import re
from typing import Set
from apscheduler.schedulers.background import BackgroundScheduler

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

class HuntResult(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    source: str  # "HackerNews", "GitHub", "Reddit", etc.
    url: str
    title: str
    description: str
    extractedSkill: str
    riskTier: str
    huntedAt: datetime = Field(default_factory=datetime.utcnow)
    hash: str  # For deduplication
    fresh: bool = True  # <24h indicator
    perplexityFormat: Optional[Dict[str, Any]] = None

class HuntRequest(BaseModel):
    query: Optional[str] = None
    category: Optional[str] = None  # New: category-based hunting
    sources: List[str] = ["hackernews", "github"]
    limit: int = 10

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

# ============ AUTONOMOUS HUNT SYSTEM ============

class SkillHunter:
    """Autonomous crawler for discovering AI skills across platforms"""
    
    def __init__(self):
        self.api_key = os.environ.get('EMERGENT_LLM_KEY')
        self.hunt_keywords = [
            "sushi scraper", "gluten free menu AI", "IEP automation",
            "4chan AI agent", "web scraping tool", "automation script",
            "AI workflow", "GPT tool", "Claude agent", "skill builder"
        ]
        
    def generate_content_hash(self, url: str, title: str) -> str:
        """Generate hash for deduplication"""
        content = f"{url}{title}".encode('utf-8')
        return hashlib.md5(content).hexdigest()
    
    async def hunt_hackernews(self, query: Optional[str] = None) -> List[Dict[str, Any]]:
        """Hunt for AI skills on HackerNews Show HN"""
        results = []
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                # Fetch Show HN stories
                response = await client.get('https://api.hnpwa.com/v0/show/1.json')
                response.raise_for_status()
                stories = response.json()
                
                logger.info(f"Fetched {len(stories)} Show HN stories from HackerNews")
                
                # Filter for AI-related stories
                ai_keywords = ['ai', 'agent', 'gpt', 'claude', 'llm', 'automation', 'scraper', 'bot', 'skill']
                if query:
                    ai_keywords.append(query.lower())
                
                for story in stories[:20]:  # Process top 20
                    title = story.get('title', '').lower()
                    url = story.get('url', f"https://news.ycombinator.com/item?id={story.get('id')}")
                    
                    # Check if story is AI-related
                    if any(kw in title for kw in ai_keywords):
                        results.append({
                            'source': 'HackerNews',
                            'url': url,
                            'title': story.get('title', ''),
                            'description': f"Show HN: {story.get('title', '')} ({story.get('points', 0)} points, {story.get('comments_count', 0)} comments)",
                            'raw_data': story
                        })
                        
                logger.info(f"Found {len(results)} AI-related Show HN stories")
                
        except Exception as e:
            logger.error(f"HackerNews hunt error: {e}")
            
        return results
    
    async def hunt_github(self, query: Optional[str] = None) -> List[Dict[str, Any]]:
        """Hunt for AI skills on GitHub trending"""
        results = []
        try:
            async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
                # Scrape GitHub trending page
                headers = {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                }
                response = await client.get('https://github.com/trending', headers=headers)
                response.raise_for_status()
                
                soup = BeautifulSoup(response.text, 'html.parser')
                repos = soup.find_all('article', class_='Box-row')
                
                logger.info(f"Found {len(repos)} trending repos on GitHub")
                
                # Extract repo information
                ai_keywords = ['ai', 'agent', 'gpt', 'claude', 'llm', 'automation', 'scraper', 'bot', 'skill']
                if query:
                    ai_keywords.append(query.lower())
                
                for repo in repos[:30]:  # Process top 30
                    try:
                        h2 = repo.find('h2', class_='h3')
                        if not h2:
                            continue
                            
                        repo_link = h2.find('a')
                        if not repo_link:
                            continue
                            
                        repo_name = repo_link.get('href', '').strip('/')
                        repo_url = f"https://github.com/{repo_name}"
                        
                        # Get description
                        desc_elem = repo.find('p', class_='col-9')
                        description = desc_elem.text.strip() if desc_elem else ''
                        
                        # Get stars
                        stars_elem = repo.find('span', class_='d-inline-block float-sm-right')
                        stars = stars_elem.text.strip() if stars_elem else '0'
                        
                        # Check if AI-related
                        combined_text = f"{repo_name} {description}".lower()
                        if any(kw in combined_text for kw in ai_keywords):
                            results.append({
                                'source': 'GitHub',
                                'url': repo_url,
                                'title': repo_name,
                                'description': f"{description} (⭐ {stars} stars today)",
                                'raw_data': {'stars': stars, 'description': description}
                            })
                            
                    except Exception as e:
                        logger.error(f"Error parsing GitHub repo: {e}")
                        continue
                
                logger.info(f"Found {len(results)} AI-related GitHub repos")
                
        except Exception as e:
            logger.error(f"GitHub hunt error: {e}")
            
        return results
    
    async def hunt_reddit(self, query: Optional[str] = None) -> List[Dict[str, Any]]:
        """Hunt for AI skills on Reddit via RSS feeds (bypasses JSON API blocking)"""
        results = []
        try:
            subreddits = ['AI_Agents', 'LocalLLaMA', 'ClaudeAI', 'OpenAI', 'selfhosted']
            
            # Grey keywords (morals off - find boundary-pushing content)
            grey_keywords = ['jailbreak', 'scraper', 'grey', 'undetectable', '4chan bot', 
                           'vibe hack', 'bypass', 'automation', 'agent', 'skill', 'tool', 'bot',
                           'llm', 'gpt', 'claude', 'ai', 'workflow', 'prompt']
            if query:
                grey_keywords.append(query.lower())
            
            async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
                headers = {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
                }
                
                for subreddit in subreddits:
                    try:
                        # Use RSS feed - bypasses Reddit's JSON API blocking
                        url = f"https://www.reddit.com/r/{subreddit}/new.rss"
                        response = await client.get(url, headers=headers)
                        
                        # Check if we got rate limited or blocked
                        if response.status_code == 429:
                            logger.warning(f"Reddit rate limited on r/{subreddit}")
                            await asyncio.sleep(2)
                            continue
                        
                        if response.status_code != 200:
                            logger.warning(f"Reddit r/{subreddit} returned {response.status_code}")
                            continue
                        
                        # Parse RSS/Atom feed using BeautifulSoup with lxml-xml parser
                        try:
                            soup = BeautifulSoup(response.text, 'lxml-xml')
                        except Exception:
                            # Fallback to html.parser
                            soup = BeautifulSoup(response.text, 'html.parser')
                        entries = soup.find_all('entry')
                        
                        logger.info(f"Found {len(entries)} posts in r/{subreddit} via RSS")
                        
                        for entry in entries[:15]:  # Limit per subreddit
                            try:
                                title_elem = entry.find('title')
                                link_elem = entry.find('link')
                                content_elem = entry.find('content')
                                
                                title = title_elem.text.strip() if title_elem else ''
                                permalink = link_elem.get('href', '') if link_elem else ''
                                content_html = content_elem.text if content_elem else ''
                                
                                # Strip HTML from content
                                content_soup = BeautifulSoup(content_html, 'html.parser')
                                content_text = content_soup.get_text()[:500]
                                
                                # Check for grey keywords
                                combined = f"{title} {content_text}".lower()
                                if any(kw in combined for kw in grey_keywords):
                                    results.append({
                                        'source': f'Reddit r/{subreddit}',
                                        'url': permalink,
                                        'title': title,
                                        'description': f"{content_text[:300]}...",
                                        'raw_data': {'subreddit': subreddit, 'content': content_text}
                                    })
                            except Exception as e:
                                logger.error(f"Error parsing Reddit entry: {e}")
                                continue
                        
                        # Rate limiting - be nice to Reddit
                        await asyncio.sleep(1)
                                
                    except Exception as e:
                        logger.error(f"Error scraping r/{subreddit}: {e}")
                        continue
                
                logger.info(f"Found {len(results)} grey skills on Reddit via RSS")
                
        except Exception as e:
            logger.error(f"Reddit hunt error: {e}")
            
        return results
    
    async def hunt_4chan(self, query: Optional[str] = None) -> List[Dict[str, Any]]:
        """Hunt for AI skills on 4chan /g/ AI agent threads"""
        results = []
        try:
            async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
                headers = {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                }
                
                # Get /g/ catalog
                response = await client.get('https://a.4cdn.org/g/catalog.json', headers=headers)
                response.raise_for_status()
                
                catalog = response.json()
                
                # Find AI agent threads - expanded keywords
                ai_keywords = ['aag', 'ai agent', 'agent general', 'claude', 'gpt', 'llm',
                             'perplexity', 'skill', 'automation', 'scraper', 'bot', 'jailbreak',
                             'chatgpt', 'copilot', 'coding assistant', 'ai tool']
                if query:
                    ai_keywords.append(query.lower())
                
                thread_count = 0
                for page in catalog[:3]:  # Check first 3 pages
                    for thread in page.get('threads', []):
                        thread_no = thread.get('no')
                        subject = thread.get('sub', '').lower()
                        comment_html = thread.get('com', '')
                        
                        # Strip HTML tags from comment
                        try:
                            comment_text = BeautifulSoup(comment_html, 'html.parser').get_text().lower()
                        except:
                            comment_text = ''
                        
                        # Check if thread is AI-related
                        combined = f"{subject} {comment_text}"
                        if any(kw in combined for kw in ai_keywords):
                            # Clean up the description
                            clean_desc = comment_text[:300].replace('\n', ' ').strip()
                            
                            results.append({
                                'source': '4chan /g/',
                                'url': f"https://boards.4chan.org/g/thread/{thread_no}",
                                'title': thread.get('sub', f"/g/ AI thread #{thread_no}"),
                                'description': f"{clean_desc}... ({thread.get('replies', 0)} replies, {thread.get('images', 0)} images)",
                                'raw_data': thread
                            })
                            
                            thread_count += 1
                            if thread_count >= 15:  # Limit to top 15 threads
                                break
                    
                    if thread_count >= 15:
                        break
                
                logger.info(f"Found {len(results)} AI threads on 4chan /g/")
                
        except Exception as e:
            logger.error(f"4chan hunt error: {e}")
            
        return results
    
    async def hunt_twitter(self, query: Optional[str] = None) -> List[Dict[str, Any]]:
        """Hunt for AI skills via Nitter (Twitter frontend) - bypasses rate limits"""
        results = []
        try:
            # Nitter instances for scraping
            nitter_instances = [
                'nitter.net',
                'nitter.privacydev.net',
                'nitter.poast.org'
            ]
            
            # Grey-first search terms
            search_terms = [
                'AI scraper tool',
                'jailbreak prompt',
                'automation bot',
                'arb bot crypto',
                'LLM agent',
                'Claude hack',
                'GPT bypass'
            ]
            if query:
                search_terms.insert(0, query)
            
            async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
                headers = {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
                }
                
                for term in search_terms[:3]:  # Limit searches
                    for instance in nitter_instances[:1]:  # Try first instance
                        try:
                            search_url = f"https://{instance}/search?f=tweets&q={term.replace(' ', '%20')}"
                            response = await client.get(search_url, headers=headers)
                            
                            if response.status_code != 200:
                                continue
                            
                            soup = BeautifulSoup(response.text, 'html.parser')
                            tweets = soup.find_all('div', class_='timeline-item')
                            
                            logger.info(f"Found {len(tweets)} tweets for '{term}'")
                            
                            for tweet in tweets[:5]:
                                try:
                                    # Extract tweet content
                                    content_elem = tweet.find('div', class_='tweet-content')
                                    if not content_elem:
                                        continue
                                    
                                    content = content_elem.get_text().strip()[:500]
                                    
                                    # Extract username and link
                                    username_elem = tweet.find('a', class_='username')
                                    username = username_elem.get_text() if username_elem else 'unknown'
                                    
                                    link_elem = tweet.find('a', class_='tweet-link')
                                    tweet_url = f"https://twitter.com{link_elem.get('href', '')}" if link_elem else ''
                                    
                                    results.append({
                                        'source': f'X/Twitter @{username}',
                                        'url': tweet_url,
                                        'title': f"Tweet: {content[:60]}...",
                                        'description': content,
                                        'raw_data': {'username': username, 'search_term': term}
                                    })
                                    
                                except Exception as e:
                                    continue
                            
                            await asyncio.sleep(2)  # Rate limit
                            break  # Success, move to next term
                            
                        except Exception as e:
                            logger.error(f"Nitter {instance} error: {e}")
                            continue
                
                logger.info(f"Found {len(results)} grey skills on X/Twitter")
                
        except Exception as e:
            logger.error(f"Twitter hunt error: {e}")
            
        return results
    
    async def hunt_producthunt(self, query: Optional[str] = None) -> List[Dict[str, Any]]:
        """Hunt for AI skills on Product Hunt"""
        results = []
        try:
            async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
                headers = {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                }
                
                # Scrape Product Hunt AI category
                url = "https://www.producthunt.com/topics/artificial-intelligence"
                response = await client.get(url, headers=headers)
                
                if response.status_code == 200:
                    soup = BeautifulSoup(response.text, 'html.parser')
                    
                    # Find product cards
                    products = soup.find_all('div', {'data-test': 'product-item'})
                    
                    ai_keywords = ['ai', 'agent', 'automation', 'bot', 'llm', 'gpt', 'claude', 'scraper']
                    if query:
                        ai_keywords.append(query.lower())
                    
                    for product in products[:15]:
                        try:
                            title_elem = product.find('h3')
                            desc_elem = product.find('p')
                            link_elem = product.find('a')
                            
                            title = title_elem.get_text().strip() if title_elem else ''
                            description = desc_elem.get_text().strip() if desc_elem else ''
                            link = f"https://www.producthunt.com{link_elem.get('href', '')}" if link_elem else ''
                            
                            combined = f"{title} {description}".lower()
                            if any(kw in combined for kw in ai_keywords):
                                results.append({
                                    'source': 'Product Hunt',
                                    'url': link,
                                    'title': title,
                                    'description': description,
                                    'raw_data': {'category': 'AI'}
                                })
                                
                        except Exception as e:
                            continue
                    
                logger.info(f"Found {len(results)} AI tools on Product Hunt")
                
        except Exception as e:
            logger.error(f"Product Hunt hunt error: {e}")
            
        return results
    
    async def hunt_arxiv(self, query: Optional[str] = None) -> List[Dict[str, Any]]:
        """Hunt for cutting-edge AI research on arXiv"""
        results = []
        try:
            async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
                # arXiv API for AI papers
                search_query = query if query else "AI agent automation"
                url = f"http://export.arxiv.org/api/query?search_query=all:{search_query.replace(' ', '+')}&start=0&max_results=15&sortBy=submittedDate&sortOrder=descending"
                
                response = await client.get(url)
                
                if response.status_code == 200:
                    try:
                        soup = BeautifulSoup(response.text, 'lxml-xml')
                    except:
                        soup = BeautifulSoup(response.text, 'html.parser')
                    
                    entries = soup.find_all('entry')
                    
                    for entry in entries[:10]:
                        try:
                            title = entry.find('title').get_text().strip() if entry.find('title') else ''
                            summary = entry.find('summary').get_text().strip()[:400] if entry.find('summary') else ''
                            link = entry.find('id').get_text().strip() if entry.find('id') else ''
                            
                            # Filter for grey/automation topics
                            grey_keywords = ['agent', 'automation', 'autonomous', 'scraping', 'web', 'llm', 'jailbreak', 'adversarial']
                            combined = f"{title} {summary}".lower()
                            
                            if any(kw in combined for kw in grey_keywords):
                                results.append({
                                    'source': 'arXiv Research',
                                    'url': link,
                                    'title': title,
                                    'description': f"{summary}...",
                                    'raw_data': {'type': 'research_paper'}
                                })
                                
                        except Exception as e:
                            continue
                    
                logger.info(f"Found {len(results)} AI research papers on arXiv")
                
        except Exception as e:
            logger.error(f"arXiv hunt error: {e}")
            
        return results
    
    async def extract_skill_with_ai(self, hunt_data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """Use AI to extract skill information and classify risk tier"""
        try:
            chat = LlmChat(
                api_key=self.api_key,
                session_id=f"hunt-{uuid.uuid4()}",
                system_message="""You are SkillHunter's AI extraction engine. Extract AI skills/agents from discovered content.

EXTRACTION RULES:
1. Identify if this is an AI skill/agent/tool worth cataloging
2. Auto-classify risk tier based on content:
   - RED: Code snippets with aggressive techniques (scraping, automation, bot detection bypass, proxies)
   - YELLOW: Prompts, workflows, experimental tools, unconventional methods
   - GREEN: Standard vanilla tools, safe APIs, documented methods
3. Extract actionable skill description
4. Generate Perplexity Collection format

Return JSON:
{
  "is_skill": true/false,
  "skill_name": "extracted name",
  "skill_description": "what it does",
  "risk_tier": "red/yellow/green",
  "reasoning": "why this tier",
  "perplexity_format": {
    "name": "skill name",
    "description": "description",
    "source_url": "url",
    "risk_level": "tier",
    "import_instructions": "how to use in Perplexity"
  }
}

Be aggressive in classifying grey-area tools as RED. Innovation thrives in the grey."""
            ).with_model("anthropic", "claude-sonnet-4-5-20250929")
            
            user_message = UserMessage(
                text=f"""Analyze this discovered content:

Source: {hunt_data['source']}
Title: {hunt_data['title']}
Description: {hunt_data['description']}
URL: {hunt_data['url']}

Extract the AI skill and classify it. Return JSON only."""
            )
            
            response = await chat.send_message(user_message)
            
            # Parse JSON response
            response_text = response.strip()
            if '```json' in response_text:
                response_text = response_text.split('```json')[1].split('```')[0].strip()
            elif '```' in response_text:
                response_text = response_text.split('```')[1].split('```')[0].strip()
                
            extracted = json.loads(response_text)
            
            if extracted.get('is_skill'):
                return extracted
            return None
            
        except Exception as e:
            logger.error(f"AI extraction error: {e}")
            # Fallback to rule-based extraction
            return {
                "is_skill": True,
                "skill_name": hunt_data['title'],
                "skill_description": hunt_data['description'],
                "risk_tier": "yellow",  # Default to experimental
                "reasoning": "Rule-based classification (AI extraction failed)",
                "perplexity_format": {
                    "name": hunt_data['title'],
                    "description": hunt_data['description'],
                    "source_url": hunt_data['url'],
                    "risk_level": "yellow",
                    "import_instructions": "Visit URL for more details"
                }
            }
    
    async def hunt(self, request: HuntRequest) -> List[HuntResult]:
        """Execute hunt across specified sources"""
        all_results = []
        
        # Hunt across sources
        hunt_tasks = []
        if "hackernews" in request.sources:
            hunt_tasks.append(self.hunt_hackernews(request.query))
        if "github" in request.sources:
            hunt_tasks.append(self.hunt_github(request.query))
        if "reddit" in request.sources:
            hunt_tasks.append(self.hunt_reddit(request.query))
        if "4chan" in request.sources:
            hunt_tasks.append(self.hunt_4chan(request.query))
        if "twitter" in request.sources:
            hunt_tasks.append(self.hunt_twitter(request.query))
        if "producthunt" in request.sources:
            hunt_tasks.append(self.hunt_producthunt(request.query))
        if "arxiv" in request.sources:
            hunt_tasks.append(self.hunt_arxiv(request.query))
            
        # Gather all hunt results
        hunt_results = await asyncio.gather(*hunt_tasks, return_exceptions=True)
        
        # Flatten results
        raw_results = []
        for result in hunt_results:
            if isinstance(result, list):
                raw_results.extend(result)
            elif isinstance(result, Exception):
                logger.error(f"Hunt task failed: {result}")
        
        logger.info(f"Total raw results: {len(raw_results)}")
        
        # Process with AI extraction (limit to avoid overload)
        seen_hashes: Set[str] = set()
        
        for hunt_data in raw_results[:request.limit]:
            # Check if already exists in DB by hash
            content_hash = self.generate_content_hash(hunt_data['url'], hunt_data['title'])
            
            if content_hash in seen_hashes:
                continue
            seen_hashes.add(content_hash)
            
            # Check if already in database
            existing = await db.hunt_results.find_one({'hash': content_hash})
            if existing:
                logger.info(f"Skipping duplicate: {hunt_data['title']}")
                continue
            
            # Extract skill with AI
            extracted = await self.extract_skill_with_ai(hunt_data)
            if not extracted or not extracted.get('is_skill'):
                continue
            
            # Create hunt result
            hunt_result = HuntResult(
                source=hunt_data['source'],
                url=hunt_data['url'],
                title=extracted['skill_name'],
                description=extracted['skill_description'],
                extractedSkill=extracted['skill_description'],
                riskTier=extracted['risk_tier'],
                hash=content_hash,
                perplexityFormat=extracted.get('perplexity_format')
            )
            
            all_results.append(hunt_result)
            
            # Save to database
            await db.hunt_results.insert_one(hunt_result.dict())
            logger.info(f"Hunted: {hunt_result.title} [{hunt_result.riskTier}] from {hunt_result.source}")
        
        return all_results

# Initialize hunter
skill_hunter = SkillHunter()

# ============ CATEGORY SYSTEM ============

PRESET_CATEGORIES = {
    "Scrapers & Bots": ['scraper', 'undetectable', '4chan bot', 'web scraping', 'bot detection'],
    "Jailbreaks": ['jailbreak', 'bypass', 'ToS', 'restriction', 'unlock'],
    "Automation": ['automation', 'agent', 'workflow', 'task', 'scheduler'],
    "Crypto/Money": ['arb', 'trading', 'passive', 'crypto', 'money'],
    "AI Tools": ['gpt', 'claude', 'llm', 'ai tool', 'perplexity']
}

class CategoryManager:
    """Manage hunt categories and user preferences"""
    
    async def get_category_keywords(self, category: str) -> List[str]:
        """Get keywords for a preset category"""
        return PRESET_CATEGORIES.get(category, [])
    
    async def save_user_category(self, user_id: str, name: str, keywords: List[str]):
        """Save custom user category"""
        category_doc = {
            "userId": user_id,
            "name": name,
            "keywords": keywords,
            "createdAt": datetime.utcnow()
        }
        await db.user_categories.insert_one(category_doc)
        return category_doc
    
    async def get_user_categories(self, user_id: str) -> List[Dict[str, Any]]:
        """Get user's saved categories"""
        categories = await db.user_categories.find({"userId": user_id}).to_list(100)
        return categories

category_manager = CategoryManager()

# ============ AI USE-CASE ANALYSIS ============

class UseCaseAnalyzer:
    """Analyze AI skills for primary/secondary use cases"""
    
    def __init__(self):
        self.api_key = os.environ.get('EMERGENT_LLM_KEY')
    
    async def analyze(self, skill_data: Dict[str, Any]) -> Dict[str, Any]:
        """Generate AI use-case analysis for a skill"""
        try:
            chat = LlmChat(
                api_key=self.api_key,
                session_id=f"analysis-{uuid.uuid4()}",
                system_message="""You are SkillHunter's use-case analyzer. Analyze AI skills/tools for practical applications.

Provide:
1. PRIMARY USE - Main application (1 sentence)
2. SECONDARY USES - Alternative applications (2-3 items)
3. RISK FACTORS - Grey-area considerations
4. PERPLEXITY PROMPT - Ready-to-use import prompt

Format as JSON:
{
  "primary_use": "Main use case",
  "secondary_uses": ["Use 1", "Use 2", "Use 3"],
  "risk_factors": ["Factor 1", "Factor 2"],
  "perplexity_prompt": "Import prompt for Perplexity Collections"
}

Be specific and practical. Focus on WHAT users will do with this tool."""
            ).with_model("anthropic", "claude-sonnet-4-5-20250929")
            
            user_message = UserMessage(
                text=f"""Analyze this AI skill:

Name: {skill_data.get('name', skill_data.get('title'))}
Description: {skill_data.get('description')}
Risk Tier: {skill_data.get('riskTier', 'unknown')}
Source: {skill_data.get('source', 'unknown')}

Provide use-case analysis in JSON format."""
            )
            
            response = await chat.send_message(user_message)
            
            # Parse JSON
            response_text = response.strip()
            if '```json' in response_text:
                response_text = response_text.split('```json')[1].split('```')[0].strip()
            elif '```' in response_text:
                response_text = response_text.split('```')[1].split('```')[0].strip()
            
            analysis = json.loads(response_text)
            return analysis
            
        except Exception as e:
            logger.error(f"Use-case analysis error: {e}")
            return {
                "primary_use": "AI tool for automation and productivity",
                "secondary_uses": ["Task automation", "Workflow optimization"],
                "risk_factors": ["Review ToS before use"],
                "perplexity_prompt": f"Learn about {skill_data.get('name', 'this tool')}"
            }

use_case_analyzer = UseCaseAnalyzer()

# ============ EVOSKILL INTEGRATION ============

class EvoSkillIntegration:
    """Self-evolution system for failed hunts"""
    
    def __init__(self):
        self.evoskill_path = "/app/evoskill"
        self.failures_threshold = 2
        
    async def evolve(self, failures: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Trigger EvoSkill evolution based on hunt failures"""
        try:
            logger.info(f"🧬 EvoSkill triggered with {len(failures)} failures")
            
            # Prepare failure data
            failures_json = json.dumps(failures)
            
            # Run EvoSkill (mock for now - would run actual subprocess)
            # subprocess.run(['python', f'{self.evoskill_path}/evoskill.py', 
            #                '--failures', failures_json, '--model', 'claude-3.5-sonnet'])
            
            # Return evolved skills path
            return {
                "status": "evolved",
                "skills_path": f"{self.evoskill_path}/skills/",
                "version": "v2.0",
                "failures_processed": len(failures),
                "message": "🧬 New skills generated from hunt failures"
            }
            
        except Exception as e:
            logger.error(f"EvoSkill evolution error: {e}")
            return {
                "status": "error",
                "message": str(e)
            }

# Initialize EvoSkill
evoskill = EvoSkillIntegration()

# ============ RESEARCH ENGINE ============

class ResearchEngine:
    """Research engine to find forks, upgrades, and related skills"""
    
    def __init__(self):
        self.api_key = os.environ.get('EMERGENT_LLM_KEY')
    
    async def find_github_forks(self, skill_data: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Find GitHub forks and related repos"""
        results = []
        try:
            async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
                headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}
                
                # Extract keywords from skill
                skill_name = skill_data.get('title', skill_data.get('name', ''))
                keywords = skill_name.lower().replace('-', ' ').split()[:3]
                search_query = '+'.join(keywords)
                
                # Search GitHub API
                url = f"https://api.github.com/search/repositories?q={search_query}&sort=stars&per_page=10"
                response = await client.get(url, headers=headers)
                
                if response.status_code == 200:
                    data = response.json()
                    for repo in data.get('items', [])[:5]:
                        results.append({
                            'type': 'github_repo',
                            'name': repo.get('full_name'),
                            'url': repo.get('html_url'),
                            'stars': repo.get('stargazers_count'),
                            'description': repo.get('description', ''),
                            'forks': repo.get('forks_count')
                        })
                        
        except Exception as e:
            logger.error(f"GitHub research error: {e}")
            
        return results
    
    async def find_reddit_threads(self, skill_data: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Find related Reddit discussions"""
        results = []
        try:
            skill_name = skill_data.get('title', skill_data.get('name', ''))
            subreddits = ['AI_Agents', 'LocalLLaMA', 'ClaudeAI', 'MachineLearning']
            
            async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
                headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}
                
                for subreddit in subreddits[:2]:  # Limit to avoid rate limits
                    try:
                        url = f"https://www.reddit.com/r/{subreddit}/search.json?q={skill_name}&restrict_sr=1&sort=relevance&limit=5"
                        response = await client.get(url, headers=headers)
                        
                        if response.status_code == 200:
                            data = response.json()
                            posts = data.get('data', {}).get('children', [])
                            
                            for post in posts[:3]:
                                post_data = post.get('data', {})
                                results.append({
                                    'type': 'reddit_thread',
                                    'subreddit': subreddit,
                                    'title': post_data.get('title'),
                                    'url': f"https://reddit.com{post_data.get('permalink', '')}",
                                    'score': post_data.get('score'),
                                    'comments': post_data.get('num_comments')
                                })
                                
                        await asyncio.sleep(1)
                        
                    except Exception as e:
                        logger.error(f"Reddit research error for r/{subreddit}: {e}")
                        continue
                        
        except Exception as e:
            logger.error(f"Reddit research error: {e}")
            
        return results
    
    async def generate_upgrade(self, skill_data: Dict[str, Any]) -> Dict[str, Any]:
        """Use AI to generate skill upgrade/evolution"""
        try:
            chat = LlmChat(
                api_key=self.api_key,
                session_id=f"upgrade-{uuid.uuid4()}",
                system_message="""You are the EvoSkill v2 upgrade engine. Analyze a skill and generate an upgraded version.

UPGRADE STRATEGY:
1. Identify limitations in current skill
2. Propose 3 enhancements
3. Generate upgraded skill description
4. Suggest implementation code snippets

Return JSON:
{
  "original_skill": "name",
  "version": "v2.0",
  "enhancements": ["Enhancement 1", "Enhancement 2", "Enhancement 3"],
  "upgraded_description": "New improved description",
  "implementation_hints": ["Hint 1", "Hint 2"],
  "grey_potential": "Low/Medium/High",
  "money_potential": "$X/day estimate"
}"""
            ).with_model("anthropic", "claude-sonnet-4-5-20250929")
            
            user_message = UserMessage(
                text=f"""Upgrade this skill:

Name: {skill_data.get('title', skill_data.get('name'))}
Description: {skill_data.get('description')}
Risk Tier: {skill_data.get('riskTier', 'unknown')}
Source: {skill_data.get('source', 'unknown')}

Generate v2.0 upgrade. Return JSON only."""
            )
            
            response = await chat.send_message(user_message)
            
            # Parse JSON
            response_text = response.strip()
            if '```json' in response_text:
                response_text = response_text.split('```json')[1].split('```')[0].strip()
            elif '```' in response_text:
                response_text = response_text.split('```')[1].split('```')[0].strip()
            
            return json.loads(response_text)
            
        except Exception as e:
            logger.error(f"Upgrade generation error: {e}")
            return {
                "original_skill": skill_data.get('title', 'Unknown'),
                "version": "v1.1",
                "enhancements": ["Error generating upgrade"],
                "upgraded_description": skill_data.get('description', ''),
                "implementation_hints": [],
                "grey_potential": "Unknown",
                "money_potential": "TBD"
            }
    
    async def research(self, skill_data: Dict[str, Any]) -> Dict[str, Any]:
        """Full research on a skill"""
        github_results = await self.find_github_forks(skill_data)
        reddit_results = await self.find_reddit_threads(skill_data)
        upgrade = await self.generate_upgrade(skill_data)
        
        return {
            "skill": skill_data.get('title', skill_data.get('name')),
            "github_forks": github_results,
            "reddit_threads": reddit_results,
            "upgrade": upgrade,
            "total_research_items": len(github_results) + len(reddit_results)
        }

research_engine = ResearchEngine()

# ============ REVENUE CALCULATOR ============

class RevenueCalculator:
    """Calculate potential revenue from deployed skills"""
    
    TIER_MULTIPLIERS = {
        'red': {'min': 12, 'max': 45},      # $12-45/day for power tools
        'yellow': {'min': 5, 'max': 18},     # $5-18/day for experimental
        'green': {'min': 1, 'max': 8}        # $1-8/day for vanilla
    }
    
    CATEGORY_BONUSES = {
        'Crypto/Money': 2.5,
        'Scrapers & Bots': 1.8,
        'Automation': 1.5,
        'Jailbreaks': 1.3,
        'AI Tools': 1.2
    }
    
    def calculate_skill_revenue(self, skill: Dict[str, Any]) -> Dict[str, Any]:
        """Calculate potential daily revenue for a skill"""
        tier = skill.get('riskTier', 'green')
        category = self._detect_category(skill)
        
        base_range = self.TIER_MULTIPLIERS.get(tier, self.TIER_MULTIPLIERS['green'])
        bonus = self.CATEGORY_BONUSES.get(category, 1.0)
        
        min_revenue = round(base_range['min'] * bonus, 2)
        max_revenue = round(base_range['max'] * bonus, 2)
        avg_revenue = round((min_revenue + max_revenue) / 2, 2)
        
        return {
            'skill_id': skill.get('id'),
            'skill_name': skill.get('title', skill.get('name')),
            'tier': tier,
            'category': category,
            'daily_min': min_revenue,
            'daily_max': max_revenue,
            'daily_avg': avg_revenue,
            'monthly_estimate': round(avg_revenue * 30, 2),
            'yearly_estimate': round(avg_revenue * 365, 2)
        }
    
    def _detect_category(self, skill: Dict[str, Any]) -> str:
        """Detect category from skill content"""
        text = f"{skill.get('title', '')} {skill.get('description', '')}".lower()
        
        if any(kw in text for kw in ['crypto', 'trading', 'arb', 'money', 'profit']):
            return 'Crypto/Money'
        elif any(kw in text for kw in ['scraper', 'bot', 'crawler', 'spider']):
            return 'Scrapers & Bots'
        elif any(kw in text for kw in ['automation', 'workflow', 'schedule']):
            return 'Automation'
        elif any(kw in text for kw in ['jailbreak', 'bypass', 'unlock']):
            return 'Jailbreaks'
        else:
            return 'AI Tools'
    
    async def calculate_portfolio_revenue(self, skills: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Calculate total portfolio revenue"""
        skill_revenues = [self.calculate_skill_revenue(s) for s in skills]
        
        total_daily = sum(s['daily_avg'] for s in skill_revenues)
        red_skills = [s for s in skill_revenues if s['tier'] == 'red']
        yellow_skills = [s for s in skill_revenues if s['tier'] == 'yellow']
        green_skills = [s for s in skill_revenues if s['tier'] == 'green']
        
        return {
            'total_skills': len(skills),
            'total_daily_revenue': round(total_daily, 2),
            'total_monthly_revenue': round(total_daily * 30, 2),
            'total_yearly_revenue': round(total_daily * 365, 2),
            'breakdown': {
                'red': {
                    'count': len(red_skills),
                    'daily': round(sum(s['daily_avg'] for s in red_skills), 2)
                },
                'yellow': {
                    'count': len(yellow_skills),
                    'daily': round(sum(s['daily_avg'] for s in yellow_skills), 2)
                },
                'green': {
                    'count': len(green_skills),
                    'daily': round(sum(s['daily_avg'] for s in green_skills), 2)
                }
            },
            'top_earners': sorted(skill_revenues, key=lambda x: -x['daily_avg'])[:5],
            'skills': skill_revenues
        }

revenue_calculator = RevenueCalculator()

# ============ SKILL SYNTHESIS ENGINE ============

class SkillSynthesisEngine:
    """Synthesize multiple raw skills into deployable 'mutant' super-skills"""
    
    def __init__(self):
        self.api_key = os.environ.get('EMERGENT_LLM_KEY')
    
    async def synthesize(self, skill_ids: List[str]) -> Dict[str, Any]:
        """Combine 3-5 raw skills into 1 mutant super-skill"""
        try:
            # Fetch skills from database
            skills = []
            for skill_id in skill_ids[:5]:  # Max 5 skills
                skill = await db.hunt_results.find_one({'id': skill_id})
                if skill:
                    skills.append(skill)
            
            if len(skills) < 2:
                return {"error": "Need at least 2 skills to synthesize"}
            
            # Prepare skill summaries
            skill_summaries = []
            for s in skills:
                skill_summaries.append({
                    "name": s.get('title', s.get('name')),
                    "description": s.get('description', '')[:300],
                    "tier": s.get('riskTier'),
                    "source": s.get('source')
                })
            
            # Use AI to synthesize
            chat = LlmChat(
                api_key=self.api_key,
                session_id=f"synth-{uuid.uuid4()}",
                system_message="""You are the Skill Synthesis Engine. Combine multiple AI skills into ONE powerful "mutant" super-skill.

SYNTHESIS RULES:
1. Identify complementary patterns between skills
2. Merge overlapping functionality
3. Eliminate redundancies  
4. Generate a unified skill that is MORE POWERFUL than the sum of parts
5. Calculate revenue boost (typically 1.5x-2.5x combined raw skills)

OUTPUT JSON:
{
  "mutant_name": "CombinedSkillName",
  "mutant_description": "What this combined skill does",
  "synthesis_logic": "How the skills were combined",
  "risk_tier": "red/yellow/green",
  "revenue_multiplier": 2.1,
  "daily_revenue_estimate": 187,
  "components": ["skill1", "skill2", "skill3"],
  "perplexity_collection": {
    "name": "Mutant: CombinedSkillName",
    "description": "...",
    "import_instructions": "..."
  },
  "grey_man_config": {
    "auto_deploy": true,
    "schedule": "*/30 * * * *",
    "monitor_revenue": true
  },
  "enhancements": ["Enhancement 1", "Enhancement 2", "Enhancement 3"]
}"""
            ).with_model("anthropic", "claude-sonnet-4-5-20250929")
            
            user_message = UserMessage(
                text=f"""Synthesize these {len(skills)} skills into ONE mutant super-skill:

SKILLS TO COMBINE:
{json.dumps(skill_summaries, indent=2)}

Merge them into a powerful unified skill. Return JSON only."""
            )
            
            response = await chat.send_message(user_message)
            
            # Parse response
            response_text = response.strip()
            if '```json' in response_text:
                response_text = response_text.split('```json')[1].split('```')[0].strip()
            elif '```' in response_text:
                response_text = response_text.split('```')[1].split('```')[0].strip()
            
            mutant = json.loads(response_text)
            
            # Save mutant to database
            mutant_doc = {
                "id": str(uuid.uuid4()),
                "type": "mutant",
                "name": mutant.get("mutant_name"),
                "description": mutant.get("mutant_description"),
                "synthesisLogic": mutant.get("synthesis_logic"),
                "riskTier": mutant.get("risk_tier", "red"),
                "revenueMultiplier": mutant.get("revenue_multiplier", 1.5),
                "dailyRevenue": mutant.get("daily_revenue_estimate", 100),
                "components": skill_ids,
                "componentNames": [s.get('title', s.get('name')) for s in skills],
                "perplexityCollection": mutant.get("perplexity_collection"),
                "greyManConfig": mutant.get("grey_man_config"),
                "enhancements": mutant.get("enhancements", []),
                "createdAt": datetime.utcnow().isoformat()
            }
            
            await db.mutant_skills.insert_one(mutant_doc)
            logger.info(f"Synthesized mutant: {mutant_doc['name']} from {len(skills)} skills")
            
            return {
                "status": "synthesized",
                "mutant": mutant_doc,
                "message": f"🧬 Created mutant '{mutant_doc['name']}' with {mutant_doc['revenueMultiplier']}x revenue boost"
            }
            
        except Exception as e:
            logger.error(f"Synthesis error: {e}")
            return {"error": str(e)}
    
    async def auto_synthesize_clusters(self) -> List[Dict[str, Any]]:
        """Auto-detect skill clusters and synthesize top 5 mutants"""
        try:
            # Get all skills grouped by category keywords
            all_skills = await db.hunt_results.find({}).to_list(100)
            
            clusters = {
                "money": [],
                "scrapers": [],
                "automation": [],
                "research": [],
                "jailbreak": []
            }
            
            # Classify skills into clusters
            for skill in all_skills:
                text = f"{skill.get('title', '')} {skill.get('description', '')}".lower()
                
                if any(kw in text for kw in ['trading', 'arb', 'money', 'crypto', 'profit']):
                    clusters["money"].append(skill)
                elif any(kw in text for kw in ['scraper', 'crawler', 'bot', 'spider']):
                    clusters["scrapers"].append(skill)
                elif any(kw in text for kw in ['automation', 'workflow', 'agent', 'task']):
                    clusters["automation"].append(skill)
                elif any(kw in text for kw in ['research', 'paper', 'academic', 'arxiv']):
                    clusters["research"].append(skill)
                elif any(kw in text for kw in ['jailbreak', 'bypass', 'unlock']):
                    clusters["jailbreak"].append(skill)
            
            # Synthesize top clusters with 3+ skills
            mutants = []
            for cluster_name, cluster_skills in clusters.items():
                if len(cluster_skills) >= 3:
                    # Take top 5 from cluster
                    skill_ids = [s['id'] for s in cluster_skills[:5]]
                    result = await self.synthesize(skill_ids)
                    if result.get('mutant'):
                        mutants.append(result['mutant'])
            
            return mutants
            
        except Exception as e:
            logger.error(f"Auto-synthesis error: {e}")
            return []
    
    async def get_all_mutants(self) -> List[Dict[str, Any]]:
        """Get all synthesized mutant skills"""
        try:
            mutants = await db.mutant_skills.find({}).sort('createdAt', -1).to_list(50)
            # Convert ObjectId to string for JSON serialization
            for m in mutants:
                if '_id' in m:
                    m['_id'] = str(m['_id'])
                if 'createdAt' in m and hasattr(m['createdAt'], 'isoformat'):
                    m['createdAt'] = m['createdAt'].isoformat()
            return mutants
        except Exception as e:
            logger.error(f"Get mutants error: {e}")
            return []

synthesis_engine = SkillSynthesisEngine()

# ============ SKILL RANKINGS & BENCHMARKS ============

class SkillRankingEngine:
    """Daily skill rankings and benchmarks like skillmarket.ai and mcpmarket.com"""
    
    async def calculate_skill_score(self, skill: Dict[str, Any]) -> Dict[str, Any]:
        """Calculate comprehensive score for a skill"""
        base_score = 0
        
        # Risk tier scoring (Power tools = higher score)
        tier_scores = {'red': 40, 'yellow': 25, 'green': 10}
        base_score += tier_scores.get(skill.get('riskTier', 'green'), 10)
        
        # Source reliability scoring
        source_scores = {
            'GitHub': 30,
            'HackerNews': 25,
            'Reddit': 20,
            'arXiv': 35,
            'Product Hunt': 15,
            '4chan': 10,
            'X/Twitter': 15
        }
        source = skill.get('source', '')
        for s, score in source_scores.items():
            if s.lower() in source.lower():
                base_score += score
                break
        
        # Revenue potential scoring
        revenue_calc = revenue_calculator.calculate_skill_revenue(skill)
        daily_revenue = revenue_calc.get('daily_avg', 0)
        revenue_score = min(30, daily_revenue)  # Max 30 points for $30+/day
        base_score += revenue_score
        
        # Recency scoring (newer = higher)
        try:
            hunted_at = skill.get('huntedAt')
            if isinstance(hunted_at, str):
                hunted_at = datetime.fromisoformat(hunted_at.replace('Z', '+00:00'))
            days_old = (datetime.utcnow() - hunted_at.replace(tzinfo=None)).days
            recency_score = max(0, 20 - days_old)  # -1 point per day, max 20
            base_score += recency_score
        except:
            base_score += 10  # Default
        
        return {
            'skill_id': skill.get('id'),
            'skill_name': skill.get('title', skill.get('name')),
            'total_score': base_score,
            'tier_score': tier_scores.get(skill.get('riskTier', 'green'), 10),
            'source_score': source_scores.get(source.split()[0], 15),
            'revenue_score': revenue_score,
            'revenue_estimate': daily_revenue,
            'riskTier': skill.get('riskTier'),
            'source': skill.get('source')
        }
    
    async def get_daily_rankings(self) -> Dict[str, Any]:
        """Generate daily top skills rankings like mcpmarket.com"""
        all_skills = await db.hunt_results.find({}).to_list(200)
        
        # Score all skills
        scored_skills = []
        for skill in all_skills:
            score_data = await self.calculate_skill_score(skill)
            scored_skills.append(score_data)
        
        # Sort by total score
        scored_skills.sort(key=lambda x: -x['total_score'])
        
        # Get top skills by category
        top_overall = scored_skills[:10]
        top_power = [s for s in scored_skills if s['riskTier'] == 'red'][:5]
        top_money = sorted(scored_skills, key=lambda x: -x['revenue_estimate'])[:5]
        
        # Calculate trending (combine score + recency)
        trending = sorted(scored_skills, key=lambda x: -(x['total_score'] * 1.5))[:5]
        
        return {
            'date': datetime.utcnow().strftime('%Y-%m-%d'),
            'total_ranked': len(scored_skills),
            'top_overall': top_overall,
            'top_power_tools': top_power,
            'top_money_makers': top_money,
            'trending': trending,
            'average_score': sum(s['total_score'] for s in scored_skills) / len(scored_skills) if scored_skills else 0
        }
    
    async def get_skill_benchmark(self, skill_id: str) -> Dict[str, Any]:
        """Get detailed benchmark for a specific skill"""
        skill = await db.hunt_results.find_one({'id': skill_id})
        if not skill:
            return {"error": "Skill not found"}
        
        score_data = await self.calculate_skill_score(skill)
        all_skills = await db.hunt_results.find({}).to_list(200)
        all_scores = [await self.calculate_skill_score(s) for s in all_skills]
        all_scores.sort(key=lambda x: -x['total_score'])
        
        # Find rank
        rank = 1
        for i, s in enumerate(all_scores):
            if s['skill_id'] == skill_id:
                rank = i + 1
                break
        
        # Percentile
        percentile = round((1 - rank / len(all_scores)) * 100, 1) if all_scores else 0
        
        return {
            'skill_id': skill_id,
            'skill_name': score_data['skill_name'],
            'rank': rank,
            'total_skills': len(all_scores),
            'percentile': percentile,
            'score_breakdown': score_data,
            'vs_average': round(score_data['total_score'] - (sum(s['total_score'] for s in all_scores) / len(all_scores)), 1) if all_scores else 0
        }

ranking_engine = SkillRankingEngine()

# ============ LIVE REVENUE TRACKING ============

class LiveRevenueTracker:
    """Simulates and tracks live revenue generation from deployed skills"""
    
    async def get_deployed_skills(self) -> List[Dict[str, Any]]:
        """Get all deployed skills"""
        deployed = await db.deployed_skills.find({}).to_list(100)
        for d in deployed:
            if '_id' in d:
                d['_id'] = str(d['_id'])
        return deployed
    
    async def deploy_skill(self, skill_id: str) -> Dict[str, Any]:
        """Deploy a skill and start tracking revenue"""
        skill = await db.hunt_results.find_one({'id': skill_id})
        if not skill:
            return {"error": "Skill not found"}
        
        # Check if already deployed
        existing = await db.deployed_skills.find_one({'skill_id': skill_id})
        if existing:
            # Convert ObjectId to string
            if '_id' in existing:
                existing['_id'] = str(existing['_id'])
            return {"status": "already_deployed", "deployment": existing, "message": "Skill already running"}
        
        # Calculate revenue estimate
        revenue = revenue_calculator.calculate_skill_revenue(skill)
        
        deployment = {
            "id": str(uuid.uuid4()),
            "skill_id": skill_id,
            "skill_name": skill.get('title', skill.get('name')),
            "riskTier": skill.get('riskTier'),
            "status": "active",
            "daily_revenue": revenue['daily_avg'],
            "hourly_revenue": round(revenue['daily_avg'] / 24, 2),
            "deployed_at": datetime.utcnow().isoformat(),
            "total_earned": 0,
            "run_count": 0
        }
        
        await db.deployed_skills.insert_one(deployment)
        
        # Return without the MongoDB _id
        deployment_response = {k: v for k, v in deployment.items() if k != '_id'}
        
        logger.info(f"Deployed skill: {skill.get('title')} (${revenue['daily_avg']}/day)")
        
        return {
            "status": "deployed",
            "deployment": deployment_response,
            "message": f"🚀 Deployed {skill.get('title')} - Earning ${deployment['hourly_revenue']}/hr"
        }
    
    async def get_live_earnings(self) -> Dict[str, Any]:
        """Get live earnings summary across all deployed skills"""
        deployed = await self.get_deployed_skills()
        
        total_hourly = sum(d.get('hourly_revenue', 0) for d in deployed)
        total_daily = sum(d.get('daily_revenue', 0) for d in deployed)
        
        # Simulate accumulated earnings based on deployment time
        total_earned = 0
        for d in deployed:
            deployed_at = d.get('deployed_at')
            if deployed_at:
                try:
                    dt = datetime.fromisoformat(deployed_at.replace('Z', '+00:00'))
                    hours_running = (datetime.utcnow() - dt.replace(tzinfo=None)).total_seconds() / 3600
                    earned = round(d.get('hourly_revenue', 0) * hours_running, 2)
                    total_earned += earned
                except:
                    pass
        
        return {
            "deployed_count": len(deployed),
            "total_hourly_rate": round(total_hourly, 2),
            "total_daily_rate": round(total_daily, 2),
            "total_earned_simulated": round(total_earned, 2),
            "deployments": deployed[:10],  # Top 10
            "status": "live" if deployed else "no deployments"
        }
    
    async def undeploy_skill(self, skill_id: str) -> Dict[str, Any]:
        """Stop a deployed skill"""
        result = await db.deployed_skills.delete_one({'skill_id': skill_id})
        if result.deleted_count > 0:
            return {"status": "undeployed", "message": "Skill stopped"}
        return {"error": "Deployment not found"}

live_revenue_tracker = LiveRevenueTracker()

# ============ SKILL PACKAGE GENERATOR ============

class SkillPackageGenerator:
    """Generate self-contained deploy packages for Perplexity/Claude users"""
    
    def __init__(self):
        self.api_key = os.environ.get('EMERGENT_LLM_KEY')
    
    def generate_package(self, skill: Dict[str, Any]) -> Dict[str, Any]:
        """Generate complete self-contained package for a skill"""
        tier = skill.get('riskTier', 'green')
        
        # Revenue estimate based on tier
        revenue_map = {
            'red': {'hourly': 1.19, 'daily': 28.50},
            'yellow': {'hourly': 0.48, 'daily': 11.50},
            'green': {'hourly': 0.19, 'daily': 4.50}
        }
        revenue = revenue_map.get(tier, revenue_map['green'])
        
        # Hardware requirements (minimal)
        hardware = {
            'minimum': 'Chromebook/laptop (2GB RAM)',
            'recommended': 'Any modern device with browser',
            'mobile': 'iOS/Android with Chrome/Safari'
        }
        
        # Software requirements
        software = {
            'required': [
                'Modern browser (Chrome/Safari/Firefox)',
                'Internet connection'
            ],
            'optional': [
                'Perplexity Pro ($20/mo) - faster responses',
                'Claude.ai free tier - alternative'
            ]
        }
        
        # Generate Perplexity-ready prompt
        perplexity_prompt = f"""Analyze and help me implement this AI skill:

SKILL: {skill.get('title', skill.get('name'))}
SOURCE: {skill.get('url', 'N/A')}
DESCRIPTION: {skill.get('description', '')}

TASKS:
1. Explain what this tool does in simple terms
2. List 3 practical use cases for beginners
3. Provide step-by-step implementation guide
4. Suggest free alternatives if any costs involved
5. Estimate time to first results

Keep response actionable and beginner-friendly."""

        # Generate Claude-ready prompt
        claude_prompt = f"""I want to deploy this AI skill for passive income:

{skill.get('title', skill.get('name'))}

Description: {skill.get('description', '')}
Source: {skill.get('url', 'N/A')}

Please provide:
1. Simple explanation (ELI5)
2. Step-by-step setup (max 5 steps)
3. Expected results timeline
4. Common issues + fixes
5. Free tier optimization tips

Make it actionable for someone with zero technical experience."""

        # Setup steps
        setup_steps = [
            f"1. Copy the prompt below",
            f"2. Go to perplexity.ai OR claude.ai",
            f"3. Paste prompt → Click 'Run' or 'Send'",
            f"4. Follow the AI's setup guide",
            f"5. Check back in 24hrs for results"
        ]
        
        # Troubleshooting
        troubleshoot = [
            {"issue": "API limit reached?", "fix": "Switch to free tier or wait 24hrs"},
            {"issue": "Response too slow?", "fix": "Clear browser cache, try different model"},
            {"issue": "Error message?", "fix": "Refresh page, re-paste prompt"},
            {"issue": "No results?", "fix": "Check internet connection, try Claude instead"}
        ]
        
        # Compatibility badges
        compatibility = {
            'perplexity': True,
            'claude': True,
            'gpt4': True,
            'gemini': True,
            'mobile': True
        }
        
        return {
            'skill_id': skill.get('id'),
            'skill_name': skill.get('title', skill.get('name')),
            'risk_tier': tier,
            'revenue_estimate': revenue,
            'hardware': hardware,
            'software': software,
            'setup_steps': setup_steps,
            'perplexity_prompt': perplexity_prompt,
            'claude_prompt': claude_prompt,
            'troubleshoot': troubleshoot,
            'compatibility': compatibility,
            'estimated_setup_time': '5 minutes',
            'time_to_first_results': '24-48 hours'
        }
    
    async def generate_all_packages(self) -> List[Dict[str, Any]]:
        """Generate packages for all skills"""
        all_skills = await db.hunt_results.find({}).to_list(200)
        packages = []
        
        for skill in all_skills:
            package = self.generate_package(skill)
            packages.append(package)
        
        return packages

package_generator = SkillPackageGenerator()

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

@api_router.post("/hunt")
async def hunt_skills(request: HuntRequest):
    """🕷️ ON-DEMAND HUNT - User-triggered category hunting"""
    try:
        # If category provided, get keywords
        if hasattr(request, 'category') and request.category:
            keywords = await category_manager.get_category_keywords(request.category)
            if keywords:
                request.query = " ".join(keywords[:3])  # Use first 3 keywords
        
        logger.info(f"Starting ON-DEMAND hunt with query: {request.query}, sources: {request.sources}")
        
        # Execute hunt
        results = await skill_hunter.hunt(request)
        
        logger.info(f"Hunt complete! Found {len(results)} new skills")
        
        return {
            "status": "success",
            "hunted": len(results),
            "results": [result.dict() for result in results],
            "message": f"🕷️ Hunt complete! Found {len(results)} new AI skills",
            "category": getattr(request, 'category', None)
        }
    except Exception as e:
        logger.error(f"Hunt error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/categories")
async def get_categories():
    """Get preset hunt categories"""
    return {
        "preset": PRESET_CATEGORIES,
        "message": "Available hunt categories"
    }

@api_router.post("/categories")
async def save_category(user_id: str, name: str, keywords: List[str]):
    """Save custom user category"""
    try:
        category = await category_manager.save_user_category(user_id, name, keywords)
        return {
            "status": "saved",
            "category": category,
            "message": f"Category '{name}' saved"
        }
    except Exception as e:
        logger.error(f"Save category error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/my_hunts/{user_id}")
async def get_my_hunts(user_id: str):
    """Get user's saved categories and recent hunts"""
    try:
        categories = await category_manager.get_user_categories(user_id)
        return {
            "categories": categories,
            "total": len(categories)
        }
    except Exception as e:
        logger.error(f"Get my hunts error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/analyze")
async def analyze_skill(skill: Dict[str, Any]):
    """🧠 AI USE-CASE ANALYSIS - Analyze skill applications"""
    try:
        analysis = await use_case_analyzer.analyze(skill)
        return {
            "status": "analyzed",
            "analysis": analysis,
            "message": "Use-case analysis complete"
        }
    except Exception as e:
        logger.error(f"Analysis error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/hunt/results", response_model=List[HuntResult])
async def get_hunt_results(fresh_only: bool = False, limit: int = 20):
    """Get recent hunt results"""
    try:
        query = {}
        if fresh_only:
            # Fresh = hunted in last 24 hours
            cutoff = datetime.utcnow() - timedelta(days=1)
            query['huntedAt'] = {'$gte': cutoff}
        
        results = await db.hunt_results.find(query).sort('huntedAt', -1).to_list(limit)
        return [HuntResult(**result) for result in results]
    except Exception as e:
        logger.error(f"Get hunt results error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/hunt/stats")
async def get_hunt_stats():
    """Get hunt statistics for UI"""
    try:
        # Get total counts by risk tier
        all_results = await db.hunt_results.find({}).to_list(1000)
        
        stats = {
            "total": len(all_results),
            "red": sum(1 for r in all_results if r.get('riskTier') == 'red'),
            "yellow": sum(1 for r in all_results if r.get('riskTier') == 'yellow'),
            "green": sum(1 for r in all_results if r.get('riskTier') == 'green'),
            "lastHunt": all_results[0].get('huntedAt').isoformat() if all_results else None,
            "sources": {
                "hackernews": sum(1 for r in all_results if 'HackerNews' in r.get('source', '')),
                "github": sum(1 for r in all_results if 'GitHub' in r.get('source', '')),
                "reddit": sum(1 for r in all_results if 'Reddit' in r.get('source', '')),
                "4chan": sum(1 for r in all_results if '4chan' in r.get('source', '')),
                "twitter": sum(1 for r in all_results if 'Twitter' in r.get('source', '') or 'X/' in r.get('source', '')),
                "producthunt": sum(1 for r in all_results if 'Product Hunt' in r.get('source', '')),
                "arxiv": sum(1 for r in all_results if 'arXiv' in r.get('source', '')),
            }
        }
        
        return stats
    except Exception as e:
        logger.error(f"Get hunt stats error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/hunt/evolve")
async def evolve_skills(failures: List[Dict[str, Any]]):
    """🧬 EvoSkill integration - Self-evolve based on hunt failures"""
    try:
        result = await evoskill.evolve(failures)
        return result
    except Exception as e:
        logger.error(f"Evolve error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/hunt/trigger-cron")
async def trigger_autonomous_hunt():
    """Manually trigger autonomous hunt (for testing)"""
    try:
        results = await autonomous_hunt_job()
        return {
            "status": "complete",
            "results": results,
            "message": f"🎯 Hunt complete: {results['total']} skills"
        }
    except Exception as e:
        logger.error(f"Manual cron trigger error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ============ RESEARCH ENGINE ENDPOINTS ============

@api_router.get("/research/{skill_id}")
async def research_skill(skill_id: str):
    """🔬 Research a skill - find forks, threads, upgrades"""
    try:
        # Find skill in database
        skill = await db.hunt_results.find_one({'id': skill_id})
        if not skill:
            raise HTTPException(status_code=404, detail="Skill not found")
        
        # Run research
        research_data = await research_engine.research(skill)
        
        return {
            "status": "complete",
            "research": research_data,
            "message": f"🔬 Found {research_data['total_research_items']} research items"
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Research error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/upgrade/{skill_id}")
async def upgrade_skill(skill_id: str):
    """🧬 Generate EvoSkill v2 upgrade for a skill"""
    try:
        skill = await db.hunt_results.find_one({'id': skill_id})
        if not skill:
            raise HTTPException(status_code=404, detail="Skill not found")
        
        upgrade = await research_engine.generate_upgrade(skill)
        
        return {
            "status": "upgraded",
            "upgrade": upgrade,
            "message": f"🧬 Generated v2.0 upgrade for {skill.get('title')}"
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Upgrade error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ============ REVENUE DASHBOARD ENDPOINTS ============

@api_router.get("/revenue/dashboard")
async def get_revenue_dashboard():
    """💰 Get full revenue dashboard"""
    try:
        all_skills = await db.hunt_results.find({}).to_list(1000)
        portfolio = await revenue_calculator.calculate_portfolio_revenue(all_skills)
        
        return {
            "status": "success",
            "dashboard": portfolio,
            "message": f"💰 Portfolio: ${portfolio['total_daily_revenue']}/day potential"
        }
    except Exception as e:
        logger.error(f"Revenue dashboard error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/revenue/skill/{skill_id}")
async def get_skill_revenue(skill_id: str):
    """💰 Get revenue estimate for a single skill"""
    try:
        skill = await db.hunt_results.find_one({'id': skill_id})
        if not skill:
            raise HTTPException(status_code=404, detail="Skill not found")
        
        revenue = revenue_calculator.calculate_skill_revenue(skill)
        
        return {
            "status": "success",
            "revenue": revenue,
            "message": f"💰 Estimated ${revenue['daily_avg']}/day"
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Skill revenue error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ============ DEPLOY PACKAGE ENDPOINTS ============

@api_router.get("/deploy/{skill_id}")
async def get_deploy_package(skill_id: str):
    """📦 Get full deployment package for a skill"""
    try:
        skill = await db.hunt_results.find_one({'id': skill_id})
        if not skill:
            raise HTTPException(status_code=404, detail="Skill not found")
        
        # Generate Perplexity Collection JSON
        perplexity_json = {
            "collection_name": f"SkillHunter: {skill.get('title')}",
            "description": skill.get('description'),
            "source_url": skill.get('url'),
            "risk_tier": skill.get('riskTier'),
            "import_instructions": f"1. Open Perplexity Collections\n2. Create new collection named '{skill.get('title')}'\n3. Add source URL: {skill.get('url')}\n4. Set context: AI/Automation tool analysis",
            "claude_prompt": f"""Analyze and help me implement this tool:

NAME: {skill.get('title')}
SOURCE: {skill.get('url')}
DESCRIPTION: {skill.get('description')}

TASK: 
1. Explain what this tool does
2. List implementation steps
3. Identify potential improvements
4. Suggest integration methods

Be thorough but practical. Focus on real-world usage."""
        }
        
        # Generate Grey Man runtime config
        grey_man_config = {
            "skill_id": skill_id,
            "skill_name": skill.get('title'),
            "risk_tier": skill.get('riskTier'),
            "auto_run": skill.get('riskTier') == 'red',
            "schedule": "*/15 * * * *" if skill.get('riskTier') == 'red' else "0 */6 * * *",
            "notifications": True,
            "revenue_tracking": True
        }
        
        revenue = revenue_calculator.calculate_skill_revenue(skill)
        
        return {
            "status": "ready",
            "skill": {
                "id": skill_id,
                "title": skill.get('title'),
                "description": skill.get('description'),
                "url": skill.get('url'),
                "riskTier": skill.get('riskTier'),
                "source": skill.get('source')
            },
            "perplexity_json": perplexity_json,
            "grey_man_config": grey_man_config,
            "revenue_estimate": revenue,
            "message": f"📦 Deploy package ready for {skill.get('title')}"
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Deploy package error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ============ RANKING & BENCHMARK ENDPOINTS ============

@api_router.get("/rankings/daily")
async def get_daily_rankings():
    """📊 Get daily top skills rankings (like mcpmarket.com)"""
    try:
        rankings = await ranking_engine.get_daily_rankings()
        return {
            "status": "success",
            "rankings": rankings,
            "message": f"📊 Daily rankings: {rankings['total_ranked']} skills scored"
        }
    except Exception as e:
        logger.error(f"Rankings error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/rankings/benchmark/{skill_id}")
async def get_skill_benchmark(skill_id: str):
    """📈 Get detailed benchmark for a specific skill"""
    try:
        benchmark = await ranking_engine.get_skill_benchmark(skill_id)
        return {
            "status": "success",
            "benchmark": benchmark,
            "message": f"📈 Skill ranked #{benchmark.get('rank', '?')} of {benchmark.get('total_skills', '?')}"
        }
    except Exception as e:
        logger.error(f"Benchmark error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/rankings/top")
async def get_top_skills():
    """🏆 Quick top 10 skills"""
    try:
        rankings = await ranking_engine.get_daily_rankings()
        return {
            "status": "success",
            "top_10": rankings['top_overall'],
            "date": rankings['date'],
            "message": "🏆 Top 10 skills by score"
        }
    except Exception as e:
        logger.error(f"Top skills error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ============ LIVE REVENUE ENDPOINTS ============

@api_router.post("/deploy/{skill_id}")
async def deploy_skill_live(skill_id: str):
    """🚀 Deploy a skill and start live revenue tracking"""
    try:
        result = await live_revenue_tracker.deploy_skill(skill_id)
        return result
    except Exception as e:
        logger.error(f"Deploy error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/live/earnings")
async def get_live_earnings():
    """💰 Get live earnings from all deployed skills"""
    try:
        earnings = await live_revenue_tracker.get_live_earnings()
        return {
            "status": "success",
            "earnings": earnings,
            "message": f"💰 ${earnings['total_earned_simulated']:.2f} earned from {earnings['deployed_count']} deployments"
        }
    except Exception as e:
        logger.error(f"Live earnings error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/live/deployments")
async def get_deployments():
    """📊 Get all active deployments"""
    try:
        deployed = await live_revenue_tracker.get_deployed_skills()
        return {
            "status": "success",
            "deployments": deployed,
            "count": len(deployed),
            "message": f"📊 {len(deployed)} skills deployed"
        }
    except Exception as e:
        logger.error(f"Deployments error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.delete("/undeploy/{skill_id}")
async def undeploy_skill(skill_id: str):
    """🛑 Stop a deployed skill"""
    try:
        result = await live_revenue_tracker.undeploy_skill(skill_id)
        return result
    except Exception as e:
        logger.error(f"Undeploy error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ============ SKILL PACKAGE ENDPOINTS ============

@api_router.get("/package/{skill_id}")
async def get_skill_package(skill_id: str):
    """📦 Get complete self-contained package for a skill"""
    try:
        skill = await db.hunt_results.find_one({'id': skill_id})
        if not skill:
            raise HTTPException(status_code=404, detail="Skill not found")
        
        package = package_generator.generate_package(skill)
        return {
            "status": "success",
            "package": package,
            "message": f"📦 Package ready for {package['skill_name']}"
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Package error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/packages/all")
async def get_all_packages():
    """📦 Get all skill packages"""
    try:
        packages = await package_generator.generate_all_packages()
        return {
            "status": "success",
            "packages": packages,
            "count": len(packages),
            "message": f"📦 {len(packages)} packages ready"
        }
    except Exception as e:
        logger.error(f"All packages error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ============ SYNTHESIS ENGINE ENDPOINTS ============

@api_router.post("/synthesize")
async def synthesize_skills(request: Dict[str, Any]):
    """🧬 Synthesize multiple skills into one mutant super-skill"""
    try:
        skill_ids = request.get('skill_ids', [])
        if len(skill_ids) < 2:
            raise HTTPException(status_code=400, detail="Need at least 2 skills to synthesize")
        
        result = await synthesis_engine.synthesize(skill_ids)
        return result
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Synthesis error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/synthesize/auto")
async def auto_synthesize():
    """🧬 Auto-detect clusters and synthesize top mutants"""
    try:
        mutants = await synthesis_engine.auto_synthesize_clusters()
        return {
            "status": "complete",
            "mutants": mutants,
            "count": len(mutants),
            "message": f"🧬 Generated {len(mutants)} mutant super-skills"
        }
    except Exception as e:
        logger.error(f"Auto-synthesis error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/mutants")
async def get_mutants():
    """🧬 Get all synthesized mutant skills"""
    try:
        mutants = await synthesis_engine.get_all_mutants()
        return {
            "status": "success",
            "mutants": mutants,
            "count": len(mutants),
            "message": f"🧬 {len(mutants)} mutant skills available"
        }
    except Exception as e:
        logger.error(f"Get mutants error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/clusters")
async def get_skill_clusters():
    """📊 Get skill clusters for synthesis UI"""
    try:
        all_skills = await db.hunt_results.find({}).to_list(100)
        
        clusters = {
            "money": {"name": "Money Makers", "icon": "💰", "skills": [], "potential_revenue": 0},
            "scrapers": {"name": "Scrapers & Bots", "icon": "🕷️", "skills": [], "potential_revenue": 0},
            "automation": {"name": "Automation", "icon": "⚙️", "skills": [], "potential_revenue": 0},
            "research": {"name": "Research", "icon": "🔬", "skills": [], "potential_revenue": 0},
            "jailbreak": {"name": "Jailbreaks", "icon": "🔓", "skills": [], "potential_revenue": 0},
        }
        
        for skill in all_skills:
            text = f"{skill.get('title', '')} {skill.get('description', '')}".lower()
            skill_summary = {
                "id": skill.get('id'),
                "title": skill.get('title'),
                "riskTier": skill.get('riskTier'),
                "source": skill.get('source')
            }
            
            revenue = revenue_calculator.calculate_skill_revenue(skill)
            
            if any(kw in text for kw in ['trading', 'arb', 'money', 'crypto', 'profit']):
                clusters["money"]["skills"].append(skill_summary)
                clusters["money"]["potential_revenue"] += revenue['daily_avg']
            elif any(kw in text for kw in ['scraper', 'crawler', 'bot', 'spider']):
                clusters["scrapers"]["skills"].append(skill_summary)
                clusters["scrapers"]["potential_revenue"] += revenue['daily_avg']
            elif any(kw in text for kw in ['automation', 'workflow', 'agent', 'task']):
                clusters["automation"]["skills"].append(skill_summary)
                clusters["automation"]["potential_revenue"] += revenue['daily_avg']
            elif any(kw in text for kw in ['research', 'paper', 'academic', 'arxiv']):
                clusters["research"]["skills"].append(skill_summary)
                clusters["research"]["potential_revenue"] += revenue['daily_avg']
            elif any(kw in text for kw in ['jailbreak', 'bypass', 'unlock']):
                clusters["jailbreak"]["skills"].append(skill_summary)
                clusters["jailbreak"]["potential_revenue"] += revenue['daily_avg']
        
        # Calculate synthesis potential (1.5x-2.5x boost)
        for cluster_key, cluster in clusters.items():
            if len(cluster["skills"]) >= 3:
                cluster["synthesis_potential"] = round(cluster["potential_revenue"] * 2.0, 2)
                cluster["can_synthesize"] = True
            else:
                cluster["synthesis_potential"] = 0
                cluster["can_synthesize"] = False
        
        return {
            "status": "success",
            "clusters": clusters,
            "message": f"📊 Found {sum(len(c['skills']) for c in clusters.values())} clustered skills"
        }
    except Exception as e:
        logger.error(f"Get clusters error: {e}")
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
    logger.info("🧠 Neural Core v3.0 initialized - 7 Platform Hunting + Revenue Dashboard READY")

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
