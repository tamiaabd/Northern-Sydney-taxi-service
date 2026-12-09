# 2026-12-09 · Internal links between guides and structured data

| Decision context | Details to record |
| --- | --- |
| Site and scope | Northern Silver Taxi at `northernsilvertaxisydney.com.au`. Shared templates for `/destinations/*` and `/hotels/*`, the shared landing layout, and `/faqs`, `/fares`, `/fleet`, `/how-it-works`, `/services` and `/about-us`. No title or H1 changed. One search description changed, on `/about-us`. |
| Previous decision | The [destination recovery](2026-11-29-destination-page-recovery.md), the [guide expansion](2026-12-01-location-hotel-destination-guides.md) and the [destination collections](2026-12-01-sydney-destination-collections.md) are all still awaiting index and performance review. This change keeps their titles, headings and descriptions so those reviews stay comparable. |
| New evidence | A crawl of all 574 sitemap URLs on the production domain on 9 December 2026. Every URL returned HTTP 200 with one H1, a self-referencing canonical, a unique title and a unique description. No internal link pointed to a missing page. The weakness was link depth: 175 destination guides and 45 hotel guides were linked from only one other page, their category or directory page. Related hotels always showed the first four hotels of an area, so later hotels received no links. `/faqs` published 19 questions without FAQPage data, and five landing pages showed breadcrumbs without BreadcrumbList data. |
| Baseline | No Search Console baseline was taken in this session. Semrush estimates were collected after the browser reconnected (see below). Live values before the change are in the crawl summary below. |
| Decision and expected result | Change. Add links between related guides so Google can discover and weigh the new guides through more than one path. Expected result: faster discovery and indexing of the 1 December cohorts. Measure indexed URL counts for `/destinations/*` and `/hotels/*` against the 8 December review. Revisit if the Sydney CBD suburb guide's longer list of pickup guides reads poorly or if indexing does not move after four weeks. |
| Implementation | See “What changed” below. Restore by reverting the listed files and rebuilding. |
| Publication and review | **Implemented locally, not published.** Tests (663 passed), typecheck, the production build and `npm run verify:seo` (574 pages, no errors or warnings) all passed on 9 December. Publication is waiting on the owner because the working tree also holds unreleased admin and booking changes. Set the review date when it is published. |

## Crawl summary, live site, 9 December 2026

| Check | Result |
| --- | --- |
| Sitemap URLs returning 200 | 574 of 574 |
| Canonical mismatches, duplicate titles, duplicate descriptions | 0, 0, 0 |
| Pages with exactly one H1 | 574 |
| Titles over 60 characters | 13, longest 65 |
| Descriptions over 160 characters | 15, longest 170. Under 110: 13 |
| Images without alt text | 0 |
| Internal links to missing pages | 0 |
| `www` hostname | Redirects with 301 to the apex domain. The 29 November note recorded a 404, so this is now fixed. |
| `http` and trailing-slash variants | Redirect with 301 to the canonical URL |
| Median words in main content | Locations 1,128. Hotels 1,387. Destinations 209. Legacy category pages 64 to 124. |

## What changed

| Area | Before | After |
| --- | --- | --- |
| Destination guides, links from other pages | 175 guides had 1 link, 60 had 2 | Every guide has at least 5 |
| Destination guides, related links shown | Only collection guides listed up to 3 guides in the same locality | Every guide lists up to 6 guides in the same locality or suburb area under “Nearby pickup guides”, and up to 4 neighbouring guides under “More *category* guides” |
| Older destination guides, suburb link | Only guides with a hand-entered related area linked to a suburb guide | A guide links to the suburb guide whose slug matches its locality. The suburb guide lists it in return. Sydney CBD now lists 34 pickup guides, up from 19. |
| Hotel guides, related hotels | The first four hotels in the area on every page | The next four hotels after the current one, wrapping round |
| Hotel guides, destination links | None | Up to 6 pickup guides for the hotel's suburb or area, rotated per hotel |
| Hotel guides, links from other pages | 45 hotels had 1 link | 2 hotels have 1 link. They are the only hotel in their area (Rouse Hill and Brighton-Le-Sands). |
| `/faqs` | No FAQPage data | FAQPage data for all 19 questions, generated from the visible answers |
| `/faqs`, `/fares`, `/fleet`, `/how-it-works`, `/services` | Visible breadcrumbs only | BreadcrumbList data through a new `path` setting on the landing layout |
| `/about-us` description | About Northern Silver Taxi Sydney taxi bookings and service area. | Northern Silver Taxi Sydney is a licensed NSW taxi booking and dispatch service. Book online or by phone for Sydney pickups, airport transfers and group travel. |

