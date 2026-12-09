import hotelData from "@/content/seo/hotel-data.json";
import hotelExpansion from "@/content/seo/hotel-expansion.json";
import type { SiteImageName } from "@/content/images";

export interface Hotel {
  slug: string;
  name: string;
  searchName: string;
  area: string;
  street: string;
  suburb: string;
  postcode: string;
  sourceUrl: string;
  context: string;
  pickupNote: string;
  arrivalQuestion: string;
  arrivalAnswer: string;
  landmarks: string[];
  formerNames?: string[];
  photoKey?: string;
}

export const HOTELS_PATH = "/hotels";
export const HOTELS_RESEARCHED_ON = "2026-11-05";
export const HOTELS: Hotel[] = [...hotelData, ...hotelExpansion];

export const HOTEL_AREAS: { slug: string; name: string; image: SiteImageName; locationSlug: string }[] = [
  { slug: "cbd-harbour", name: "Sydney CBD, Circular Quay & The Rocks", image: "nst-home-cta-harbour-night", locationSlug: "sydney-cbd" },
  { slug: "darling-harbour", name: "Darling Harbour & Pyrmont", image: "nst-home-cta-harbour-night", locationSlug: "sydney-cbd" },
  { slug: "airport", name: "Sydney Airport, Mascot & Wolli Creek", image: "nst-hero-airport-kerbside-dawn", locationSlug: "mascot" },
  { slug: "parramatta", name: "Parramatta & Rosehill", image: "nst-corporate-hero-forecourt", locationSlug: "parramatta" },
  { slug: "olympic-park", name: "Sydney Olympic Park", image: "nst-corporate-hero-forecourt", locationSlug: "parramatta-western-sydney" },
  { slug: "north-shore", name: "North Sydney, Chatswood & North Ryde", image: "nst-home-cta-harbour-night", locationSlug: "north-sydney" },
  { slug: "beaches-east", name: "Bondi, Coogee & Double Bay", image: "nst-local-hero-suburban-street", locationSlug: "eastern-suburbs" },
  { slug: "central-inner-city", name: "Central, Surry Hills & Potts Point", image: "nst-corporate-hero-forecourt", locationSlug: "sydney-cbd" },
  { slug: "northern-beaches", name: "Manly & Brookvale", image: "nst-local-hero-suburban-street", locationSlug: "northern-beaches" },
  { slug: "hills", name: "The Hills District", image: "nst-local-hero-suburban-street", locationSlug: "rouse-hill" },
  { slug: "bayside", name: "Brighton-Le-Sands & Botany Bay", image: "nst-hero-airport-kerbside-dawn", locationSlug: "st-george" },
];

export function hotelPath(slug: string): string {
  return `${HOTELS_PATH}/${slug}`;
}

export function getHotel(slug: string): Hotel | undefined {
  return HOTELS.find((hotel) => hotel.slug === slug);
}

export function hotelAddress(hotel: Hotel): string {
  return `${hotel.street}, ${hotel.suburb} NSW ${hotel.postcode}`;
}

export function hotelArea(hotel: Hotel) {
  const area = HOTEL_AREAS.find((candidate) => candidate.slug === hotel.area);
  if (!area) throw new Error(`Unknown hotel area: ${hotel.area}`);
  return area;
}

export function hotelMetaTitle(hotel: Hotel): string {
  const title = `${hotel.searchName} Taxi & Airport Transfers`;
  return title.length <= 60 ? title : `${hotel.searchName} Airport Taxi`;
}

export function hotelMetaDescription(hotel: Hotel): string {
  return `Request a taxi to or from ${hotel.searchName}. Find the address, pickup advice and Sydney Airport transfers with a fare estimate.`;
}

export function hotelFaqs(hotel: Hotel) {
  return [
    { question: hotel.arrivalQuestion, answer: hotel.arrivalAnswer },
    {
      question: `How do I request a Sydney Airport transfer to ${hotel.searchName}?`,
      answer: `Choose your arrival terminal and ${hotelAddress(hotel)} as the hotel destination. Include your flight details and luggage needs. Dispatch confirms the booking once a driver is allocated; follow the collection instructions given for your terminal.`,
    },
    {
      question: `How much is a taxi from ${hotel.searchName} to Sydney Airport?`,
      answer: "Enter the exact hotel pickup address, T1 International or T2/T3 Domestic destination, date and time in the booking form for a trip-specific fare estimate. Traffic, route, vehicle requirements and applicable charges affect the trip; there is no fixed fare or journey time published for this hotel.",
    },
    {
      question: `Can I request a maxi taxi or child seat from ${hotel.searchName}?`,
      answer: "Tell us the number of travellers and bags, and choose the vehicle or child-seat option you need in the booking form. Availability and any special requirements must be confirmed by dispatch before travel.",
    },
  ];
}

/** Nearby alternatives link to distinct properties, including same-brand hotels. */
export function relatedHotels(hotel: Hotel): Hotel[] {
  // Take the next hotels after this one in the area, wrapping round, so every hotel is linked
  // from its neighbours. Always taking the first four left later hotels with no links to them.
  const area = HOTELS.filter((candidate) => candidate.area === hotel.area);
  const start = area.findIndex((candidate) => candidate.slug === hotel.slug);
  return Array.from({ length: Math.min(4, area.length - 1) }, (_, index) => area[(start + 1 + index) % area.length]);
}
