# Image brief — Northern Silver Taxi Sydney

45 images for the public site. Every slot is already built and rendering a labelled
placeholder, so the layout will not shift when the real files land.

## How to use this

1. Generate each image with the **style block** below, then the per-image prompt.
2. Save as **`<name>.webp`** at the **exact pixel size** listed.
3. Put the files in `public/images/`.
4. Flip `ready: false` → `ready: true` for that entry in `src/content/images.ts`.

The names in this file **are** the filenames. Do not rename them — `src/content/images.ts`
looks images up by name, so `nst-fleet-sedan` must be saved as `nst-fleet-sedan.webp`.

Use lossy WebP with the highest quality that meets the file-size budget. Section and card
images must be 30-70 KB. Hero, header, CTA-band, aerial-map, and social-card images may be
larger but must not exceed 150 KB. Preserve the exact listed dimensions and never stretch an
image to change its aspect ratio.

You do not have to do all 45 at once. Each entry is independent; flip `ready` per image
as they arrive and the rest keep showing placeholders.

---

## Style block — paste this in front of every prompt

> Photorealistic editorial photography, Sydney Australia. Natural daylight unless stated
> otherwise. Full-frame camera look, 35mm or 50mm lens, medium depth of field, true-to-life
> colour, no HDR, no heavy vignette, no lens flare. Documentary and candid — not a posed
> stock photo.
> Strictly no logos, no brand names, no taxi company livery, no roof-sign text, no legible
> number plates, no readable business signage, no text or watermark anywhere in the image.
> Vehicles are plain unmarked white or silver sedans and vans. Any people are incidental —
> turned away, cropped, or at a distance — never models looking at camera.

### Why those restrictions are not optional

The Google Ads account has been suspended twice, with misrepresentation as a verified cause.
Images that show branded taxi livery, a real operator's roof sign, or people presented as
"our drivers" or "our customers" would restate the exact problem — this business is a
**booking service provider, not the vehicle operator**. Plain unmarked vehicles are accurate.
Anything resembling the A2B "Silver Service" brand is a specific impersonation risk, because
this site's naming already pattern-matches a cluster of suspended lookalike sites.

---

## Homepage

