from __future__ import annotations

import hashlib
import re
import uuid
from dataclasses import dataclass
from typing import Any, List, Optional, Tuple

from bs4 import BeautifulSoup


@dataclass
class ParsedDoc:
    url: str
    title: str
    publication: str
    language: str
    date: Optional[str]
    text: str
    paragraphs: List[str]


def _norm_ws(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip())


SITE_NAME = "Watchtower ONLINE LIBRARY"
# "<page> — Watchtower ONLINE LIBRARY" (em dash, en dash or hyphen).
_SITE_SUFFIX = re.compile(r"\s*[\u2014\u2013-]\s*Watchtower ONLINE LIBRARY\s*$", re.I)


def _text(el: Any) -> str:
    return _norm_ws(el.get_text(" ", strip=True)) if el is not None else ""


def _strip_site_name(title: str) -> str:
    title = _SITE_SUFFIX.sub("", _norm_ws(title))
    return "" if title.lower() == SITE_NAME.lower() else title


def page_labels(soup: BeautifulSoup) -> Tuple[str, str]:
    """Return (title, publication) for a wol.jw.org or jw.org page.

    wol.jw.org's <title> is the generic site name on most pages, so look first
    at the page's own navigation and content:

    - documents (/wol/d/, /wol/b/): the nav bar's selected item is the article
      title (a Bible chapter's is in .pubNavTitle), and its
      .resultDocumentPubTitle is the publication ("Awake!—1980");
    - pages with their own heading (/wol/sim/, /wol/fn/, jw.org): the article's h1;
    - citation pages (/wol/bc/, /wol/pc/, /wol/dx/): a list of link cards whose
      first card's lines are the cited title and its publication;
    - otherwise <title> with the site name removed.

    The publication is "" when the page does not name one.
    """
    title = ""
    publication = ""

    nav = soup.select_one(".resultNavTitle")
    if nav is not None:
        title = _text(nav.select_one("li.resultsNavigationSelected"))
        publication = _text(nav.select_one("li.resultDocumentPubTitle"))
    if not title:
        title = _text(soup.select_one(".pubNavTitle li.navChapter"))

    article = soup.find("article") or soup.find("main") or soup.body
    if not title and article is not None:
        title = _text(article.find("h1"))

    card = article.select_one(".cardTitleBlock") if article is not None else None
    if card is not None:
        line1 = _text(card.select_one(".cardLine1"))
        line2 = _text(card.select_one(".cardLine2"))
        if not title:
            title = line1
        if not publication and title == line1:
            publication = line2

    if not title:
        og = soup.find("meta", attrs={"property": "og:title"})
        if og is not None and og.get("content"):
            title = _strip_site_name(str(og["content"]))
    if not title and soup.title is not None:
        title = _strip_site_name(soup.title.get_text(" ", strip=True))

    return title, publication


def parse_wol_html(html: str, url: str, language: str = "en") -> ParsedDoc:
    soup = BeautifulSoup(html, "lxml")

    title, publication = page_labels(soup)

    # Main text - WOL pages generally have article content in identifiable containers.
    # We'll fall back to body text.
    main = soup.find("article") or soup.find("main") or soup.body
    text = _norm_ws(main.get_text(" ", strip=True) if main else "")

    # Paragraph-ish chunking: prefer <p>
    paragraphs: List[str] = []
    if main:
        for p in main.find_all("p"):
            t = _norm_ws(p.get_text(" ", strip=True))
            if t and len(t) >= 30:
                paragraphs.append(t)

    if not paragraphs and text:
        # Fallback split
        paragraphs = [t for t in re.split(r"(?<=[.!?])\s+", text) if len(t) >= 30]

    # Date is hard to standardize; keep optional.
    date = None

    return ParsedDoc(
        url=url,
        title=title,
        publication=publication,
        language=language,
        date=date,
        text=text,
        paragraphs=paragraphs,
    )


def stable_id(*parts: str) -> str:
    h = hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()
    return str(uuid.UUID(hex=h[:32]))
