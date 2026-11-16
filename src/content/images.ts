// Central manifest for every marketing image on the public site.
//
// Workflow: entries start with `ready: false` and render as a labelled placeholder
// box at the exact aspect ratio, so layout is final before any artwork exists.
// When the generated file lands in `public/images/<name>.webp`, flip `ready: true`.
//
// `next.config.mjs` sets `images: { unoptimized: true }`, so Next serves the file
// verbatim — the artwork must be supplied at the `w`/`h` given here.

export interface SiteImageMeta {
  /** Unique slug. Also the filename: `public/images/<name>.webp`. */
  name: string;
  /** Alt text. Descriptive and keyword-bearing, never keyword-stuffed. */
  alt: string;
  /** Intrinsic pixel size the supplied file must match. */
  w: number;
  h: number;
  /** Shown inside the placeholder so an unfinished page still reads. */
  subject: string;
  /** false → placeholder box; true → real file under /images. */
  ready: boolean;
}

export const SITE_IMAGES = {
  // ---------------------------------------------------------------- homepage
  "nst-home-harbour-vehicles": {
    name: "nst-home-harbour-vehicles",
    alt: "Silver sedan, white maxi vehicle and accessible van with a deployed ramp beside Sydney Harbour at dusk",
    w: 2400,
    h: 1350,
    subject: "Home hero — Sydney Harbour vehicle lineup",
    ready: true,
  },
  "nst-home-harbour-vehicles-mobile": {
    name: "nst-home-harbour-vehicles-mobile",
    alt: "Three vehicles with an access ramp, Sydney Opera House and Harbour Bridge at dusk",
    w: 1200,
    h: 600,
    subject: "Home hero — mobile vehicle lineup",
    ready: true,
  },
  "nst-hero-airport-kerbside-dawn": {
    name: "nst-hero-airport-kerbside-dawn",
    alt: "Taxi waiting at an airport terminal kerb at dawn with a suitcase beside the open boot",
    w: 2400,
    h: 1350,
    subject: "Home hero — airport kerbside at dawn",
    ready: true,
  },
  "nst-hero-airport-kerbside-mobile": {
    name: "nst-hero-airport-kerbside-mobile",
    alt: "Taxi at an airport terminal kerb at dawn, vertical crop",
    w: 1200,
    h: 1500,
    subject: "Home hero — mobile crop",
    ready: true,
  },
  "nst-home-cta-harbour-night": {
    name: "nst-home-cta-harbour-night",
    alt: "Sydney Harbour and the city skyline at night with car light trails on the road below",
    w: 2400,
    h: 1000,
    subject: "Home CTA band — harbour at night",
    ready: true,
  },
  "nst-service-airport-terminal-luggage": {
    name: "nst-service-airport-terminal-luggage",
    alt: "Sedan waiting in an airport terminal pickup bay with suitcases on the kerb",
    w: 800,
    h: 600,
    subject: "Service card — airport taxi",
    ready: true,
  },
  "nst-service-local-street-pickup": {
    name: "nst-service-local-street-pickup",
    alt: "Taxi pulled over for a passenger pickup on a leafy Sydney suburban street",
    w: 800,
    h: 600,
    subject: "Service card — local taxi",
    ready: true,
  },
  "nst-service-maxi-van-group": {
    name: "nst-service-maxi-van-group",
    alt: "Seven seater maxi van with its side door open and luggage waiting to be loaded",
    w: 800,
    h: 600,
    subject: "Service card — maxi taxi",
    ready: true,
  },
  "nst-service-wheelchair-ramp": {
    name: "nst-service-wheelchair-ramp",
    alt: "Wheelchair accessible van with its rear ramp lowered to the footpath",
    w: 800,
    h: 600,
    subject: "Service card — wheelchair accessible taxi",
    ready: true,
  },
  "nst-service-corporate-morning": {
    name: "nst-service-corporate-morning",
    alt: "Pre-booked car waiting at an office building forecourt early in the morning",
    w: 800,
    h: 600,
    subject: "Service card — pre-booked and corporate",
    ready: true,
  },
  "nst-step-enter-addresses": {
    name: "nst-step-enter-addresses",
    alt: "Entering pickup and destination addresses on a phone at a café table",
    w: 900,
    h: 900,
    subject: "How it works step 1 — enter addresses",
    ready: true,
  },
  "nst-step-choose-vehicle": {
    name: "nst-step-choose-vehicle",
    alt: "A sedan, a seven seat van and an accessible van parked in a row",
    w: 900,
    h: 900,
    subject: "How it works step 2 — choose a vehicle",
    ready: true,
  },
  "nst-step-driver-arrives": {
    name: "nst-step-driver-arrives",
    alt: "Taxi pulling up to a residential kerb with a suitcase ready on the footpath",
    w: 900,
    h: 900,
    subject: "How it works step 3 — driver arrives",
    ready: true,
  },
  "nst-why-fare-clarity": {
    name: "nst-why-fare-clarity",
    alt: "Passenger in the back seat checking their phone while the Sydney streetscape passes",
    w: 1200,
    h: 800,
    subject: "Why choose us — clear fare estimate",
    ready: true,
  },
  "nst-why-sydney-coverage": {
    name: "nst-why-sydney-coverage",
    alt: "Aerial view across Sydney Harbour to the city at golden hour",
    w: 1200,
    h: 800,
    subject: "Why choose us — Sydney coverage",
    ready: true,
  },
  "nst-areas-sydney-map-aerial": {
    name: "nst-areas-sydney-map-aerial",
    alt: "High aerial view of the Sydney metropolitan area showing the coastline and road network",
    w: 2000,
    h: 1000,
    subject: "Service areas — Sydney from above",
    ready: true,
  },
  "nst-fare-estimate-detail": {
    name: "nst-fare-estimate-detail",
    alt: "View from the passenger seat along the road ahead during a Sydney taxi trip",
    w: 1200,
    h: 800,
    subject: "Fare estimate detail",
    ready: true,
  },

  // ------------------------------------------------------------ services hub
  "nst-services-hub-header": {
    name: "nst-services-hub-header",
    alt: "Traffic on a Sydney arterial road at dusk with the city skyline behind",
    w: 2400,
    h: 1000,
    subject: "Services hub hero",
    ready: true,
  },

  // ------------------------------------------------------------------ airport
  "nst-airport-hero-t1-departures": {
    name: "nst-airport-hero-t1-departures",
    alt: "Airport departures plaza with vehicles in the drop-off lanes and travellers with trolleys",
    w: 2400,
    h: 1350,
    subject: "Airport page hero — departures plaza",
    ready: true,
  },
  "nst-airport-domestic-kerb": {
    name: "nst-airport-domestic-kerb",
    alt: "Domestic terminal pickup lane with a car waiting in a numbered bay",
    w: 1200,
    h: 800,
    subject: "Airport — domestic terminal kerb",
    ready: true,
  },
  "nst-airport-arrivals-waiting": {
    name: "nst-airport-arrivals-waiting",
    alt: "Arrivals hall exit doors with travellers walking out past an information display",
    w: 1200,
    h: 800,
    subject: "Airport — arrivals and flight numbers",
    ready: true,
  },
  "nst-airport-boot-loading": {
    name: "nst-airport-boot-loading",
    alt: "Suitcases being lifted into an open car boot at an airport kerb",
    w: 1200,
    h: 800,
    subject: "Airport — loading luggage",
    ready: true,
  },

  // --------------------------------------------------------------------- maxi
  "nst-maxi-hero-van-exterior": {
    name: "nst-maxi-hero-van-exterior",
    alt: "Eleven seat maxi van parked on a wide Sydney street with its side door open",
    w: 2400,
    h: 1350,
    subject: "Maxi page hero — van exterior",
    ready: true,
  },
  "nst-maxi-interior-seating": {
    name: "nst-maxi-interior-seating",
    alt: "Interior of a clean seven seat maxi van seen from the open side door",
    w: 1200,
    h: 800,
    subject: "Maxi — interior seating",
    ready: true,
  },
  "nst-maxi-group-luggage": {
    name: "nst-maxi-group-luggage",
    alt: "Suitcases and bags stacked in the rear of a maxi van with the tailgate up",
    w: 1200,
    h: 800,
    subject: "Maxi — group luggage capacity",
    ready: true,
  },
  "nst-maxi-eleven-seater-rear": {
    name: "nst-maxi-eleven-seater-rear",
    alt: "Rear view of an extended eleven seat van on an open road",
    w: 1200,
    h: 800,
    subject: "Maxi — 11 seater",
    ready: true,
  },

  // ---------------------------------------------------- wheelchair accessible
  "nst-wav-hero-ramp-deployed": {
    name: "nst-wav-hero-ramp-deployed",
    alt: "Wheelchair accessible taxi at a suburban kerb with its rear ramp lowered",
    w: 2400,
    h: 1350,
    subject: "WAV page hero — ramp deployed",
    ready: true,
  },
  "nst-wav-interior-restraints": {
    name: "nst-wav-interior-restraints",
    alt: "Floor anchor tracks and webbing restraints inside a wheelchair accessible van",
    w: 1200,
    h: 800,
    subject: "WAV — securement and restraints",
    ready: true,
  },
  "nst-wav-kerbside-approach": {
    name: "nst-wav-kerbside-approach",
    alt: "Accessible van pulling in beside a kerb ramp and tactile paving",
    w: 1200,
    h: 800,
    subject: "WAV — kerbside access",
    ready: true,
  },

  // ---------------------------------------------------------------- baby seat
  "nst-babyseat-hero-installed": {
    name: "nst-babyseat-hero-installed",
    alt: "Child car seat installed in the rear of a taxi with the door open",
    w: 2400,
    h: 1350,
    subject: "Baby seat page hero — installed restraint",
    ready: true,
  },
  "nst-babyseat-family-departure": {
    name: "nst-babyseat-family-departure",
    alt: "Family luggage and a folded pram beside an open car boot on a driveway",
    w: 1200,
    h: 800,
    subject: "Baby seat — family travel",
    ready: true,
  },
  "nst-babyseat-restraint-detail": {
    name: "nst-babyseat-restraint-detail",
    alt: "Close view of a child restraint harness buckle and top tether strap",
    w: 1200,
    h: 800,
    subject: "Baby seat — restraint detail",
    ready: true,
  },

  // -------------------------------------------------------------------- local
  "nst-local-hero-suburban-street": {
    name: "nst-local-hero-suburban-street",
    alt: "Taxi waiting on a quiet tree-lined Sydney suburban street",
    w: 2400,
    h: 1350,
    subject: "Local page hero — suburban street",
    ready: true,
  },
  "nst-local-night-city-pickup": {
    name: "nst-local-night-city-pickup",
    alt: "Taxi at the kerb outside a lit city restaurant on a wet night",
    w: 1200,
    h: 800,
    subject: "Local — night trips",
    ready: true,
  },
  "nst-local-multistop-route": {
    name: "nst-local-multistop-route",
    alt: "Suburban road junction at dusk with several turnings and light traffic",
    w: 1200,
    h: 800,
    subject: "Local — multi-stop trips",
    ready: true,
  },

  // ------------------------------------------------- pre-booked and corporate
  "nst-corporate-hero-forecourt": {
    name: "nst-corporate-hero-forecourt",
    alt: "Pre-booked car waiting at an office tower forecourt in early morning light",
    w: 2400,
    h: 1350,
    subject: "Corporate page hero — office forecourt",
    ready: true,
  },
  "nst-corporate-early-departure": {
    name: "nst-corporate-early-departure",
    alt: "Car waiting in a residential driveway before sunrise with a suitcase by the door",
    w: 1200,
    h: 800,
    subject: "Corporate — early departures",
    ready: true,
  },
  "nst-corporate-calendar-planning": {
    name: "nst-corporate-calendar-planning",
    alt: "Open paper diary, pen and coffee on a desk while planning travel",
    w: 1200,
    h: 800,
    subject: "Corporate — planning ahead",
    ready: true,
  },

  // -------------------------------------------------------------------- fares
  "nst-fares-hero-route-ahead": {
    name: "nst-fares-hero-route-ahead",
    alt: "View through a windscreen along a Sydney arterial road toward the city skyline",
    w: 2400,
    h: 1350,
    subject: "Fares page hero — route ahead",
    ready: true,
  },
  "nst-fares-distance-bands": {
    name: "nst-fares-distance-bands",
    alt: "Long motorway curving away toward distant suburbs seen from an overpass",
    w: 1200,
    h: 800,
    subject: "Fares — distance bands",
    ready: true,
  },
  "nst-fares-night-surcharge": {
    name: "nst-fares-night-surcharge",
    alt: "Sydney street at night lit by streetlights with a taxi passing",
    w: 1200,
    h: 800,
    subject: "Fares — night pricing",
    ready: true,
  },
  "nst-fares-airport-toll-gate": {
    name: "nst-fares-airport-toll-gate",
    alt: "Car approaching a boom gate at an airport pickup exit lane",
    w: 1200,
    h: 800,
    subject: "Fares — airport pickup toll",
    ready: true,
  },

  // -------------------------------------------------------------------- fleet
  "nst-fleet-hero-lineup": {
    name: "nst-fleet-hero-lineup",
    alt: "Sedan, premium sedan, seven seat van, accessible van and eleven seat van parked in a row",
    w: 2400,
    h: 1350,
    subject: "Fleet page hero — vehicle line-up",
    ready: true,
  },
  "nst-fleet-sedan": {
    name: "nst-fleet-sedan",
    alt: "Four door sedan taxi photographed from the front three-quarter angle",
    w: 900,
    h: 675,
    subject: "Fleet — sedan",
    ready: true,
  },
  "nst-fleet-premium-interior": {
    name: "nst-fleet-premium-interior",
    alt: "Interior of a premium sedan seen from the rear seat toward the dashboard",
    w: 900,
    h: 675,
    subject: "Fleet — premium interior",
    ready: true,
  },
  "nst-fleet-accessible-van": {
    name: "nst-fleet-accessible-van",
    alt: "High roof wheelchair accessible van seen from the rear three-quarter angle",
    w: 900,
    h: 675,
    subject: "Fleet — accessible van",
    ready: true,
  },

  // ------------------------------------------------------------------- social
  "nst-og-share-card": {
    name: "nst-og-share-card",
    alt: "Sydney harbour and skyline at golden hour with a taxi on the road below",
    w: 1200,
    h: 630,
    subject: "Open Graph share card",
    ready: true,
  },
} as const satisfies Record<string, SiteImageMeta>;

export type SiteImageName = keyof typeof SITE_IMAGES;

export function getSiteImage(name: SiteImageName): SiteImageMeta {
  return SITE_IMAGES[name];
}
