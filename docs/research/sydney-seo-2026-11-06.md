# Northern Silver Taxi Sydney: SEO improvements

Reviewed 6 November 2026. Website: https://northernsilvertaxisydney.com.au.

Local implementation is complete in D:/Flutter/flutter projects/booking_website. These changes have not been deployed.

## Research findings

Research used the existing Semrush tab in the Chrome profile containing your Azad SEO session. It covered Domain Overview, Organic Rankings, a 14-keyword Bulk Analysis, the Manly Keyword Overview and top-ten SERP analysis, Backlink Analytics, and a search for an existing Site Audit project.

The AU desktop domain report dated 5 November displayed 91 ranking entries, estimated organic traffic of 4, Authority Score 0, two backlinks and one referring domain. These are third-party estimates, not measured visits or Search Console data. Some keywords appeared against several URLs; 91 entries does not mean 91 distinct topics.

| Query | Reported position | Existing destination |
| --- | ---: | --- |
| taxi north sydney | 19 | /locations/north-sydney |
| taxi sydney | 36 | / |
| sydney maxi taxi | 42 | /services/maxi-taxi-sydney |
| taxi booking sydney | 64 | /book |
| northern beaches cabs | 69 | /locations/northern-beaches |
| sydney airport taxi | 69 | /services/airport-taxi-sydney |

These are Australian desktop database observations, not Sydney-local mobile rankings. No ranking increase is claimed from the local edits.

The bulk report highlighted Manly taxi (720 estimated Australian searches/month, KD 15), taxi fare estimate Sydney (320, KD 16), maxi taxi Sydney airport (260, KD 26), Northern Beaches cabs (140, KD 12), and taxi North Sydney (140, KD 17). Taxi Sydney had larger demand (6,600, KD 57 in the bulk snapshot). The companion CSV records all 14 queries and their target pages.

Most bulk rows were labelled about one month old. Mona Vale taxi and wheelchair taxi booking required refreshed metrics; Northern Beaches taxis displayed zero with a refresh prompt. These incomplete figures do not prove absence of demand. Difficulty values differed between the older ranking table and bulk snapshot, so they should not be combined as one refreshed dataset.

The Manly report supplied variants including Manly taxis Sydney, taxi Manly, Manly taxi phone number and airport-to-Manly fare questions. Its top ten mixed taxi businesses, a dedicated 13cabs Manly page, directories and local news, with a local pack present. This supports an independently branded local guide with useful pickup information and a clear booking number.

The uploaded Google searches were qualitative evidence: no date range, impression counts or conversion figures were attached. Competitor-branded queries such as 13cabs and Silver Service were not turned into misleading brand pages or phone-number claims.

## Implemented changes

- Added a shared metadata helper and page-specific canonical, Open Graph and social-card metadata throughout the public pages. The root layout does not force the homepage canonical onto every route.
- Reworked the homepage title, description and H1 around Sydney taxi booking and airport transfers. Added server-rendered local links and practical phone, nearby-taxi, maxi and fare questions.
- Added distinct Manly and Mona Vale guides with pickup advice, FAQs, postcodes, existing measured trip data and internal links. Both appear in the sitemap, homepage, region and Northern Beaches guide. Distances reuse existing repository measurements rather than invented figures.
- Added airport, maxi-capacity and local-booking FAQs to existing service pages. Related query variants share a useful destination rather than generating a thin page for each wording.
- Added a clear phone number and crawlable booking link to suburb introductions. Improved the contact page metadata and contact heading for phone-booking intent.
- Added breadcrumbs and service structured data to every service landing page. Services reference one business identity through stable IDs. JSON-LD is safely escaped. No reviews, ratings, addresses, hours or business identifiers were invented; FAQ markup is not a promise of Google rich results.
- Corrected fare-estimate timing in service/location copy and default homepage marketing text. The range appears on confirmation after submission. Existing checkout/payment behavior was preserved.
- Removed the sitemap's blanket build-time last-modified date: a rebuild does not prove every page changed.
- Added Firebase 301 redirects from /website and /website.html to the homepage, plus noindex on the fallback legacy page. Existing admin and booking-confirmation exclusions remain.
- Added npm run verify:seo to audit exported HTML and sitemap output after a build.

## Verification

The production build succeeded. The targeted suite passed 33 tests covering SEO content, hotels, company content and booking submission behavior.

