import { DESTINATION_ROWS } from "@/content/seo/destination-data";
import { COLLECTION_GUIDES, DESTINATION_COLLECTIONS, type DestinationCollectionSlug } from "@/content/seo/destination-collections";
import destinationExpansion from "@/content/seo/destination-expansion.json";
import { getLocationPage } from "@/content/seo/locations";

export const DESTINATIONS_PATH = "/destinations";

type LegacyCategorySlug = keyof typeof DESTINATION_ROWS;
type DestinationCategorySlug = LegacyCategorySlug | DestinationCollectionSlug;

export const DESTINATION_CATEGORIES = {
  ...DESTINATION_COLLECTIONS,
  "airports-cruises": {
    name: "Airports & Cruise Terminals",
    description: "Check the terminal in your travel documents and include your flight number or ship name, luggage and arrival time in your taxi request.",
  },
  attractions: {
    name: "Sydney Attractions",
    description: "Find a street-side pickup near Sydney landmarks, museums and waterfront precincts. Choose the entrance you will actually use before you book.",
  },
  beaches: {
    name: "Sydney Beaches",
    description: "Plan a taxi to the beach or from the end of a coastal walk. Give the road access point and tell dispatch if you are bringing bulky beach gear.",
  },
  "day-trips": {
    name: "Day Trips from Sydney",
    description: "Request longer rides from Sydney to the Blue Mountains, Hunter region, Illawarra and South Coast. Ask dispatch to confirm both legs in advance.",
  },
  events: {
    name: "Theatres & Event Venues",
    description: "Plan where to meet after a show, race, exhibition or conference. Check the venue’s event-day transport instructions before choosing a pickup.",
  },
  family: {
    name: "Family Attractions",
    description: "Plan transport to zoos, aquariums and parks. Include any child-seat requests, prams or extra bags when you ask about a vehicle.",
  },
  shopping: {
    name: "Shopping Centres",
    description: "Find a pickup near the part of the centre you are visiting. Give dispatch the entrance and allow time to reach it with shopping bags.",
  },
  stadiums: {
    name: "Stadiums & Sports Venues",
    description: "Check the event’s transport instructions and allow extra time to get out through the crowd to an agreed pickup point.",
  },
  "universities-hospitals": {
    name: "Universities & Hospitals",
    description: "Find the right campus, building or outpatient entrance before booking. Tell dispatch about mobility needs or extra time needed at pickup.",
  },
} satisfies Record<DestinationCategorySlug, { name: string; description: string }>;

interface DestinationDetails {
  title?: string;
  heading?: string;
  description?: string;
  relatedArea?: { slug: string; name: string };
  source?: { href: string; label: string };
  regional?: boolean;
}