| # | Name | Size | Used on | Prompt |
|---|---|---|---|---|
| 1 | `nst-hero-airport-kerbside-dawn` | 2400×1350 | Home hero, desktop | Wide kerbside scene outside an airport terminal at early dawn, soft blue-hour light turning warm. A clean unmarked white sedan waits at the kerb, boot open, a single suitcase beside it. Wet asphalt reflecting terminal lights. Traveller silhouetted at a distance, back to camera. Leave clear negative space in the left third for headline text. |
| 2 | `nst-hero-airport-kerbside-mobile` | 1200×1500 | Home hero, phones | Same scene and light as #1, recomposed vertically: sedan and open boot in the lower half, terminal glow and sky filling the upper half for text overlay. |
| 3 | `nst-home-cta-harbour-night` | 2400×1000 | Closing band on every page | Ultra-wide night view of Sydney Harbour from the north shore, Harbour Bridge and city towers lit, long-exposure car light trails on a foreground road. Deep navy tones. Keep the centre dark and low-contrast so white text sits over it cleanly. |
| 4 | `nst-service-airport-terminal-luggage` | 800×600 | Home + /services card | Departures level of a modern airport terminal, wide glazing, a plain silver sedan pulled into the pickup bay, two suitcases on the kerb. Bright, calm, mid-morning. |
| 5 | `nst-service-local-street-pickup` | 800×600 | Home + /services card | A leafy Sydney inner-suburb street of terrace houses, plain white sedan pulled over with hazard lights on, passenger door open. Afternoon sun through plane trees. |
| 6 | `nst-service-maxi-van-group` | 800×600 | Home + /services card | A plain white 7-seater van at the kerb, side sliding door open showing empty rear seating, several suitcases and a backpack waiting to be loaded. Overcast soft light. |
| 7 | `nst-service-wheelchair-ramp` | 800×600 | Home + /services card | Rear of a plain white high-roof accessible van with its ramp folded down to the footpath, interior tie-down tracks visible on the floor. Clean, bright, dignified. No person shown. |
| 8 | `nst-service-corporate-morning` | 800×600 | Home + /services card | Glass office building forecourt at 7am, plain dark sedan waiting, a person in business clothing walking toward it seen from behind. Cool morning light, long shadows. |
| 9 | `nst-step-enter-addresses` | 900×900 | Home step 1, /how-it-works, /faqs | Close overhead of hands holding a phone on a café table beside keys and a coffee. The phone screen is a plain blurred blue-grey gradient with no readable UI. Shallow depth of field. |
| 10 | `nst-step-choose-vehicle` | 900×900 | Home step 2, /how-it-works, /fleet, /faqs | Three plain unmarked vehicles — a sedan, a 7-seat van, a high-roof accessible van — parked in a neat row in an empty bright lot, shot straight on at a three-quarter angle. |
| 11 | `nst-step-driver-arrives` | 900×900 | Home step 3, /how-it-works | A plain white sedan pulling up to a residential kerb, seen from the footpath, a suitcase standing ready in the foreground. Late-afternoon golden light. |
| 12 | `nst-why-fare-clarity` | 1200×800 | Home, /fares, /faqs | Over-the-shoulder view of a passenger in a rear seat looking at a phone held low; the screen shows only a soft blurred glow. Window behind shows Sydney streetscape moving past. Warm interior tones. |
| 13 | `nst-why-sydney-coverage` | 1200×800 | Home, /services, /services/local-taxi-sydney | High aerial of Sydney at golden hour looking from the north shore across the harbour to the CBD, suburbs and arterial roads spreading to the horizon. |
| 14 | `nst-areas-sydney-map-aerial` | 2000×1000 | Home service-areas section | Very high altitude, near-top-down aerial of the Sydney metropolitan area in flat afternoon light — coastline, harbour, river and road network clearly legible, like a living map. Desaturated cool tones so chips and text overlay cleanly. |
| 15 | `nst-fare-estimate-detail` | 1200×800 | Home fare section | Detail of a car's centre console and windscreen from the passenger seat, road ahead softly out of focus, a phone mounted showing only a plain blurred gradient. No numbers, no readable screen. |

## /services hub

| # | Name | Size | Used on | Prompt |
|---|---|---|---|---|
| 16 | `nst-services-hub-header` | 2400×1000 | /services hero, /how-it-works hero | Wide shot of a multi-lane Sydney arterial road at dusk with a mix of plain unmarked sedans and vans in traffic, city skyline behind. Cinematic and calm; keep the nearest vehicle sharp. |

## /services/airport-taxi-sydney

| # | Name | Size | Used on | Prompt |
|---|---|---|---|---|
| 17 | `nst-airport-hero-t1-departures` | 2400×1350 | Page hero | Exterior of a large international airport departures plaza, soaring roof canopy, vehicles in the drop-off lanes, travellers with trolleys at a distance. Bright overcast daylight. Generous sky space top-left for the headline. |
| 18 | `nst-airport-domestic-kerb` | 1200×800 | Terminals section | Domestic terminal pickup lane, covered kerbside with numbered bays (numbers not legible), a plain silver sedan waiting, a traveller with a cabin bag approaching from behind. |
| 19 | `nst-airport-arrivals-waiting` | 1200×800 | Arrivals section, /faqs | Inside an arrivals hall looking toward the exit doors, an information display reduced to an unreadable soft glow, travellers moving past in motion blur. Warm interior light. |
| 20 | `nst-airport-boot-loading` | 1200×800 | Luggage section, /services/maxi-taxi-sydney | Close three-quarter view of an open car boot at the kerb with two suitcases being lifted in; hands and forearms only, no faces. Early morning light. |

## /services/maxi-taxi-sydney

