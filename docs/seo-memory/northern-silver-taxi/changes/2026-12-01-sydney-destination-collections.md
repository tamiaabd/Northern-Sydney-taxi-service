# 1 December 2026 · Sydney destination collections

| Decision context | Evidence and decision |
| --- | --- |
| Site and scope | Northern Silver Taxi at `northernsilvertaxisydney.com.au`. Added six category URLs and expanded the existing Events and Day Trips category routes. The eight categories cover all 150 supplied listings, with 130 new pickup guides, five existing venue guides reused, one venue listed in two categories, and 14 status notes. |
| Live baseline | On 1 December the production sitemap had 438 URLs and all returned HTTP 200. The restaurant category and Bennelong route returned 404. No Search Console or organic booking baseline is available for these new URLs. |
| Implementation | The Events and Day Trips pages gained curated listings and category photos. Their existing titles, headings and search descriptions were kept. New detail pages give an entrance or dispatch meeting point and link to the source where visitors can check directions or status. Longer rides use a dispatch availability check. The sitemap and internal links give each active guide one site-local canonical. |
| Images | The new category and guide pages use local WebP photos. Captions identify the actual landmark or setting and carry source and licence credit. Shared images can show the wider area. |
| Publication and next review | Published on 1 December 2026 using Firebase Hosting version `7255cd43de5ea292`. Check discovery, index coverage and Google-selected canonicals on **8 December 2026**. Review AU Web Search impressions and clicks once four complete weeks are available, from **29 December 2026** onwards. Record attributable taxi calls and bookings where available. |

## Search intent

Semrush Keyword Overview on 1 December 2026, Australia desktop, reported 590 estimated monthly searches and 24% difficulty for **blue mountains day trip from sydney**. Its related **day trips to blue mountains from sydney** query showed 320 and 36%. The hub answers the planning query with a choice of street-accessible stops and return availability. [Blue Mountains report](https://www.semrush.com/analytics/keywordoverview/?db=au&q=blue%20mountains%20day%20trip%20from%20sydney)

The **taxi katoomba** query showed 90 and 18% and had navigational intent. The Katoomba guide uses a Sydney-origin trip title and gives dispatch availability and return information. **Sydney restaurant taxi** showed no metrics in the report. The dining pages use venue-specific pickup terminology based on the task and the destinations' published directions. [Katoomba report](https://www.semrush.com/analytics/keywordoverview/?db=au&q=taxi%20katoomba) · [Restaurant query](https://www.semrush.com/analytics/keywordoverview/?db=au&q=sydney%20restaurant%20taxi)

## Naming and access

- The restaurants collection documents the Quay, Tetsuya’s, Automata and Mejico closures and the lack of a confirmed Sydney Supernormal. It directs people to current alternatives where appropriate. Golden Century uses the Crown Sydney location and Saint Peter uses the Grand National address.
- Imam Ali bin Abi Taleb is an alternate name for Lakemba Mosque. Government House, Royal National Park, Parramatta Park, Bradleys Head and Nielsen Park reuse their original guide URLs. Ku-ring-gai Chase appears in parks and day trips with one guide.
- The retirement collection uses the current Estia Health Little Bay name, identifies BaptistCare Watermark as Wagga Wagga, and gives location checks for ambiguous village names. The government collection distinguishes the Haymarket Service NSW location from Services Australia. Unconfirmed locations appear as directory notes.
- Source links, meeting points and photo selections are in the [Destination collection data](../../../../src/content/seo/destination-collections.json). Roll back by restoring the previous Hosting release if retained, or by reverting the collection addition and rebuilding with the earlier guide cohort in place.

## Category register

| URL | Collection | Intent to check in Search Console |
| --- | --- | --- |
| `/destinations/category/restaurants` | Sydney restaurants | Venue-name searches, entrances, dinner pickups and branch selection |
| `/destinations/category/parks-gardens` | National parks and gardens | Park access roads, visitor areas and trailhead pickups |
| `/destinations/category/government-courts` | Government buildings and courts | Court buildings, registries and appointment entrances |
| `/destinations/category/retirement-villages` | Retirement villages and aged care | Confirmed visitor reception and passenger mobility needs |
| `/destinations/category/places-of-worship` | Places of worship | Congregation names, entrances and gathering pickups |
| `/destinations/category/industrial-areas` | Industrial areas and warehouses | Precinct, tenant and visitor gate for passenger pickups |
| `/destinations/category/events` | Event locations | Venue or ticket gate and pickup after events |
| `/destinations/category/day-trips` | Day trips from Sydney | Sydney-origin trips and confirmed regional return rides |

## Export and production checks

The export added 136 indexable routes. The audit reached all 574 sitemap pages from the homepage and found no errors. Titles, H1s, descriptions and canonicals matched all 438 live baseline pages. Sampled homepage, booking, confirmation and admin routes referenced the same JavaScript as the previous live release. The app test suite passed 655 tests.

All new pages, eight category pages, sample app routes and their collection photo assets matched the final export on the production domain. The sitemap contains 574 URLs and retains all 438 baseline URLs. The Hosting-only deployment omitted version cleanup for this release so the previous version remains available during verification.

[Live destination directory](https://northernsilvertaxisydney.com.au/destinations) · [Live sitemap](https://northernsilvertaxisydney.com.au/sitemap.xml)