const DESTINATION_DETAILS: Partial<Record<string, DestinationDetails>> = {
  "balmoral-beach": {
    relatedArea: { slug: "lower-north-shore", name: "Lower North Shore" },
    source: { href: "https://mosman.nsw.gov.au/recreation/beaches", label: "Mosman Council beach information" },
  },
  "australian-reptile-park": { regional: true },
  "bondi-beach": {
    title: "Bondi Beach Taxi Pickup & Drop-Off | Northern Silver Taxi",
    description: "Plan a taxi to Bondi Beach or a pickup near Bondi Pavilion on Campbell Parade. Check your coastal walk meeting point before requesting a return.",
    relatedArea: { slug: "bondi-beach", name: "Bondi Beach suburb" },
    source: {
      href: "https://www.bondipavilion.com.au/visit/plan_your_visit/transport_and_parking",
      label: "Bondi Pavilion’s transport guide",
    },
  },
  "chinatown-sydney": {
    heading: "Chinatown Sydney Taxi Pickups",
    description: "Request a taxi in Haymarket near Sydney Chinatown. Agree on a road pickup near Dixon Street and plan your hotel or airport ride.",
    source: {
      href: "https://www.cityofsydney.nsw.gov.au/improving-streets-public-spaces/revitalising-dixon-street-haymarket",
      label: "City of Sydney’s Dixon Street access information",
    },
  },
  "cockatoo-island": {
    title: "Taxi to the Cockatoo Island Ferry | Northern Silver Taxi",
    heading: "Taxi Connections for the Cockatoo Island Ferry",
    description: "Book a taxi to or from your ferry wharf for Cockatoo Island. Confirm your wharf and ferry time before arranging a ride.",
  },
  "freshwater-beach": {
    title: "Freshwater Beach Taxi & Airport Transfers | Northern Silver Taxi",
    heading: "Freshwater Beach Taxi & Airport Transfers",
    description: "Book a taxi to or from Freshwater Beach, NSW 2096. Plan a Kooloora Avenue pickup, a return trip to Manly or a transfer to Sydney Airport.",
    relatedArea: { slug: "northern-beaches", name: "Northern Beaches" },
    source: {
      href: "https://www.northernbeaches.nsw.gov.au/things-to-do/recreation-area/freshwater-beach",
      label: "Northern Beaches Council’s Freshwater Beach guide",
    },
  },
  "jamberoo-action-park": { regional: true },
  "panthers-stadium-penrith": {
    description: "Planning a taxi to Panthers Stadium in Penrith? Check the Helloworld Stadium opening update and confirm the venue on your match ticket before you book.",
    source: {
      href: "https://www.penrithpanthers.com.au/news/2026/10/09/club-statement-helloworld-stadium-completion/",
      label: "Penrith Panthers’ stadium opening update",
    },
  },
  "powerhouse-museum": {
    description: "Check the temporary closure of Powerhouse Ultimo and confirm your museum location before requesting a taxi to Powerhouse Parramatta or Castle Hill.",
    source: { href: "https://powerhouse.com.au/visit/ultimo", label: "Powerhouse Ultimo visitor information" },
  },
  "sydney-action-park": {
    source: { href: "https://sydneyactionpark.com.au/", label: "Sydney Action Park visitor information" },
  },
  "sydney-fish-market": {
    relatedArea: { slug: "glebe", name: "Glebe" },
    source: { href: "https://www.sydneyfishmarket.com.au/plan-your-visit/", label: "Sydney Fish Market visitor directions" },
  },
  "sydney-olympic-park-aquatic-centre": {
    description: "Plan a taxi pickup at Sydney Olympic Park Aquatic Centre. Book your ride and confirm access when nearby arenas have events.",
  },
  "symbio-wildlife-park": { regional: true },
  "university-of-wollongong": { regional: true },
  "westfield-bondi-junction": {
    heading: "Westfield Bondi Junction Taxi Pickups",
    description: "Find the Grosvenor Street taxi rank at Westfield Bondi Junction or book a pickup. Plan a local trip or a transfer to Sydney Airport.",
    relatedArea: { slug: "bondi-junction", name: "Bondi Junction" },
    source: {
      href: "https://www.westfield.com.au/bondijunction/services/getting-here",
      label: "Westfield Bondi Junction’s transport directions",
    },
  },
  "westfield-sydney": {
    description: "Find the Westfield Sydney taxi rank at 100 Market Street. Plan a CBD pickup near Pitt Street Mall and request a taxi with Northern Silver Taxi.",
    source: {
      href: "https://www.westfield.com.au/sydney/service/6DQRPGowlGSWQkACIyWGGc/getting-here",
      label: "Westfield Sydney’s transport directions",
    },
  },
  "win-stadium-wollongong": { regional: true },
};

export interface DestinationGuide {
  slug: string;
  name: string;
  locality: string;
  category: DestinationCategorySlug;
  pickup: string;
  title: string;
  heading: string;
  description: string;
  regional: boolean;
  relatedArea?: DestinationDetails["relatedArea"];
  source?: DestinationDetails["source"];
  photoKey?: string;
  meetingPoint?: string;
  returnAdvice?: string;
  relatedGuides?: string[];
  /** Neighbouring guides from the same category, so every guide is linked from several others. */
  categoryGuides?: string[];
  collection?: DestinationCollectionSlug;
}

export const DESTINATION_CATEGORY_SLUGS = Object.keys(DESTINATION_CATEGORIES) as DestinationCategorySlug[];

/** The suburb or region guide whose slug matches a destination's locality, when one exists. */
function localityArea(locality: string): DestinationDetails["relatedArea"] {
  const area = getLocationPage(locality.toLowerCase().replaceAll(" ", "-"));
  return area && { slug: area.slug, name: area.name };
}

const existingGuides: DestinationGuide[] = (Object.keys(DESTINATION_ROWS) as LegacyCategorySlug[]).flatMap((category) =>
  DESTINATION_ROWS[category].map(([slug, name, locality, pickup]) => {
    const details = DESTINATION_DETAILS[slug];
    const destination = name === locality ? name : `${name} in ${locality}`;
    const regional = details?.regional ?? category === "day-trips";
    const heading = regional ? `Taxi Requests from Sydney to ${name}` : `${name} Taxi Pickup Guide`;
    const description = regional
      ? `Request a taxi from Sydney to ${name}. Ask dispatch to confirm availability for your pickup and return before you travel.`
      : `Plan a taxi pickup for ${destination}. Check where to meet your driver and request a ride or return trip with Northern Silver Taxi.`;

    return {
      slug,
      name,
      locality,
      category,
      pickup,
      title: details?.title ?? `${name} Taxi | Northern Silver Taxi`,
      heading: details?.heading ?? heading,
      description: details?.description ?? description,
      regional,
      relatedArea: details?.relatedArea ?? localityArea(locality),
      source: details?.source,
      photoKey: slug === "balmoral-beach" || slug === "sydney-fish-market" ? slug : undefined,
    };
  }),
);

