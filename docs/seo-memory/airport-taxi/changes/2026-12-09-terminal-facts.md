# 2026-12-09 · Terminal drop-off and transfer facts on `/sydney-airport-taxi`

| Decision context | Details |
| --- | --- |
| Site and scope | Airport Taxi Sydney at `airporttaxisydney.com`, `/sydney-airport-taxi`. Two sections added: “Drop-off rules at the terminals” and “Moving between T1, T2 and T3”. Title, H1, description and existing sections unchanged. |
| Evidence | Crawl of all 132 live sitemap URLs on 9 December 2026: all 200, unique titles and descriptions, one H1, correct canonicals, every page linked from at least 2 others. Semrush (AU, desktop, 8 December): 10 keywords, none in the top 40, so authority rather than on-page structure is the main limit. The guide did not mention the drop-off time limit, the terminal transfer bus, the train or the T2–T3 walk. |
| Sources | Sydney Airport pages read on 9 December 2026: [drop-off](https://www.sydneyairport.com.au/dropoff) and [terminal transfers](https://www.sydneyairport.com.au/info-sheet/get-to-your-next-flight). Airlines by terminal and rank locations were not stated there and are not claimed. |
| Publication | **Published 9 December 2026** with `npm run deploy:site -- --project airport-taxi-844c4 --only hosting`; both sections verified on production. Build and 268 tests passed. Review alongside the core-page baseline in the [backlog](../backlog.md). |
| Not changed | Four location hub descriptions exceed 200 characters (`/locations/eastern-suburbs`, `hills-district`, `greater-sydney`, `parramatta-western-sydney`). Google shortens them in results. Revisit only with Search Console evidence. |
