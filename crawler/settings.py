"""Scrapy settings - polite, single-domain, English only.

Polite profile for the scheduled daily crawl (ENGINEERING_PLAN.md decision
D7): obey robots.txt, at least one second between requests to a domain, and
AutoThrottle backing off when the sites slow down.
"""

from pathlib import Path


ROOT_DIR = Path(__file__).resolve().parents[1]

BOT_NAME = "jw_research"

SPIDER_MODULES = ["crawler.spiders"]
NEWSPIDER_MODULE = "crawler.spiders"

# Identify the crawler (keep this honest and stable).
USER_AGENT = "JW_Research_Personal_Bot/0.1 (private study; contact: owner)"

# Polite crawl profile (decision D7).
ROBOTSTXT_OBEY = True

# One request at a time per domain, at least a second apart.
CONCURRENT_REQUESTS = 4
CONCURRENT_REQUESTS_PER_DOMAIN = 1
DOWNLOAD_DELAY = 1.0
# No jitter: Scrapy would otherwise wait 0.5-1.5x the delay. AutoThrottle
# never goes below DOWNLOAD_DELAY, so every gap is at least a second.
RANDOMIZE_DOWNLOAD_DELAY = False

# Back off automatically when responses slow down.
AUTOTHROTTLE_ENABLED = True
AUTOTHROTTLE_START_DELAY = 1.0
AUTOTHROTTLE_MAX_DELAY = 30.0
AUTOTHROTTLE_TARGET_CONCURRENCY = 1.0

# Cache responses to avoid refetching during development.
HTTPCACHE_ENABLED = True
HTTPCACHE_DIR = str(ROOT_DIR / "data" / "httpcache")
HTTPCACHE_POLICY = "scrapy.extensions.httpcache.RFC2616Policy"
HTTPCACHE_STORAGE = "scrapy.extensions.httpcache.FilesystemCacheStorage"

# Retry transient errors and rate-limits.
RETRY_ENABLED = True
RETRY_TIMES = 1
RETRY_HTTP_CODES = [
    408,
    429,
    500,
    502,
    503,
    504,
    522,
    524,
]

# Keep timeouts shorter so stalled requests do not block progress.
DOWNLOAD_TIMEOUT = 20

DEFAULT_REQUEST_HEADERS = {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9",
    "Accept-Language": "en-US,en;q=0.9",
}

FEED_EXPORT_ENCODING = "utf-8"
LOG_LEVEL = "INFO"

ITEM_PIPELINES = {
    "crawler.pipelines.RawHtmlPipeline": 100,
}

ADDONS = {
    "scrapy_poet.Addon": 300,
}

SCRAPY_POET_DISCOVER = [
    "crawler.pages",
]