const additionalGuides = destinationExpansion.map((guide): DestinationGuide => {
  const category = getDestinationCategory(guide.category);
  const area = getLocationPage(guide.locationSlug);
  if (!category || !area) throw new Error(`Invalid destination category or location: ${guide.slug}`);
  const bridgeMuseum = guide.slug === "sydney-harbour-bridge-pylon-lookout";
  const island = guide.slug === "fort-denison";
  const regional = category === "day-trips";
  const searchName = bridgeMuseum ? "BridgeMuseum (Pylon Lookout)" : guide.name;
  return {
    ...guide,
    category,
    regional,
    title: island ? "Fort Denison Wharf Transfers | Northern Silver Taxi" : `${searchName} Taxi | Northern Silver Taxi`,
    heading: island ? "Fort Denison Mainland Wharf Transfers" : `${searchName} Taxi Pickup Guide`,
    description: island
      ? "Check Fort Denison’s visitor closure and plan a taxi to the mainland wharf named by your boat operator."
      : `Plan a taxi for ${searchName}. Find the meeting point, check venue access and arrange your ride from ${guide.locality}.`,
    relatedArea: { slug: area.slug, name: area.name },
    source: { href: guide.sourceUrl, label: "Official visitor directions and access" },
    photoKey: guide.slug,
  };
});

const previousGuides = [...existingGuides, ...additionalGuides];
const previousSlugs = new Set(previousGuides.map(({ slug }) => slug));

const allGuides: DestinationGuide[] = [
  ...previousGuides,
  ...COLLECTION_GUIDES.filter(({ slug }) => !previousSlugs.has(slug)).map((guide) => {
    const name = guide.searchName ?? guide.name;
    const title = guide.category === "day-trips" ? `Taxi from Sydney to ${name}` : `${name} Taxi & Pickup Guide`;
    return {
      ...guide,
      collection: guide.category,
      heading: title,
      title: title.length <= 38 ? `${title} | Northern Silver Taxi` : title,
      description: guide.regional
        ? `Plan a taxi from Sydney to ${guide.name}. Check where to meet and confirm your return with Northern Silver Taxi before you travel.`
        : `Plan a taxi to ${guide.name}. Check the entrance and street pickup advice for ${guide.locality} with Northern Silver Taxi.`,
      returnAdvice: DESTINATION_COLLECTIONS[guide.category].tip,
      relatedArea: localityArea(guide.locality),
      source: { href: guide.sourceUrl, label: "Check directions and visitor information" },
      relatedGuides: guide.related,
    };
  }),
];

const NEARBY_GUIDE_LIMIT = 6;
const CATEGORY_GUIDE_LIMIT = 4;

/**
 * Internal links between guides. `relatedGuides` lists guides in the same locality or
 * suburb area. `categoryGuides` lists the neighbours on either side in the category, which
 * guarantees every guide is linked from other guides and not only from its category page.
 */
export const DESTINATION_GUIDES: DestinationGuide[] = allGuides.map((guide) => {
  const others = allGuides.filter((other) => other.slug !== guide.slug);
  const nearby = [...new Set([
    ...(guide.relatedGuides ?? []),
    ...others.filter((other) => other.locality === guide.locality).map(({ slug }) => slug),
    ...others
      .filter((other) => guide.relatedArea && other.relatedArea?.slug === guide.relatedArea.slug)
      .map(({ slug }) => slug),
  ])].slice(0, NEARBY_GUIDE_LIMIT);

  const peers = allGuides.filter((other) => other.category === guide.category);
  const position = peers.indexOf(guide);
  const neighbours = [1, -1, 2, -2].map((offset) => peers[(position + offset + peers.length) % peers.length].slug);
  const categoryGuides = [...new Set(neighbours)]
    .filter((slug) => slug !== guide.slug && !nearby.includes(slug))
    .slice(0, CATEGORY_GUIDE_LIMIT);

  return { ...guide, relatedGuides: nearby, categoryGuides };
});

/** Guides for a suburb area or locality, rotated by `offset` so sibling pages link to different guides. */
export function destinationGuidesNear(areaSlugs: string[], locality: string, offset = 0, limit = 6) {
  const matches = DESTINATION_GUIDES.filter(
    (guide) => guide.locality === locality || (guide.relatedArea && areaSlugs.includes(guide.relatedArea.slug)),
  );
  if (matches.length <= limit) return matches;
  const start = (offset * limit) % matches.length;
  return Array.from({ length: limit }, (_, index) => matches[(start + index) % matches.length]);
}

export function destinationPath(slug: string) {
  return `${DESTINATIONS_PATH}/${slug}`;
}

export function destinationCategoryPath(slug: string) {
  return `${DESTINATIONS_PATH}/category/${slug}`;
}

export function getDestinationCategory(slug: string) {
  return DESTINATION_CATEGORY_SLUGS.find((category) => category === slug);
}

export function getDestinationGuide(slug: string) {
  return DESTINATION_GUIDES.find((guide) => guide.slug === slug);
}
