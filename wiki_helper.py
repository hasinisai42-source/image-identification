import requests
import logging

# Set up logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

USER_AGENT = "PulseVisionAI/1.0 (contact@example.com)"
HEADERS = {"User-Agent": USER_AGENT}
WIKI_API_URL = "https://en.wikipedia.org/w/api.php"

def search_wikipedia(query: str) -> str:
    """
    Search Wikipedia for a given term using the OpenSearch API.
    Returns the title of the best matching page, or None if no match is found.
    """
    if not query or not query.strip():
        return None
    
    params = {
        "action": "opensearch",
        "search": query.strip(),
        "limit": 5,
        "namespace": 0,
        "format": "json"
    }
    
    try:
        response = requests.get(WIKI_API_URL, headers=HEADERS, params=params, timeout=10)
        response.raise_for_status()
        data = response.json()
        
        # OpenSearch format: [search_query, [title1, title2, ...], [description1, ...], [link1, ...]]
        titles = data[1]
        if titles:
            logger.info(f"Wikipedia search for '{query}' matched page: '{titles[0]}'")
            return titles[0]
        
        logger.warning(f"Wikipedia search for '{query}' returned no results.")
        return None
    except Exception as e:
        logger.error(f"Error searching Wikipedia for '{query}': {e}")
        return None

def fetch_page_data(title: str) -> dict:
    """
    Fetch the intro text (summary), main image, and page URL for a specific Wikipedia title.
    """
    default_result = {
        "title": title,
        "summary": "",
        "image_url": None,
        "page_url": f"https://en.wikipedia.org/wiki/{title.replace(' ', '_')}" if title else "",
        "success": False,
        "error": None
    }
    
    if not title:
        default_result["error"] = "No page title provided."
        return default_result
    
    params = {
        "action": "query",
        "format": "json",
        "titles": title,
        "prop": "extracts|pageimages|info",
        "exintro": True,          # Only get the summary (intro section)
        "explaintext": True,      # Return plain text instead of HTML
        "piprop": "original",     # Get the original image URL
        "inprop": "url",          # Get canonical page URL
        "redirects": 1            # Follow page redirects
    }
    
    try:
        response = requests.get(WIKI_API_URL, headers=HEADERS, params=params, timeout=10)
        response.raise_for_status()
        data = response.json()
        
        pages = data.get("query", {}).get("pages", {})
        if not pages:
            default_result["error"] = "Page not found."
            return default_result
            
        page_id = list(pages.keys())[0]
        
        # If page_id is "-1", the page doesn't exist
        if page_id == "-1":
            default_result["error"] = "Page does not exist."
            return default_result
            
        page_data = pages[page_id]
        
        result = {
            "title": page_data.get("title", title),
            "summary": page_data.get("extract", ""),
            "image_url": page_data.get("original", {}).get("source", None),
            "page_url": page_data.get("fullurl", default_result["page_url"]),
            "success": True,
            "error": None
        }
        return result
        
    except Exception as e:
        logger.error(f"Error fetching Wikipedia data for page '{title}': {e}")
        default_result["error"] = str(e)
        return default_result
