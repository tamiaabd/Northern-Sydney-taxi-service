# 1 December 2026 · Sydney suburb, hotel and destination guides

| Decision context | Evidence and decision |
| --- | --- |
| Site and scope | Northern Silver Taxi at `northernsilvertaxisydney.com.au`. Added 63 suburb guides in five areas, 36 hotel guides and 18 destination guides using the existing `/locations`, `/hotels` and `/destinations` URL families. Each guide gives local pickup details and a route to book. The directories, related guides, breadcrumbs and sitemap link to the new pages. |
| Previous releases | The [November hotel rollout](2026-11-06-search-and-hotel-pages.md) and [destination recovery](2026-11-29-destination-page-recovery.md) have open measurement reviews. Keep those review cohorts separate from these additions. |
| Production baseline | On 1 December in Pakistan, the apex sitemap contained 321 URLs. An HTML crawl returned 200 for all 321 and captured each title, H1, description and canonical. The Dee Why, Paradox Sydney and BridgeClimb Sydney candidate URLs each returned 404. There is no recorded Search Console or organic booking baseline for the new URLs. The hotel keyword file retains dated Google autocomplete responses for discovery, including empty responses. It makes no volume or ranking claims. |
| Suburb evidence | Added 15 Northern Beaches, 13 Fairfield and Liverpool, 8 Blacktown and surrounds, 11 south-west Sydney and 16 CBD and inner-city guides. Measured the 60 new origins with Google Distance Matrix on 1 December in Sydney. Dee Why, Redfern and Alexandria had prior measurements as town centres on existing guides. The data retains those measurement dates separately. |
| Photography | The WebP assets are locally served. Page captions identify what the photo shows and link to its creator/source and licence. Hotel guides use the property when a suitable licensed image was available and otherwise show a named nearby landmark or precinct. The Gregory Hills guide shows the Australian Botanic Garden in nearby Mount Annan. The Marsden Park guide shows nearby Riverstone. [Photo sources and licences](../../../../src/content/seo/guide-photos.json) |
| Publication and next review | Published on 1 December 2026. On 8 December, check indexing for a sample from each area. Review four complete weeks of indexing, relevant impressions, clicks and attributed bookings or calls when available. Check Fort Denison access again in January 2027. |

## Naming and access decisions