Files: `src/content/seo/destinations.ts`, `src/content/seo/hotels.ts`, `src/components/marketing/destination-guide-template.tsx`, `src/components/marketing/hotel-page-template.tsx`, `src/components/marketing/landing-layout.tsx`, and the six page files named above.

## Semrush evidence, 9 December 2026

Source: the owner's paid Semrush session opened from the Azad SEO Tools dashboard (`semrush2.xemrush.site`), Australia database, desktop. Estimates, not Search Console measurements.

- **Domain Overview:** 38 estimated organic visits a month (+441%) and 207 organic keywords (+37%).
- **Traffic share:** `/destinations/sydney-airport-t3` ranks 5th for **sydney airport terminal 3 domestic** and earns about 74% of the estimated organic traffic. Other ranking terms: **book taxi** (home, 23rd), **chinatown taxi** (5th), **qudos bank arena parking** (14th), **taxi booking** (`/book`, 29th).
- **Keyword volumes (bulk analysis, monthly, KD%):**

| Keyword | Volume | KD | Our position |
| --- | --- | --- | --- |
| sydney domestic airport | 14,800 | 52 | not ranked |
| taxi sydney | 6,600 | 27 | not ranked |
| book taxi | 2,900 | 58 | 23 (home) |
| taxi fare calculator | 2,400 | 29 | not ranked |
| sydney airport terminal 1 | 1,900 | 61 | not ranked |
| taxi service calculator | 1,900 | 9 | 87 (`/fares`) |
| taxi booking | 1,900 | 74 | 29 (`/book`) |
| sydney airport terminal 2 / terminal 3 | 1,600 each | 39 / 23 | T3 page 5th for the “domestic” variant |
| sydney taxi / maxi taxi sydney | 1,600 each | 59 / 63 | maxi page 42nd |
| estimate my taxi fare | 1,000 | 38 | 82 (`/fares`) |
| taxi fare calculator sydney / taxi fare estimator | 720 each | 21 / 17 | not ranked |
| taxi parramatta | 320 | 12 | 89–93, with `/locations/dundas` and `/locations/northmead` rather than `/locations/parramatta` |
| taxi burwood | 110 | 11 | 17, with `/destinations/westfield-burwood` |

## Airport terminal guides

The T1, T2 and T3 guides had about 70 words of their own text. Each now has a terminal section built from Sydney Airport's published pages, read on 9 December 2026: the terminal address, the Departures-level drop-off and its one-minute limit, the accessible kerbside spaces at T2/T3, the airport rule that taxis pick up only from a rank, the 5-minute T2–T3 walk through P1, and the free transfer bus and Airport Link train to the other precinct. Airlines by terminal and rank locations were **not** confirmed on the airport's pages, so they are not stated. Sources are linked on the page. Titles, H1s and descriptions are unchanged. The T3 guide is the site's main traffic source, so check its position for **sydney airport terminal 3 domestic** first after publication. Content lives in `src/content/seo/airport-terminals.ts`.

## Owner decision needed: fare calculator

About 7,000 monthly searches look for a taxi fare calculator or estimator, mostly with low difficulty. Northern Silver Taxi's booking flow says dispatch sends the fare after review, and the shared backend limits the fare preview to Velora. A public calculator would change that business rule, so it was not built. Ask the owner before reconsidering.

## Left alone, with reasons

- **Sitemap `lastmod`.** The sitemap source records a decision to omit it until pages have verified revision dates. Not reopened.
- **Titles and descriptions slightly over length.** They belong to cohorts under review. Google may shorten them in results, which is not an error.
- **Thin destination guides.** Median 209 words. Adding copy needs verified facts for each venue and keyword evidence. Left for a session with Semrush and Search Console.
- **Business address in LocalBusiness data.** It has region and postcode only, matching the published business details. A street address needs the owner.
- **FAQ rich results.** Google shows FAQ results for few sites. The data is accurate and harmless but should not be expected to change how results look.

## Dated follow-ups

| Date | Observation and evidence | Decision, lesson and next check |
| --- | --- | --- |
| 2026-12-09 | Built and verified locally, including the terminal sections. Not published: the owner asked not to deploy in this session. Semrush evidence recorded above. Search Console not yet checked. | Publish after the owner confirms the unreleased admin and booking work in the tree may go live. Then verify sample URLs on production and set a four-week review. |
| 2026-12-09 | **Published** on 9 December 2026 (Hosting only, owner instruction “deploy all”). Live check: the T3 terminal section, “More Airports & Cruise Terminals guides” and the new `/about-us` description are served on production. The release also carried other uncommitted admin and booking work in the tree, at the owner's direction. The post-deploy version clean-up failed with the known ENOENT error and was not rerun, so the previous Hosting version remains available for rollback. | Review indexed `/destinations/*` and `/hotels/*` counts and the T3 query position after four complete weeks, from **6 January 2027**. |