The export audit checked 174 public sitemap pages. All had one H1, a self-canonical URL, a unique title, social metadata, valid JSON-LD and a crawlable path from the homepage. It also checked internal links, visible FAQ/schema consistency and utility-page noindex rules. Result: zero errors and zero warnings. See seo-export-check.json.

The homepage, Manly and Mona Vale pages were opened in Chrome from the production export. The homepage-to-Manly link worked; headings, trip tables, booking links and source links were inspected. Homepage and Manly screenshots are included. No booking, enquiry, payment or marketing message was submitted. Mobile viewport and Core Web Vitals testing were not performed; screenshots verify desktop browser rendering.

Live HTTP checks returned 200 for the main HTTPS homepage, robots.txt, sitemap and airport service page. The www hostname returned HTTP 404. Source-configured redirects cannot be verified live until hosting deployment.

Semrush Keyword Magic returned an error. No existing Site Audit project matched this domain in the shared subscription. No full Semrush crawl or Sydney Position Tracking project was created. Unrelated shared-account projects were not changed. An unrelated topic/sidebar context appeared in the proxy; only reports visibly labelled with the requested domain or keyword were used. The Semrush tab was left on your domain's AU overview.

## Next priorities

1. Fix www hosting. Connect www.northernsilvertaxisydney.com.au to the correct hosting/domain configuration and permanently redirect to the HTTPS non-www domain. Verify domain mapping and DNS. A source canonical cannot repair a 404 hostname.
2. After publishing, submit the sitemap in Google Search Console. Inspect the homepage, Manly, Mona Vale, North Sydney, airport and maxi URLs, including Google-selected canonicals and indexing status. Search Console access was not available in this task.
3. Check your existing Google Business Profile against the real business name, booking number and service area. Maintain accurate services, hours and landing links. A suburb guide must not imply a staffed local branch that does not exist.
4. Build legitimate local references through actual accommodation partners, relevant directories and business associations where eligible. Keep business name, phone and URLs consistent; request genuine customer reviews through the normal business process. Do not buy bulk links or fabricate reviews. Semrush's one referring domain makes this a substantial remaining opportunity.
5. Supply verified business details. The repository still has an empty ABN and a masked BSP licence number. Neither was replaced with a guess.
6. Measure priority clusters in Sydney on mobile and desktop: North Sydney, Manly/Northern Beaches, airport/maxi, phone booking and fare questions. Review impressions, clicks and actual call/booking outcomes. Track landing URLs to assess intent overlap between pages.

Existing admin-editable marketing content can override defaults after hydration. The code defaults are corrected; previously saved copy needs review through the normal content workflow before changing it remotely.

## Release scope

No commit, push, Firebase deployment, DNS change, Search Console submission or business-listing edit was made. The working tree already contained substantial unrelated booking/admin/backend changes before this task. Publishing the whole working tree would include more than these SEO edits, so confirm the intended release scope first. The SEO changes need publication and recrawling before they can affect search results.

## Sources and evidence

- User-opened Semrush proxy: [domain overview](https://semrush2.xemrush.site/analytics/overview/?searchType=domain&db=au&q=northernsilvertaxisydney.com.au), [organic rankings](https://semrush2.xemrush.site/analytics/organic/positions/?db=au&q=northernsilvertaxisydney.com.au&searchType=domain), [Manly keyword overview](https://semrush2.xemrush.site/analytics/keywordoverview/?q=manly+taxi&db=au), [backlinks](https://semrush2.xemrush.site/analytics/backlinks/overview/?q=northernsilvertaxisydney.com.au&searchType=domain). Access and data may change in the shared subscription.
- [Transport for NSW secure taxi ranks](https://transportnsw.info/travel-info/safety-security/safe-travel-in-taxis-hire-vehicles/secure-taxi-ranks) and [Northern Beaches Council transport](https://www.northernbeaches.nsw.gov.au/services/roads-and-paths/transport) support local pickup context.
- Google Search Central: [canonical URLs](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls), [permanent redirects](https://developers.google.com/search/docs/crawling-indexing/301-redirects), [sitemap modification dates](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap), [local-business structured data](https://developers.google.com/search/docs/appearance/structured-data/local-business).
- Companion files: sydney-keyword-opportunities.csv, seo-export-check.json, sydney-home-preview.png and manly-taxi-preview.png.