- Paradox Sydney uses a single guide for the former Radisson Blu Plaza Hotel at 27 O’Connell Street. Sydney Central Hotel includes its former Novotel Sydney Central name. Furama Darling Harbour includes Holiday Inn Sydney Darling Harbour. The Brighton Hotel Sydney includes Novotel Sydney Brighton Beach. [Paradox announcement](https://www.paradoxhotels.com/press-and-media/news-and-press-releases/paradox-hotels-resorts-arrives-in-australia) · [Sydney Central Hotel operator](https://www.discoverasr.com/en/others/australia/sydney-central-hotel/amenities) · [Furama visitor listing](https://www.darlingharbour.com/stay/furama-darling-harbour) · [Accor Brighton hotel](https://all.accor.com/hotel/1656/index.en.shtml)
- The existing Novotel Sydney Parramatta guide at 350 Church Street now identifies The Sebel Parramatta as its former name. The existing Elysium Manly guide at 55 North Steyne already identifies Manly Pacific. Seasons Darling Harbour ceased operations in November 2023 according to the owner's annual report, so the hotel directory excludes it. [Sebel property record](https://links.sgx.com/FileOpen/Ascendas%20Hospitality%20Trust%20Prospectus.ashx?App=IPO&FileID=3837) · [Novotel address](https://www.novotelparramatta.com.au/contacts) · [Elysium Manly](https://www.elysiumhotels.com/manly) · [Seasons owner annual report, note 4](https://announcements.asx.com.au/asxpdf/20251003/pdf/06q316g2npczj1.pdf)
- The former Pylon Lookout is now the Sydney Harbour BridgeMuseum in the south-east pylon. Its pickup guide directs visitors to the pedestrian approach from Cumberland Street. BridgeClimb has its own base nearby and a separate guide. Fort Denison has a mainland-wharf guide that records the 2026 visitor closure. [BridgeMuseum directions](https://www.bridgemuseum.com.au/plan-your-visit/faqs) · [BridgeClimb directions](https://www.bridgeclimb.com/plan-your-visit/getting-here) · [Fort Denison visitor information](https://www.nationalparks.nsw.gov.au/conservation-and-heritage/~/link.aspx?_id=606B7543601C46B68A19AB183111DC95&_z=z)
- The existing Balmoral Beach and Sydney Fish Market guides retain their paths and gain attributed photos and suburb links. The Fish Market pickup now identifies the dedicated Bridge Road taxi area. [Mosman Council beaches](https://mosman.nsw.gov.au/recreation/beaches) · [Sydney Fish Market travel information](https://www.sydneyfishmarket.com.au/plan-your-visit/)

## Implementation and rollback

The [suburb copy](../../../../src/content/seo/suburb-expansion.json), [measured routes](../../../../src/content/seo/location-distances.json), [hotel copy](../../../../src/content/seo/hotel-expansion.json) and [destination copy](../../../../src/content/seo/destination-expansion.json) hold the content for these additions. The existing booking and fare paths serve the guides. Preserve the November destination recovery if reverting this expansion. If a later production release needs rollback, identify its previous Hosting version and verify the 321 baseline URLs after rolling back.

## Local verification

The production build exported 438 sitemap pages. The export audit verified all 438 as reachable from the homepage and reported zero errors or warnings. The 321 live paths are present in the export. The 321 pages match live titles, H1s, descriptions and canonicals. All 117 new guides and the three refreshed guides have local, attributed hero images. Browser checks at 390 and 1440 pixels covered ten sample guides, the three directories, image loading and the booking buttons. The app suite passed 655 tests with eight skips.

## 1 December production verification

Hosting version `aca07fc297e4444b` published the expansion at 00:22:59 Pakistan time. The deploy used the Hosting configuration and its registry check. It omitted cleanup of superseded versions for this release so the preceding version would be available during verification. The shared portal and booking pages sampled before release referenced the same JavaScript chunks as the live baseline. The shared stylesheet changed to include the guide layout.

Two subsequent Hosting releases appeared during verification. The current version, `4f89e43bdbb8307c`, was released at 00:49:41 Pakistan time and serves the requested guides. All 438 production sitemap pages, 105 guide photos and six checked admin or booking routes matched the current export byte for byte. All 321 pre-expansion URLs remain in the sitemap. The legacy maxi taxi and `/website` redirects returned 301. [Live sitemap](https://northernsilvertaxisydney.com.au/sitemap.xml) · [URL verification report](../../../../artifacts/deployments/silver-texi-4f89e43bdbb8307c.json)

The first expansion version remains finalized. The older pre-expansion `65b471e08f00f737` version is now expired. A full reversal of the expansion would require a fresh export with the three additions removed and the November destinations retained. Record the release in Search Console at the 8 December index review if the property editor is available.

## New route register

The titles and H1s below were recorded from the 1 December export used to prepare the release. Review index coverage on 8 December.

### Suburb guides

| Candidate path | Exported HTML title | Exported H1 |
| --- | --- | --- |
| `/locations/alexandria` | Alexandria Taxi Booking \| Northern Silver Taxi Sydney | Book Your Alexandria Taxi |
| `/locations/allambie-heights` | Allambie Heights Taxi Booking \| Northern Silver Taxi Sydney | Book Your Allambie Heights Taxi |
| `/locations/austral` | Austral Taxi Booking \| Northern Silver Taxi Sydney | Book Your Austral Taxi |
| `/locations/avalon-beach` | Avalon Beach Taxi Booking \| Northern Silver Taxi Sydney | Book Your Avalon Beach Taxi |
| `/locations/balgowlah` | Balgowlah Taxi Booking \| Northern Silver Taxi Sydney | Book Your Balgowlah Taxi |
| `/locations/barangaroo` | Barangaroo Taxi Booking \| Northern Silver Taxi Sydney | Book Your Barangaroo Taxi |
| `/locations/beacon-hill` | Beacon Hill Taxi Booking \| Northern Silver Taxi Sydney | Book Your Beacon Hill Taxi |
| `/locations/belrose` | Belrose Taxi Booking \| Northern Silver Taxi Sydney | Book Your Belrose Taxi |
| `/locations/bonnyrigg` | Bonnyrigg Taxi Booking \| Northern Silver Taxi Sydney | Book Your Bonnyrigg Taxi |
| `/locations/bossley-park` | Bossley Park Taxi Booking \| Northern Silver Taxi Sydney | Book Your Bossley Park Taxi |
| `/locations/brookvale` | Brookvale Taxi Booking \| Northern Silver Taxi Sydney | Book Your Brookvale Taxi |
| `/locations/cabramatta` | Cabramatta Taxi Booking \| Northern Silver Taxi Sydney | Book Your Cabramatta Taxi |
| `/locations/camden` | Camden Taxi Booking \| Northern Silver Taxi Sydney | Book Your Camden Taxi |
| `/locations/canley-heights` | Canley Heights Taxi Booking \| Northern Silver Taxi Sydney | Book Your Canley Heights Taxi |
| `/locations/canley-vale` | Canley Vale Taxi Booking \| Northern Silver Taxi Sydney | Book Your Canley Vale Taxi |
| `/locations/casula` | Casula Taxi Booking \| Northern Silver Taxi Sydney | Book Your Casula Taxi |
| `/locations/chippendale` | Chippendale Taxi Booking \| Northern Silver Taxi Sydney | Book Your Chippendale Taxi |
| `/locations/collaroy` | Collaroy Taxi Booking \| Northern Silver Taxi Sydney | Book Your Collaroy Taxi |
| `/locations/curl-curl` | Curl Curl Taxi Booking \| Northern Silver Taxi Sydney | Book Your Curl Curl Taxi |
| `/locations/darlinghurst` | Darlinghurst Taxi Booking \| Northern Silver Taxi Sydney | Book Your Darlinghurst Taxi |
| `/locations/darlington` | Darlington Taxi Booking \| Northern Silver Taxi Sydney | Book Your Darlington Taxi |
| `/locations/dee-why` | Dee Why Taxi Booking \| Northern Silver Taxi Sydney | Book Your Dee Why Taxi |
| `/locations/doonside` | Doonside Taxi Booking \| Northern Silver Taxi Sydney | Book Your Doonside Taxi |
| `/locations/edmondson-park` | Edmondson Park Taxi Booking \| Northern Silver Taxi Sydney | Book Your Edmondson Park Taxi |
| `/locations/erskineville` | Erskineville Taxi Booking \| Northern Silver Taxi Sydney | Book Your Erskineville Taxi |
| `/locations/fairfield` | Fairfield Taxi Booking \| Northern Silver Taxi Sydney | Book Your Fairfield Taxi |
| `/locations/freshwater` | Freshwater Taxi Booking \| Northern Silver Taxi Sydney | Book Your Freshwater Taxi |
| `/locations/glebe` | Glebe Taxi Booking \| Northern Silver Taxi Sydney | Book Your Glebe Taxi |
| `/locations/glenfield` | Glenfield Taxi Booking \| Northern Silver Taxi Sydney | Book Your Glenfield Taxi |
| `/locations/gregory-hills` | Gregory Hills Taxi Booking \| Northern Silver Taxi Sydney | Book Your Gregory Hills Taxi |
| `/locations/haymarket` | Haymarket Taxi Booking \| Northern Silver Taxi Sydney | Book Your Haymarket Taxi |
| `/locations/ingleburn` | Ingleburn Taxi Booking \| Northern Silver Taxi Sydney | Book Your Ingleburn Taxi |
| `/locations/leppington` | Leppington Taxi Booking \| Northern Silver Taxi Sydney | Book Your Leppington Taxi |
| `/locations/macquarie-fields` | Macquarie Fields Taxi Booking \| Northern Silver Taxi Sydney | Book Your Macquarie Fields Taxi |
| `/locations/marsden-park` | Marsden Park Taxi Booking \| Northern Silver Taxi Sydney | Book Your Marsden Park Taxi |
| `/locations/minchinbury` | Minchinbury Taxi Booking \| Northern Silver Taxi Sydney | Book Your Minchinbury Taxi |
| `/locations/minto` | Minto Taxi Booking \| Northern Silver Taxi Sydney | Book Your Minto Taxi |
| `/locations/moorebank` | Moorebank Taxi Booking \| Northern Silver Taxi Sydney | Book Your Moorebank Taxi |
| `/locations/mount-druitt` | Mount Druitt Taxi Booking \| Northern Silver Taxi Sydney | Book Your Mount Druitt Taxi |
| `/locations/narellan` | Narellan Taxi Booking \| Northern Silver Taxi Sydney | Book Your Narellan Taxi |
| `/locations/narrabeen` | Narrabeen Taxi Booking \| Northern Silver Taxi Sydney | Book Your Narrabeen Taxi |
| `/locations/newport` | Newport Taxi Booking \| Northern Silver Taxi Sydney | Book Your Newport Taxi |
| `/locations/oran-park` | Oran Park Taxi Booking \| Northern Silver Taxi Sydney | Book Your Oran Park Taxi |
| `/locations/palm-beach` | Palm Beach Taxi Booking \| Northern Silver Taxi Sydney | Book Your Palm Beach Taxi |
| `/locations/prestons` | Prestons Taxi Booking \| Northern Silver Taxi Sydney | Book Your Prestons Taxi |
| `/locations/pyrmont` | Pyrmont Taxi Booking \| Northern Silver Taxi Sydney | Book Your Pyrmont Taxi |
| `/locations/quakers-hill` | Quakers Hill Taxi Booking \| Northern Silver Taxi Sydney | Book Your Quakers Hill Taxi |
| `/locations/raby` | Raby Taxi Booking \| Northern Silver Taxi Sydney | Book Your Raby Taxi |
| `/locations/redfern` | Redfern Taxi Booking \| Northern Silver Taxi Sydney | Book Your Redfern Taxi |
| `/locations/riverstone` | Riverstone Taxi Booking \| Northern Silver Taxi Sydney | Book Your Riverstone Taxi |
| `/locations/rooty-hill` | Rooty Hill Taxi Booking \| Northern Silver Taxi Sydney | Book Your Rooty Hill Taxi |
| `/locations/seaforth` | Seaforth Taxi Booking \| Northern Silver Taxi Sydney | Book Your Seaforth Taxi |
| `/locations/smithfield` | Smithfield Taxi Booking \| Northern Silver Taxi Sydney | Book Your Smithfield Taxi |
| `/locations/st-marys` | St Marys Taxi Booking \| Northern Silver Taxi Sydney | Book Your St Marys Taxi |
| `/locations/st-peters` | St Peters Taxi Booking \| Northern Silver Taxi Sydney | Book Your St Peters Taxi |
| `/locations/surry-hills` | Surry Hills Taxi Booking \| Northern Silver Taxi Sydney | Book Your Surry Hills Taxi |
| `/locations/the-rocks` | The Rocks Taxi Booking \| Northern Silver Taxi Sydney | Book Your The Rocks Taxi |
| `/locations/ultimo` | Ultimo Taxi Booking \| Northern Silver Taxi Sydney | Book Your Ultimo Taxi |
| `/locations/warriewood` | Warriewood Taxi Booking \| Northern Silver Taxi Sydney | Book Your Warriewood Taxi |
| `/locations/warwick-farm` | Warwick Farm Taxi Booking \| Northern Silver Taxi Sydney | Book Your Warwick Farm Taxi |
| `/locations/waterloo` | Waterloo Taxi Booking \| Northern Silver Taxi Sydney | Book Your Waterloo Taxi |
| `/locations/wetherill-park` | Wetherill Park Taxi Booking \| Northern Silver Taxi Sydney | Book Your Wetherill Park Taxi |
| `/locations/woolloomooloo` | Woolloomooloo Taxi Booking \| Northern Silver Taxi Sydney | Book Your Woolloomooloo Taxi |

### Hotel guides

| Candidate path | Exported HTML title | Exported H1 |
| --- | --- | --- |
| `/hotels/a-by-adina-sydney` | A by Adina Sydney Taxi & Airport Transfers | A by Adina Sydney Taxi & Airport Transfers |
| `/hotels/adina-apartment-hotel-bondi-beach` | Adina Bondi Beach Taxi & Airport Transfers | Adina Apartment Hotel Bondi Beach Sydney Taxi & Airport Transfers |
| `/hotels/adina-apartment-hotel-coogee` | Adina Coogee Taxi & Airport Transfers | Adina Apartment Hotel Coogee Sydney Taxi & Airport Transfers |
| `/hotels/fraser-suites-sydney` | Fraser Suites Sydney Taxi & Airport Transfers | Fraser Suites Sydney Taxi & Airport Transfers |
| `/hotels/furama-darling-harbour` | Furama Darling Harbour Taxi & Airport Transfers | Furama Darling Harbour Taxi & Airport Transfers |
| `/hotels/holiday-inn-express-sydney-airport` | Holiday Inn Express Sydney Airport Taxi & Airport Transfers | Holiday Inn Express Sydney Airport Taxi & Airport Transfers |
| `/hotels/ibis-sydney-barangaroo` | ibis Sydney Barangaroo Taxi & Airport Transfers | ibis Sydney Barangaroo Taxi & Airport Transfers |
| `/hotels/ibis-sydney-olympic-park` | ibis Sydney Olympic Park Taxi & Airport Transfers | ibis Sydney Olympic Park Taxi & Airport Transfers |
| `/hotels/kimpton-margot-sydney` | Kimpton Margot Sydney Taxi & Airport Transfers | Kimpton Margot Sydney Taxi & Airport Transfers |
| `/hotels/kith-hotel-darling-harbour` | Kith Hotel Darling Harbour Taxi & Airport Transfers | Kith Hotel Darling Harbour Taxi & Airport Transfers |
| `/hotels/mantra-on-sydney-airport` | Mantra on Sydney Airport Taxi & Airport Transfers | Mantra on Sydney Airport Taxi & Airport Transfers |
| `/hotels/mantra-parramatta` | Mantra Parramatta Taxi & Airport Transfers | Mantra Parramatta Taxi & Airport Transfers |
| `/hotels/mercure-sydney-manly-warringah` | Mercure Manly Warringah Taxi & Airport Transfers | Mercure Sydney Manly Warringah Taxi & Airport Transfers |
| `/hotels/mercure-sydney-parramatta` | Mercure Sydney Parramatta Taxi & Airport Transfers | Mercure Sydney Parramatta Taxi & Airport Transfers |
| `/hotels/mercure-sydney-rouse-hill` | Mercure Sydney Rouse Hill Taxi & Airport Transfers | Mercure Sydney Rouse Hill Taxi & Airport Transfers |
| `/hotels/mercure-sydney-st-leonards` | Mercure Sydney St Leonards Taxi & Airport Transfers | Mercure Sydney St Leonards Taxi & Airport Transfers |
| `/hotels/meriton-suites-bondi-junction` | Meriton Suites Bondi Junction Taxi & Airport Transfers | Meriton Suites Bondi Junction Taxi & Airport Transfers |
| `/hotels/meriton-suites-chatswood` | Meriton Suites Chatswood Taxi & Airport Transfers | Meriton Suites Chatswood Taxi & Airport Transfers |
| `/hotels/meriton-suites-north-ryde` | Meriton Suites North Ryde Taxi & Airport Transfers | Meriton Suites North Ryde Taxi & Airport Transfers |
| `/hotels/meriton-suites-north-sydney` | Meriton Suites North Sydney Taxi & Airport Transfers | Meriton Suites North Sydney Taxi & Airport Transfers |
| `/hotels/meriton-suites-sussex-street` | Meriton Suites Sussex Street Taxi & Airport Transfers | Meriton Suites Sussex Street Taxi & Airport Transfers |
| `/hotels/meriton-suites-world-tower` | Meriton Suites World Tower Taxi & Airport Transfers | Meriton Suites World Tower Taxi & Airport Transfers |
| `/hotels/metro-apartments-on-darling-harbour` | Metro Apartments Darling Harbour Taxi & Airport Transfers | Metro Apartments on Darling Harbour Taxi & Airport Transfers |
| `/hotels/napoleon-on-kent` | Napoleon On Kent Taxi & Airport Transfers | Napoleon On Kent Taxi & Airport Transfers |
| `/hotels/novotel-sydney-city-centre` | Novotel Sydney City Centre Taxi & Airport Transfers | Novotel Sydney City Centre Taxi & Airport Transfers |
| `/hotels/novotel-sydney-darling-square` | Novotel Sydney Darling Square Taxi & Airport Transfers | Novotel Sydney Darling Square Taxi & Airport Transfers |
| `/hotels/paradox-sydney` | Paradox Sydney Taxi & Airport Transfers | Paradox Sydney Taxi & Airport Transfers |
| `/hotels/rydges-australia-square` | Rydges Australia Square Taxi & Airport Transfers | Rydges Australia Square Taxi & Airport Transfers |
| `/hotels/rydges-sydney-central` | Rydges Sydney Central Taxi & Airport Transfers | Rydges Sydney Central Taxi & Airport Transfers |
| `/hotels/song-hotel-sydney` | Song Hotel Sydney Taxi & Airport Transfers | Song Hotel Sydney Taxi & Airport Transfers |
| `/hotels/sydney-central-hotel` | Sydney Central Hotel Taxi & Airport Transfers | Sydney Central Hotel Taxi & Airport Transfers |
| `/hotels/the-brighton-hotel-sydney` | The Brighton Hotel Sydney Taxi & Airport Transfers | The Brighton Hotel Sydney – MGallery Collection Taxi & Airport Transfers |
| `/hotels/the-old-clare-hotel` | Old Clare Hotel Taxi & Airport Transfers | The Old Clare Hotel Taxi & Airport Transfers |
| `/hotels/the-sebel-sydney-manly-beach` | The Sebel Sydney Manly Beach Taxi & Airport Transfers | The Sebel Sydney Manly Beach Taxi & Airport Transfers |
| `/hotels/the-sydney-boulevard-hotel` | Sydney Boulevard Hotel Taxi & Airport Transfers | The Sydney Boulevard Hotel Taxi & Airport Transfers |
| `/hotels/vibe-hotel-sydney` | Vibe Hotel Sydney Taxi & Airport Transfers | Vibe Hotel Sydney Taxi & Airport Transfers |

### Destination guides

| Candidate path | Exported HTML title | Exported H1 |
| --- | --- | --- |
| `/destinations/anzac-memorial` | Anzac Memorial Taxi \| Northern Silver Taxi | Anzac Memorial Taxi Pickup Guide |
| `/destinations/australian-national-maritime-museum` | Australian National Maritime Museum Taxi \| Northern Silver Taxi | Australian National Maritime Museum Taxi Pickup Guide |
| `/destinations/barangaroo-reserve` | Barangaroo Reserve Taxi \| Northern Silver Taxi | Barangaroo Reserve Taxi Pickup Guide |
| `/destinations/bradleys-head` | Bradleys Head – Booraghee Taxi \| Northern Silver Taxi | Bradleys Head – Booraghee Taxi Pickup Guide |
| `/destinations/bridgeclimb-sydney` | BridgeClimb Sydney Taxi \| Northern Silver Taxi | BridgeClimb Sydney Taxi Pickup Guide |
| `/destinations/fort-denison` | Fort Denison Wharf Transfers \| Northern Silver Taxi | Fort Denison Mainland Wharf Transfers |
| `/destinations/government-house-sydney` | Government House Sydney Taxi \| Northern Silver Taxi | Government House Sydney Taxi Pickup Guide |
| `/destinations/hyde-park-barracks` | Hyde Park Barracks Taxi \| Northern Silver Taxi | Hyde Park Barracks Taxi Pickup Guide |
| `/destinations/museum-of-sydney` | Museum of Sydney Taxi \| Northern Silver Taxi | Museum of Sydney Taxi Pickup Guide |
| `/destinations/nielsen-park` | Nielsen Park Taxi \| Northern Silver Taxi | Nielsen Park Taxi Pickup Guide |
| `/destinations/old-government-house` | Old Government House Taxi \| Northern Silver Taxi | Old Government House Taxi Pickup Guide |
| `/destinations/parramatta-park` | Parramatta Park Taxi \| Northern Silver Taxi | Parramatta Park Taxi Pickup Guide |
| `/destinations/royal-national-park` | Royal National Park Taxi \| Northern Silver Taxi | Royal National Park Taxi Pickup Guide |
| `/destinations/shark-beach` | Shark Beach Taxi \| Northern Silver Taxi | Shark Beach Taxi Pickup Guide |
| `/destinations/state-library-of-new-south-wales` | State Library of New South Wales Taxi \| Northern Silver Taxi | State Library of New South Wales Taxi Pickup Guide |
| `/destinations/sydney-harbour-bridge-pylon-lookout` | BridgeMuseum (Pylon Lookout) Taxi \| Northern Silver Taxi | BridgeMuseum (Pylon Lookout) Taxi Pickup Guide |
| `/destinations/sydney-observatory` | Sydney Observatory Taxi \| Northern Silver Taxi | Sydney Observatory Taxi Pickup Guide |
| `/destinations/wendy-whiteleys-secret-garden` | Wendy Whiteley’s Secret Garden Taxi \| Northern Silver Taxi | Wendy Whiteley’s Secret Garden Taxi Pickup Guide |