| # | Name | Size | Used on | Prompt |
|---|---|---|---|---|
| 21 | `nst-maxi-hero-van-exterior` | 2400×1350 | Page hero | A plain white 11-seat high-roof van parked on a wide Sydney street in the late afternoon, three-quarter front angle, side door open. Clean and modern. Sky and street space to the left for the headline. |
| 22 | `nst-maxi-interior-seating` | 1200×800 | 7-seater section, /fleet card | Interior of a clean empty 7-seat van shot from the open side door looking back along the rows, grey upholstery, daylight through the windows. |
| 23 | `nst-maxi-group-luggage` | 1200×800 | Luggage section | Rear of a large white van with the tailgate up, five or six suitcases and duffel bags stacked neatly inside, more waiting on the kerb. Overcast daylight. |
| 24 | `nst-maxi-eleven-seater-rear` | 1200×800 | 11-seater section, /fleet card | Rear three-quarter view of a plain white extended-wheelbase 11-seat van on an open road with bushland behind. Clean, unmarked, no rear signage. |

## /services/wheelchair-accessible-taxi-sydney

| # | Name | Size | Used on | Prompt |
|---|---|---|---|---|
| 25 | `nst-wav-hero-ramp-deployed` | 2400×1350 | Page hero | A plain white high-roof accessible van at a quiet suburban kerb with its rear ramp lowered to the footpath, interior lit and empty. Calm, bright, respectful framing. No person shown. Open sky to the left for the headline. |
| 26 | `nst-wav-interior-restraints` | 1200×800 | Accessibility section | Interior floor of an accessible van showing the anchor tracks and webbing restraints, empty securement bay, clean grey flooring, daylight through the side window. Documentary detail shot, no people. |
| 27 | `nst-wav-kerbside-approach` | 1200×800 | Access section | A footpath kerb with a flush access ramp and tactile paving, a plain white accessible van pulling in alongside, seen from footpath level. Mid-morning light. |

## /services/baby-seat-taxi-sydney

| # | Name | Size | Used on | Prompt |
|---|---|---|---|---|
| 28 | `nst-babyseat-hero-installed` | 2400×1350 | Page hero | Rear passenger seat of a clean car with a modern grey child car seat correctly installed and empty, door open, soft daylight falling across it. Calm domestic street visible beyond the open door, blurred. Space on the right for headline text. |
| 29 | `nst-babyseat-family-departure` | 1200×800 | Family travel section | A family's luggage and a folded pram beside an open car boot on a suburban driveway in the morning; an adult's legs and a child's shoes visible at the frame edge, no faces. |
| 30 | `nst-babyseat-restraint-detail` | 1200×800 | Safety section, /services card | Close detail of a child restraint's harness buckle and top tether strap anchored to the seat, shallow depth of field, clean neutral upholstery. No child present. |

## /services/local-taxi-sydney

| # | Name | Size | Used on | Prompt |
|---|---|---|---|---|
| 31 | `nst-local-hero-suburban-street` | 2400×1350 | Page hero | A quiet Sydney suburban street lined with jacarandas and brick homes, a plain white sedan waiting at a kerb mid-frame-right, footpath and sky open on the left for the headline. Warm late-afternoon light. |
| 32 | `nst-local-night-city-pickup` | 1200×800 | Night trips section | A city street at night outside a lit restaurant frontage (signage unreadable), a plain sedan at the kerb with its interior light on, wet road reflecting neon. |
| 33 | `nst-local-multistop-route` | 1200×800 | Multi-stop section | Elevated view of a suburban road junction at dusk with several turnings visible, light traffic, one plain white sedan mid-frame. Should read as "a trip with several stops". |

## /services/pre-booked-corporate-taxi-sydney

| # | Name | Size | Used on | Prompt |
|---|---|---|---|---|
| 34 | `nst-corporate-hero-forecourt` | 2400×1350 | Page hero | Glass-and-steel office tower forecourt at early morning, a plain dark sedan waiting at the entrance, long shadows across polished paving, a figure in business dress walking out seen from behind. Clean corporate feel, sky space upper-left. |
| 35 | `nst-corporate-early-departure` | 1200×800 | Advance booking section, /services/baby-seat-taxi-sydney | A residential driveway before sunrise, porch light on, a plain sedan waiting with parking lights on and a suitcase by the front door. Blue pre-dawn tones. |
| 36 | `nst-corporate-calendar-planning` | 1200×800 | Return trips section | Overhead of a desk with an open paper diary, a pen, reading glasses and a coffee — writing on the page soft and unreadable. Neutral daylight, muted tones. |

