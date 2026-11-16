from pathlib import Path
from html.parser import HTMLParser
import json
import re

root = Path(__file__).resolve().parents[2]
audit = Path(__file__).resolve().parent


class Semantic(HTMLParser):
    def __init__(self):
        super().__init__()
        self.skip = self.header = 0
        self.active = None
        self.title = self.description = self.schema_data = ""
        self.canonical, self.text, self.schema = [], [], []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "header":
            self.header += 1
        if tag in ("script", "style"):
            self.skip += 1
        if tag == "script" and a.get("type") == "application/ld+json":
            self.active, self.schema_data = "schema", ""
        if tag == "title":
            self.active = "title"
        if tag == "meta" and a.get("name") == "description":
            self.description = a.get("content", "")
        if tag == "link" and a.get("rel") == "canonical":
            self.canonical.append(a.get("href"))

    def handle_endtag(self, tag):
        if tag == "header":
            self.header = max(0, self.header - 1)
        if tag == "script" and self.active == "schema":
            self.schema.append(json.loads(self.schema_data))
            self.active = None
        if tag in ("script", "style"):
            self.skip = max(0, self.skip - 1)
        if tag == "title":
            self.active = None

    def handle_data(self, data):
        if self.active == "title":
            self.title += data
        elif self.active == "schema":
            self.schema_data += data
        elif not self.skip and not self.header:
            self.text.append(data)

    def result(self):
        return {"title": self.title, "description": self.description,
                "canonical": self.canonical, "schema": self.schema,
                "text": re.sub(r"\s+", " ", " ".join(self.text)).strip()}


baseline = json.loads((audit / "baseline-page-semantics.json").read_text(encoding="utf-8"))
errors = []
for rel, expected in baseline.items():
    page = Semantic()
    page.feed((root / "out" / rel).read_text(encoding="utf-8"))
    actual = page.result()
    expected["title"] = expected["title"].replace(
        "Northern Silver Taxi Sydney | Taxi Booking Requests",
        "Sydney Taxi Booking | Northern Silver Taxi")
    if rel == "index.html":
        expected["title"] = "Sydney Taxi Booking | Northern Silver Taxi"
    if rel == "index.html":
        expected["description"] = "Request a Sydney taxi online or call 1300 046 956. Airport transfers, local trips, maxi cabs and accessible vehicle requests. Dispatch confirms availability."
    if rel in ("index.html", "website.html"):
        expected["text"] = expected["text"].replace(
            "Northern Silver Taxi Sydney Sydney Taxi Bookings & Transfers",
            "Sydney taxi booking requests Sydney Taxi Bookings & Transfers", 1)
    for key in expected:
        if expected[key] != actual[key]:
            errors.append({"page": rel, "field": key})
result = {"pages": len(baseline), "unexpected_changes": errors}
(audit / "scope-result.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
print(json.dumps(result, indent=2))
raise SystemExit(bool(errors))
