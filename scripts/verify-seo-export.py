"""Audit the HTML search engines receive from the Next.js static export.

Run after npm run build: python scripts/verify-seo-export.py [--report path.json]
"""
import argparse
import json
import re
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
EXPORT = ROOT / "out"


class Page(HTMLParser):
    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.title = ""
        self.headings = []
        self.meta = {}
        self.canonicals = []
        self.links = []
        self.schemas = []
        self.visible = []
        self.active = None
        self.schema_text = ""
        self.skip = 0
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "meta":
            self.meta[a.get("name", a.get("property", ""))] = a.get("content", "")
        if tag == "link" and a.get("rel") == "canonical":
            self.canonicals.append(a.get("href"))
        if tag == "a" and a.get("href"):
            self.links.append(a["href"])
        if tag == "title":
            self.active = "title"
        if tag == "h1":
            self.headings.append("")
            self.active = "h1"
        if tag in ("script", "style"):
            self.skip += 1
        if tag == "script" and a.get("type") == "application/ld+json":
            self.active = "schema"
            self.schema_text = ""

    def handle_data(self, value):
        if self.active == "title":
            self.title += value
        elif self.active == "h1":
            self.headings[-1] += value
        elif self.active == "schema":
            self.schema_text += value
        if not self.skip:
            self.visible.append(value)

    def handle_endtag(self, tag):
        if tag == "script" and self.active == "schema":
            self.schemas.append(json.loads(self.schema_text))
            self.active = None
        if tag in ("script", "style"):
            self.skip = max(0, self.skip - 1)
        if tag in ("title", "h1"):
            self.active = None


def exported(path):
    path = unquote(path).strip("/")
    candidates = [EXPORT / (path + ".html"), EXPORT / path / "index.html"] if path else [EXPORT / "index.html"]
    return next((candidate for candidate in candidates if candidate.is_file()), None)


def normalized(text):
    return re.sub(r"\s+", " ", text).strip()


def normalized_url(value):
    url = urlsplit(value or "")
    # Next.js removes the root slash in metadata; both serialize the same URL.
    return (url.scheme, url.netloc, url.path or "/", url.query, url.fragment)


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--report", type=Path)
    options = args.parse_args()
    sitemap = ElementTree.parse(EXPORT / "sitemap.xml")
    urls = [element.text for element in sitemap.findall("{*}url/{*}loc")]
    origin = f"{urlsplit(urls[0]).scheme}://{urlsplit(urls[0]).netloc}"
    errors, warnings, rows, graph = [], [], [], {}
    if len(urls) != len(set(urls)):
        errors.append("Duplicate sitemap URLs")
    for url in urls:
        path = urlsplit(url).path.rstrip("/") or "/"
        file = exported(path)
        if not file:
            errors.append(f"{path}: sitemap target has no exported HTML")
            continue
        try:
            page = Page(file.read_text(encoding="utf-8"))
        except (ValueError, json.JSONDecodeError) as error:
            errors.append(f"{path}: invalid JSON-LD: {error}")
            continue
        if len(page.canonicals) != 1 or normalized_url(page.canonicals[0]) != normalized_url(url):
            errors.append(f"{path}: expected one self-canonical {url}, got {page.canonicals}")
        if not page.title or not page.meta.get("description"):
            errors.append(f"{path}: missing title or description")
        if "noindex" in page.meta.get("robots", ""):
            errors.append(f"{path}: noindex page included in sitemap")
        if len(page.headings) != 1:
            errors.append(f"{path}: expected one H1, got {len(page.headings)}")
        for name in ("og:title", "og:description", "og:image", "twitter:card"):
            if not page.meta.get(name):
                errors.append(f"{path}: missing {name}")
        if normalized_url(page.meta.get("og:url")) != normalized_url(url):
            errors.append(f"{path}: social URL does not match canonical")
        image = urlsplit(page.meta.get("og:image", ""))
        if image.netloc == urlsplit(origin).netloc and not (EXPORT / image.path.lstrip("/")).is_file():
            errors.append(f"{path}: share image missing from export")
        graph[path] = set()
        for href in page.links:
            target = urlsplit(href)
            if href.startswith("/") and not href.startswith("//"):
                linked = target.path.rstrip("/") or "/"
                if not exported(linked) and not (EXPORT / unquote(target.path).lstrip("/")).is_file():
                    errors.append(f"{path}: broken internal link {href}")
                graph[path].add(linked)
        nodes = [node for data in page.schemas for node in data.get("@graph", [data])]
        ids = {node.get("@id") for node in nodes if "@id" in node}
        visible = normalized(" ".join(page.visible))
        for node in nodes:
            if node.get("@type") == "TaxiService" and node.get("provider", {}).get("@id") not in ids:
                errors.append(f"{path}: service provider identity is unresolved")
            if node.get("@type") == "FAQPage":
                for question in node.get("mainEntity", []):
                    if normalized(question["name"]) not in visible or normalized(question["acceptedAnswer"]["text"]) not in visible:
                        errors.append(f"{path}: FAQ schema does not match visible copy")
        if len(page.title) > 65:
            warnings.append(f"{path}: long title ({len(page.title)} characters)")
        if len(page.meta.get("description", "")) > 170:
            warnings.append(f"{path}: long description")
        rows.append({"path": path, "title": page.title, "description": page.meta.get("description"), "canonical": page.canonicals, "h1": page.headings, "schema_types": [node.get("@type") for node in nodes]})
    for title, count in Counter(row["title"] for row in rows).items():
        if count > 1:
            errors.append(f"Duplicate title across {count} sitemap pages: {title}")
    reached, pending = set(), ["/"]
    while pending:
        path = pending.pop()
        if path in reached:
            continue
        reached.add(path)
        pending.extend(graph.get(path, set()) - reached)
    for path in graph.keys() - reached:
        errors.append(f"{path}: no crawlable link path from homepage")
    for utility in ("/website", "/booking-thanks", "/admin"):
        file = exported(utility)
        if file and "noindex" not in Page(file.read_text(encoding="utf-8")).meta.get("robots", ""):
            errors.append(f"{utility}: utility page missing noindex")
    result = {"sitemap_pages": len(urls), "audited_pages": len(rows), "reachable_pages": len(graph.keys() & reached), "errors": sorted(set(errors)), "warnings": sorted(set(warnings)), "pages": rows}
    if options.report:
        options.report.parent.mkdir(parents=True, exist_ok=True)
        options.report.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({key: value for key, value in result.items() if key != "pages"}, indent=2))
    raise SystemExit(bool(errors))


if __name__ == "__main__":
    main()