## /fares

| # | Name | Size | Used on | Prompt |
|---|---|---|---|---|
| 37 | `nst-fares-hero-route-ahead` | 2400×1350 | Page hero, /faqs hero | Driver's-eye view through a windscreen on a clear Sydney arterial road heading toward the city skyline, dashboard edge visible at the bottom of frame, no instruments legible. Bright even daylight. Sky space for the headline. |
| 38 | `nst-fares-distance-bands` | 1200×800 | Distance bands section | A long open motorway curving away toward distant suburbs, seen from an overpass, lane markings receding to the horizon. Flat afternoon light. Should convey distance. |
| 39 | `nst-fares-night-surcharge` | 1200×800 | Night pricing section | A Sydney street at night lit by streetlights and shopfront glow (no readable signage), light traffic, a plain sedan passing. Deep blue and amber tones. |
| 40 | `nst-fares-airport-toll-gate` | 1200×800 | Airport toll section, /services/airport-taxi-sydney | A vehicle exit boom gate and toll lane at an airport car park, plain unmarked car approaching, no readable signage or pricing. Overcast daylight. |

## /fleet

| # | Name | Size | Used on | Prompt |
|---|---|---|---|---|
| 41 | `nst-fleet-hero-lineup` | 2400×1350 | Page hero | Five plain unmarked vehicles parked in a neat row on clean asphalt in flat even daylight — small sedan, premium sedan, 7-seat van, high-roof accessible van, extended 11-seat van — shot straight on at a slight three-quarter angle. Catalogue-clean, plain sky background. |
| 42 | `nst-fleet-sedan` | 900×675 | Sedan card | A plain white four-door sedan, three-quarter front view, parked on clean asphalt against a plain light wall. Even daylight, no reflections of signage. |
| 43 | `nst-fleet-premium-interior` | 900×675 | Premium card | Interior of a well-kept sedan shot from the rear seat toward the front, dark upholstery, clean dashboard, daylight through the windscreen. No badges or logos visible. |
| 44 | `nst-fleet-accessible-van` | 900×675 | Accessible card | A plain white high-roof accessible van, rear three-quarter view with the ramp stowed, parked against a plain wall in even daylight. |

## Social

| # | Name | Size | Used on | Prompt |
|---|---|---|---|---|
| 45 | `nst-og-share-card` | 1200×630 | **Not wired up yet** — for the deferred Open Graph work | Wide Sydney scene at golden hour — harbour and city skyline from an elevated road, a plain white sedan on the road in the lower third. Uncluttered, strong left-to-right composition, dark enough on the left third that a title can be overlaid later. No text baked into the image. |

---

## Priority order, if you want to do these in batches

1. **Hero + closing band** — #1, #2, #3. Biggest visual payoff for the least work; these
   appear on every page.
2. **Homepage sections** — #4–#8 (service cards), #9–#11 (steps), #12–#14.
3. **The two money pages** — #17–#20 (airport) and #21–#24 (maxi). These target the
   highest-intent keywords in the market.
4. **Remaining service pages** — #25–#36.
5. **Supporting pages** — #37–#44, then #15, #16, #45.

## Notes

- `nst-og-share-card` (#45) has no slot on the site yet. Open Graph / Twitter cards and
  canonical tags were deliberately deferred. Generate it whenever; it will be used when
  that follow-up is done.
- Several images are reused across pages (the "Used on" column lists every location).
  Generating one file covers all of them.
- Because `next.config.mjs` sets `images: { unoptimized: true }`, Next serves your file
  exactly as supplied — there is no automatic resizing or compression. Supplying a 6MB
  hero will ship a 6MB hero. Keep section and card images between 30 and 70 KB,
  and keep hero/main images at or below 150 KB.
