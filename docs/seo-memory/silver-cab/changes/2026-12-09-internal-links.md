# 2026-12-09 · Internal links between destination and hotel guides

| Decision context | Details |
| --- | --- |
| Site and scope | Silver Cab Sydney at `silvercabsydney.com.au`. The “Other trips to plan” list on `/destinations/*` and “related hotels” on `/hotels/*`. No title, meta description, H1, intro, body section or FAQ changed. |
| Freeze | The local wording freeze runs to **19 December 2026** ([local log](../../../../../../asad/websites/Silver%20Cab/silver_cad_website/docs/seo-change-log.md)). This change adds link cards to an existing list and does not alter wording. It is held for release on or after 19 December so it cannot affect the frozen review. |
| Evidence | Crawl of all 439 live sitemap URLs on 9 December 2026: every page returned 200 with one H1, a self-referencing canonical, a unique title and a unique description. 95 destination guides and 50 hotel guides were linked from only one other page. Related hotels always showed the first four hotels in an area. Semrush (AU, desktop, 8 December): 239 keywords, traffic led by brand queries **silver taxi booking** (4th) and **silver cab booking** (3rd). |
| Change | `src/features/destinations/content.ts`: “Other trips to plan” lists up to 7 guides, starting with the same locality or suburb area, then the neighbours in the same collection. `src/features/hotels/content.ts`: related hotels are the next four after the current hotel, wrapping round. |
| Result in the export | Every destination guide linked from at least 5 pages; every hotel from at least 3. Titles, descriptions, H1s and canonicals identical to live for all 439 pages. |
| Publication | **Implemented locally, not published.** Release on or after 19 December 2026, then log it in the local change log and set a four-week review for indexed guide counts. |

## Brand query caution

Semrush shows impressions for **silver service** queries (for example `silver service cabs sydney nsw`). Silver Service is another company's brand. Do not target those queries in wording. See the Northern Google Ads notes on identity and misrepresentation risk.

## Publication

The owner instructed “deploy all” on 9 December 2026, after being told the change was held for the freeze. Published on 9 December 2026 (Hosting release 10:46 local). Live check: `/destinations/artarmon-mosque` went from 0 to 4 related guide links and `/destinations/bills` from 3 to 7; titles unchanged. This lands inside the wording freeze window, so treat it as a confounder when the 19 December and 2 January reviews compare guide traffic. Post-deploy clean-up failed (ENOENT) and was not rerun. Review indexed guide counts from **6 January 2027**.
