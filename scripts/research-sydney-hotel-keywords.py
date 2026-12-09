"""Refresh public Google autocomplete evidence; no API keys or paid calls needed.

Run from any directory: python scripts/research-sydney-hotel-keywords.py
Autocomplete is a discovery signal, not search-volume or ranking data.
"""

import csv
import json
import re
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "docs" / "research"
HOTELS = [
    *json.loads((ROOT / "src/content/seo/hotel-data.json").read_text(encoding="utf-8")),
    *json.loads((ROOT / "src/content/seo/hotel-expansion.json").read_text(encoding="utf-8")),
]


def collect(task):
    slug, query = task
    params = urllib.parse.urlencode({"client": "firefox", "hl": "en", "gl": "au", "q": query})
    url = "https://suggestqueries.google.com/complete/search?" + params
    result = {"hotelSlug": slug, "query": query, "url": url, "suggestions": []}
    try:
        request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(request, timeout=25) as response:
            result["suggestions"] = json.load(response)[1]
    except Exception as error:
        result["error"] = str(error)
    return result


def main():
    evidence_file = OUTPUT / "sydney-hotel-google-suggestions.json"
    previous = json.loads(evidence_file.read_text(encoding="utf-8")) if "--missing" in sys.argv and evidence_file.exists() else {}
    saved = {(r["hotelSlug"], r["query"]): r for r in previous.get("results", []) if "error" not in r}
    retrieved_at = datetime.now(timezone.utc).isoformat()
    tasks = []
    for hotel in HOTELS:
        name = hotel["searchName"].lower()
        tasks.extend([(hotel["slug"], name), (hotel["slug"], name + " airport")])
        tasks.extend((hotel["slug"], alias.lower() + " airport") for alias in hotel.get("formerNames", []))
    missing = [task for task in tasks if task not in saved]
    with ThreadPoolExecutor(max_workers=4) as pool:
        for query, result in zip(missing, pool.map(collect, missing)):
            saved[query] = {**result, "retrievedAtUtc": retrieved_at}
    results = [saved[task] for task in tasks]
    if previous:
        for result in results:
            result.setdefault("retrievedAtUtc", previous.get("retrievedAtUtc", retrieved_at))

    OUTPUT.mkdir(parents=True, exist_ok=True)
    evidence = {
        "retrievedAtUtc": retrieved_at,
        "provider": "Google public autocomplete",
        "requestedLanguage": "en", "requestedCountry": "au",
        "methodology": "Actual suggestions returned for each recorded query. Suggestions vary by date, locale and personalisation. Empty responses are retained. No search-volume, competition, popularity ordering or ranking claims are made. The endpoint may not enforce the requested country.",
        "results": results,
    }
    evidence_file.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    count = 0
    with (OUTPUT / "sydney-hotel-keywords.csv").open("w", encoding="utf-8-sig", newline="") as output:
        fields = ["hotel", "page", "keyword", "evidence", "intent", "query", "source_url", "monthly_search_volume"]
        writer = csv.DictWriter(output, fieldnames=fields)
        writer.writeheader()
        for hotel in HOTELS:
            page = "/hotels/" + hotel["slug"]
            observed = {}
            for result in results:
                if result["hotelSlug"] == hotel["slug"]:
                    for suggestion in result["suggestions"]:
                        observed.setdefault(suggestion.lower(), result)
            for keyword, result in observed.items():
                relevant = re.search(r"taxi|airport|shuttle|transfer|transport|pick.?up|address|direction|parking|distance|how to get", keyword)
                writer.writerow({"hotel": hotel["name"], "page": page, "keyword": keyword,
                                 "evidence": "observed_google_autocomplete", "intent": "transport_or_location" if relevant else "hotel_research",
                                 "query": result["query"], "source_url": result["url"]})
                count += 1
            name = hotel["searchName"].lower()
            proposed = [name + " taxi", name + " airport transfer", "sydney airport to " + name,
                        name + " to sydney airport", name + " taxi pickup", name + " address",
                        "how to get to " + name, name + " maxi taxi"]
            proposed.extend(alias.lower() + " airport transfer" for alias in hotel.get("formerNames", []))
            for keyword in proposed:
                if keyword in observed:
                    continue
                writer.writerow({"hotel": hotel["name"], "page": page, "keyword": keyword,
                                 "evidence": "proposed_not_volume_validated", "intent": "transport_or_location",
                                 "source_url": hotel["sourceUrl"]})
                count += 1

    errors = sum("error" in result for result in results)
    print(f"Hotels: {len(HOTELS)}; Google queries: {len(results)}; failed queries: {errors}; keyword rows: {count}")
    if errors:
        print("Review errors in the evidence JSON before treating the collection as complete.")


if __name__ == "__main__":
    main()
