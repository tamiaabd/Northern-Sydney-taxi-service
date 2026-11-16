# Sydney hotel taxi pages

Implemented 5 November 2026 in the Northern Silver Taxi website. The catalogue covers 50 major hotels across eight groups: CBD/harbour (16), Darling Harbour/Pyrmont (9), airport (8), Parramatta/Rosehill (5), Olympic Park (2), North Sydney (3), beaches/east (3), and Central/inner city (4). This is a researched selection, not an exhaustive register of every Sydney accommodation provider.

The `/hotels` directory and all 50 `/hotels/[slug]` routes use the existing marketing layout, imagery, call buttons and booking form. Each destination has an address, source link, Google Maps link, distinct context, pickup guidance, local landmarks and a specific arrival question. Shared airport guidance and booking FAQs cover terminal selection, fare estimates and vehicle requests. No hotel-specific distance, travel time, fixed fare or availability guarantee has been invented.

The pages are discoverable through the header, footer, areas overview and generated sitemap. Each hotel has a unique title, description, canonical URL, Open Graph metadata, breadcrumb, TaxiService area and visible FAQ structured data. Hotel names identify destinations; the taxi service does not claim to represent the hotels.

## Research and keyword files

- [Hotel catalogue and individual source URLs](../src/content/seo/hotel-data.json)
- [Keyword spreadsheet: 1,131 rows](research/sydney-hotel-keywords.csv)
- [Raw Google autocomplete evidence: 103 queries](research/sydney-hotel-google-suggestions.json)

The keyword CSV contains 777 distinct observed suggestions per hotel and 354 additional proposed phrases. A phrase repeated for different hotels has a separate row for each hotel. Observed suggestions came directly from Google's public autocomplete endpoint, requesting English and Australia (`hl=en`, `gl=au`). The JSON records the retrieval timestamp, exact query URL, returned suggestions and empty responses. All 103 queries completed without request errors. Autocomplete can return loosely related phrases, competitor names or suggestions that do not refer to the intended property; review the phrase before using it in advertising.

`observed_google_autocomplete` means Google returned the phrase for the recorded query. `proposed_not_volume_validated` means it was written as a potential destination keyword, not observed or measured. `transport_or_location` and `hotel_research` are coarse intent categories. Monthly search volume is deliberately blank for every row. These results do not establish popularity, traffic, competition, ranking or conversion performance. Some hotels returned no suggestions for a seed; empty results remain in the evidence rather than being replaced with invented observations.

Examples of observed suggestions include “four seasons sydney airport transfer”, “four seasons sydney airport pick up”, “hilton sydney airport shuttle”, and “hilton sydney to domestic airport”. These are discovery signals, not proof that the taxi service supplies a hotel's shuttle. The public pages explain that hotel shuttles and hotel package transfers must be checked with the hotel.

Use taxi and transfer phrases for these destination pages. General room-booking phrases can inform research but should not turn taxi pages into hotel accommodation offers. Before assigning advertising budgets, obtain current volume and campaign results from an authorised Google Ads/Keyword Planner account. No paid keyword account was used for this collection.

## Names and arrival details checked

- [InterContinental Sydney](https://www.sydney.intercontinental.com/hotel/location/) lists vehicle access at 16 Phillip Street.
- [The Fullerton Hotel Sydney](https://www.fullertonhotels.com/fullerton-hotel-sydney/about/contact-us) gives its driveway as 159 Pitt Street, separate from 1 Martin Place.
- [Hilton Sydney](https://www.hilton.com/en/hotels/sydhitw-hilton-sydney/hotel-location/) directs vehicles via Pitt Street despite its George Street address.
- [Meriton Suites Church Street](https://www.meritonsuites.com.au/our-hotels/nsw/western-sydney/church-street/) identifies entry via Dirrabarri Lane; the George Street property is separate.
- [Elysium Manly](https://www.elysiumhotels.com/manly) is the current North Steyne hotel; [the local cricket club's October 2026 announcement](https://manlycricket.com/local-roots-new-chapter-waratahs-partner-with-elysium-manly-for-2026-27/) confirms its former Manly Pacific identity.
- [InterContinental Sydney Coogee Beach](https://coogeebeach.intercontinental.com/about/contact) is the current Arden Street property. [IHG's April 2026 announcement](https://www.ihgplc.com/en/news-and-media/news-releases/2026/intercontinental-sydney-coogee-beach-unveils-a-new-chapter) and [the former Crowne Plaza's renovation notice](https://coogeebeach.crowneplaza.com/renovation-update/) document the rebrand.
- [Crowne Plaza Sydney Airport](https://www.ihg.com/crowneplaza/hotels/us/en/sydney/sydbr/hoteldetail/directions) uses the Mascot corner address; [its company profile](https://au.linkedin.com/company/crowneplazasydneyairport) confirms the former Holiday Inn identity.

## Maintenance

Update `src/content/seo/hotel-data.json` to add or correct a hotel. Preserve distinct addresses, pickup advice and arrival questions. A new record automatically adds a static page, directory card and sitemap entry. Check source links and names before expanding the catalogue; do not make separate duplicate pages for former hotel names.

Refresh Google evidence with `python scripts/research-sydney-hotel-keywords.py`. It uses the Python standard library, makes public read-only requests with four workers and writes the research JSON and CSV. Suggestions will change over time; review changes and update the counts in this note after a refresh. No search engine submission or advertising campaign is created by that script.

## Verification

TypeScript and the production static export passed. The targeted hotel, location and business-information suites passed all 20 tests. Export inspection checked the directory, all 50 hotel HTML pages, canonical URLs, one H1 per page, FAQ structured data, sitemap coverage and 2,428 internal links. The production JavaScript bundle check passed at 2,390,295 bytes against the repository's 3 MiB limit.

Visual browser verification was unavailable during local implementation: both the browser access host and native computer-use connection were unavailable.

## Production release — 6 November 2026

Deployed the complete current website to Firebase Hosting site `silver-texi`, release version `bff6439434ee6459`. The website is live at https://northernsilvertaxisydney.com.au and the hotel directory at https://northernsilvertaxisydney.com.au/hotels.

The full test run passed 646 tests, with 8 skipped. The production build passed; the SEO export audit checked all 174 public sitemap pages with no errors or warnings. The JavaScript bundle check passed at 2,390,592 bytes.

After release, HTTP verification confirmed that all 174 public pages plus `/admin` and `/admin/bookings` returned 200 and matched the built HTML byte for byte. This includes all 50 hotel pages. The Firebase default domain, sitemap, robots file, `/website` redirect and sampled CSS/JavaScript assets also passed. No authenticated admin edits, customer bookings or payment transactions were submitted. The verification record is `artifacts/deployments/silver-texi-bff6439434ee6459.json`.

The automatic postdeploy cleanup initially refused ambiguous authentication because multiple Firebase accounts were signed in. Rerunning the existing Hosting cleanup with the release account explicitly selected completed successfully, verified the retention setting and found no superseded versions. The release was already live before that cleanup retry; it was not redeployed.
