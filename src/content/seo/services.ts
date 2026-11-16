import type { BookingPreset } from "@/components/marketing/booking-widget-section";
import type { SiteImageName } from "@/content/images";
import {
  describeTrip,
  getLocationPage,
  locationPath,
  type TripFigures,
} from "@/content/seo/locations";
import wsiDistances from "@/content/seo/wsi-distances.json";
import { AIRPORTS } from "../../../functions/src/airports";

// Copy for the service landing pages.
//
// Everything here must stay true to what the booking flow actually supports and
// to the "booking service provider, not the vehicle operator" framing used across
// the site. No testimonials, ratings, availability guarantees, or invented stats.

export interface ServiceSection {
  id: string;
  eyebrow: string;
  title: string;
  body: string[];
  bullets?: string[];
  image: SiteImageName;
}

export interface RelatedLink {
  href: string;
  label: string;
}

export interface ServiceFaq {
  question: string;
  answer: string;
}

export interface ServiceTripRow extends TripFigures {
  label: string;
  href?: string;
}

export interface ServiceTripTable {
  eyebrow: string;
  title: string;
  description: string;
  rows: ServiceTripRow[];
  note: string;
}

export interface ServicePageContent {
  slug: string;
  metaTitle: string;
  metaDescription: string;
  /** Short label for breadcrumbs and cross-links. */
  navLabel: string;
  heroImage: SiteImageName;
  heroEyebrow: string;
  h1: string;
  heroDescription: string;
  heroPoints: string[];
  /** Applied to the embedded booking widget so the page's intent carries through. */
  preset?: BookingPreset;
  sections: ServiceSection[];
  bookingHeading: string;
  bookingDescription: string;
  ctaTitle: string;
  ctaDescription: string;
  related: RelatedLink[];
  /** Measured trip times, shown as a table after the sections. */
  trips?: ServiceTripTable;
  faqs?: ServiceFaq[];
  /** Page-level JSON-LD (breadcrumbs, TaxiService for this area, FAQPage when faqs are set). */
  structuredData?: { areaName: string; areaServed: object };
}

const DISPATCH_NOTE =
  "Northern Silver Taxi Sydney is a booking and dispatch service. You send the request here or by phone, we arrange a licensed driver, and the driver provides the ride.";

export const airportTaxi: ServicePageContent = {
  slug: "/services/airport-taxi-sydney",
  navLabel: "Airport taxi",
  metaTitle: "Sydney Airport Taxi Transfers | Northern Silver Taxi Sydney",
  metaDescription:
    "Book a Sydney Airport taxi for T1 International, T2 or T3 Domestic. Add your flight number and terminal, send the request online or call 1300 046 956.",
  heroImage: "nst-airport-hero-t1-departures",
  heroEyebrow: "Airport trips",
  h1: "Sydney Airport Taxi & Transfers — T1, T2 & T3",
  heroDescription:
    "Request a taxi to or from Sydney Airport with your terminal and flight number attached to the booking, so the pickup details reach the driver with the job.",
  heroPoints: [
    "T1 International, T2 and T3 Domestic",
    "Flight number captured on the booking",
    "Fare estimate on confirmation",
  ],
  preset: { airportDirection: "pickup" },
  sections: [
    {
      id: "terminals",
      eyebrow: "Terminals",
      title: "Pickups and drop-offs at every Sydney Airport terminal",
      body: [
        "The booking form has a dedicated airport panel. Choose whether the airport is your pickup or your drop-off, then pick the terminal — T1 International on Departure Plaza, T2 Domestic on Ross Smith Avenue, or T3 Domestic on Qantas Drive.",
        "Selecting the terminal fills in the address for you, so the driver receives the specific terminal rather than a general airport pin. You can still adjust the other end of the trip to any Sydney address.",
      ],
      bullets: [
        "T1 International — Departure Plaza, Mascot NSW 2020",
        "T2 Domestic — Ross Smith Ave, Mascot NSW 2020",
        "T3 Domestic (Qantas) — Qantas Dr, Mascot NSW 2020",
      ],
      image: "nst-airport-domestic-kerb",
    },
    {
      id: "flight-details",
      eyebrow: "Arrivals",
      title: "Add your flight number so the pickup detail travels with the job",
      body: [
        "When the airport is your pickup, the form asks for a flight number. Adding it, along with a note about where you will wait, gives dispatch and the driver the context they need for an arrival.",
        "For an arrival, allow time to clear the aircraft, immigration and baggage before your pickup time. If your plans change after you have submitted the request, call us so the booking can be updated.",
      ],
      bullets: [
        "Flight number field on airport pickups",
        "Driver notes field for a meeting point or kerbside bay",
        "Call to change a booking after it has been sent",
      ],
      image: "nst-airport-arrivals-waiting",
    },
    {
      id: "luggage",
      eyebrow: "Luggage & vehicles",
      title: "Pick a vehicle that fits the bags as well as the passengers",
      body: [
        "Airport trips are usually the ones where luggage decides the vehicle. The form takes a passenger count from 1 to 11 and a luggage count from 0 to 7, and the vehicle list narrows as the passenger count rises.",
        "A sedan suits up to 4 passengers with light bags. A maxi covers up to 7. For larger groups the 11 seater is the option that remains available. Wheelchair-accessible vehicles and baby seats are requested the same way.",
      ],
      bullets: [
        "Sedan and Premium — up to 4 passengers",
        "Maxi — up to 7 passengers",
        "11 seater — larger groups and extra luggage",
      ],
      image: "nst-airport-boot-loading",
    },
    {
      id: "airport-fares",
      eyebrow: "Airport fares",
      title: "What is included in an airport fare estimate",
      body: [
        "Airport trips use their own minimum fares, which are higher than the standard Sydney minimum, and an airport pickup toll is added when the airport is where you are collected. The estimate shown on confirmation includes both. The same rules apply to Western Sydney Airport trips.",
        "The estimate does not cover road tolls, airport or car park access charges, waiting time, or cleaning fees. Those may be charged by the driver or operator.",
      ],
      image: "nst-fares-airport-toll-gate",
    },
  ],
  bookingHeading: "Request a Sydney Airport taxi",
  bookingDescription:
    "Choose your terminal, add your flight number, and send the request.",
  ctaTitle: "Flying soon?",
  ctaDescription:
    "Send an airport booking request online, or call and we can take the terminal and flight details over the phone.",
  related: [
    { href: "/services/western-sydney-airport-taxi", label: "Western Sydney Airport (WSI) transfers" },
    { href: "/services/maxi-taxi-sydney", label: "Maxi taxi for groups and luggage" },
    { href: "/services/baby-seat-taxi-sydney", label: "Airport trips with a baby seat" },
    { href: "/fares", label: "How fares are calculated" },
  ],
  faqs: [
    { question: "How do I book a taxi from Sydney Airport?", answer: "Choose airport pickup, Sydney Airport and your arrival terminal: T1 International, T2 Domestic or T3 Domestic. Add your flight number, pickup time, passenger count and luggage. Dispatch confirms the booking and pickup arrangements subject to availability." },
    { question: "Can I book a maxi taxi for Sydney Airport?", answer: "Yes. Request Maxi for up to seven passengers, or an 11 seater for a larger group. Record the luggage count and any oversized items. Seats alone do not guarantee bag capacity; dispatch confirms the suitable vehicle." },
    { question: "Is a pre-booked airport pickup the same as joining the taxi rank?", answer: "No. A pre-booked trip needs the meeting arrangements confirmed with dispatch. Follow current airport signs and the agreed collection instructions. Do not assume the terminal address is permission for a driver to stop at any kerb." },
    { question: "When do I see the airport taxi fare estimate?", answer: "An estimated fare range appears on the confirmation page after you submit the request. The estimate includes the configured airport minimum fare and pickup toll when applicable. Road tolls, parking access and waiting may be additional; call to discuss pricing before sending if needed." },
  ],
};

// ---------------------------------------------------------- Western Sydney Airport

const WSI = AIRPORTS["western-sydney"];
const WSI_ROUTES: Record<string, { label: string } & TripFigures> = wsiDistances.routes;

/** Measured trip from one of the origins in wsi-distances.json to the WSI terminal. */
function wsiTrip(slug: string): TripFigures {
  const trip = WSI_ROUTES[slug];
  if (!trip) {
    throw new Error(`No measured Western Sydney Airport trip from "${slug}"`);
  }
  return trip;
}

/** Rows link to the origin's own page where one exists. */
function wsiTripHref(slug: string): string | undefined {
  if (slug === "sydney-airport") {
    return airportTaxi.slug;
  }
  return getLocationPage(slug) ? locationPath(slug) : undefined;
}

const WSI_MEASURED_ON = new Intl.DateTimeFormat("en-AU", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
}).format(new Date(`${wsiDistances.measuredOn}T00:00:00Z`));

export const westernSydneyAirportTaxi: ServicePageContent = {
  slug: "/services/western-sydney-airport-taxi",
  navLabel: "Western Sydney Airport taxi",
  metaTitle: "Western Sydney Airport Taxi (WSI) | Northern Silver Taxi",
  metaDescription:
    "Book a taxi to or from Western Sydney International Airport (WSI) at 40 Nancy Drive, Luddenham. Add your flight number and see a fare estimate first.",
  heroImage: "nst-hero-airport-kerbside-dawn",
  heroEyebrow: "Western Sydney International Airport",
  h1: "Western Sydney Airport Taxi & Transfers (WSI)",
  heroDescription:
    "Request a taxi to or from Western Sydney International Airport at Luddenham. Choose the airport in the booking form and the terminal address fills itself in, with your flight number attached to the job.",
  heroPoints: [
    "One terminal at 40 Nancy Drive, Luddenham",
    "Flight number captured on the booking",
    "Fare estimate after you send",
  ],
  preset: { airportDirection: "pickup", airport: "western-sydney" },
  sections: [
    {
      id: "terminal",
      eyebrow: "The terminal",
      title: "One terminal for domestic and international flights",
      body: [
        "Western Sydney International (Nancy-Bird Walton) Airport has a single passenger terminal that handles both domestic and international flights, so there is no terminal to choose — only whether the airport is your pickup or your drop-off.",
        "Open the airport panel on the booking form, pick Western Sydney Airport, and the terminal address at 40 Nancy Drive, Luddenham fills in for you. Drop-offs use the Departures kerb and pickups use the airport's dedicated pick-up area, following the signs for Arrivals.",
      ],
      bullets: [
        "Western Sydney International Airport, 40 Nancy Drive, Luddenham NSW 2745",
        "Airport code WSI",
        "Airport pickup or drop-off, chosen in the airport panel",
      ],
      image: "nst-airport-domestic-kerb",
    },
    {
      id: "roads",
      eyebrow: "Getting there",
      title: "The M12 Motorway and the roads into Luddenham",
      body: [
        "The main road link is the toll-free M12 Motorway, which runs between the M7 at Cecil Hills and The Northern Road at Luddenham. Trips from Penrith usually come in along The Northern Road, while trips from Liverpool, Parramatta and the city usually join the M12 from the M7.",
        "Routes from further east may use tolled motorways such as the M4, M5 or M7. The booking form calculates the route for your exact addresses, and road tolls are not part of the fare estimate.",
      ],
      bullets: [
        "Toll-free M12 Motorway to the airport",
        "The Northern Road from Penrith and the north-west",
        "Road tolls on the wider route are not included in the estimate",
      ],
      image: "nst-local-multistop-route",
    },
    {
      id: "flights",
      eyebrow: "Flights",
      title: "Add your flight number for an airport pickup",
      body: [
        "Passenger flights at Western Sydney Airport are scheduled to start on 25 October 2026. Booking requests can be sent up to 90 days ahead, so a transfer for a later flight can be requested now.",
        "When the airport is your pickup, the form asks for a flight number. Add it with a note about where you will wait so the detail reaches dispatch and the driver with the job. If your flight or plans change after you have sent the request, call us so the booking can be updated.",
      ],
      bullets: [
        "Flight number field on airport pickups",
        "Driver notes for a meeting point",
        "Call to change a booking after it has been sent",
      ],
      image: "nst-airport-arrivals-waiting",
    },
    {
      id: "luggage",
      eyebrow: "Luggage & groups",
      title: "Room for the bags on a longer airport run",
      body: [
        "Western Sydney Airport trips are often longer drives with a full load of luggage, so set the passenger and luggage counts before choosing a vehicle. The form takes 1 to 11 passengers and 0 to 7 bags, and narrows the vehicle list to the ones that fit.",
        "A sedan suits up to 4 passengers with light bags, a maxi takes up to 7, and the 11 seater covers larger groups. Baby seats and wheelchair-accessible vehicles are requested on the same form.",
      ],
      bullets: [
        "Sedan and Premium — up to 4 passengers",
        "Maxi — up to 7 passengers",
        "11 seater — larger groups and extra luggage",
      ],
      image: "nst-airport-boot-loading",
    },
    {
      id: "fares",
      eyebrow: "Airport fares",
      title: "Western Sydney Airport fares work like Sydney Airport fares",
      body: [
        "Trips to and from Western Sydney Airport use the same airport minimum fares as Sydney Airport, and the same airport pickup toll is added when the airport is where you are collected. The estimate you see before sending the request already includes both.",
        "The estimate does not cover road tolls, airport or car park access charges, waiting time, or cleaning fees. Those may be charged by the driver or operator.",
      ],
      image: "nst-fares-airport-toll-gate",
    },
  ],
  trips: {
    eyebrow: "Trip times",
    title: "Typical taxi trips to Western Sydney Airport",
    description:
      "Measured by road on a weekday, late morning and in the 8am peak. Your route, the time of day and traffic will change it — the booking form calculates your actual trip.",
    rows: Object.entries(WSI_ROUTES).map(([slug, trip]) => ({
      ...trip,
      href: wsiTripHref(slug),
    })),
    note: `Road distance to the Western Sydney International Airport terminal at 40 Nancy Drive, Luddenham, from each suburb's centre, St Marys and Parramatta stations, Town Hall station in the CBD, and Sydney Airport T1. Measured with Google Maps on ${WSI_MEASURED_ON}.`,
  },
  faqs: [
    {
      question: "How far is Western Sydney Airport from the Sydney CBD?",
      answer: `From Town Hall in the CBD it is ${describeTrip(wsiTrip("sydney-cbd"))}. From Parramatta station it is ${describeTrip(wsiTrip("parramatta"))}.`,
    },
    {
      question: "How long is a taxi from Penrith to Western Sydney Airport?",
      answer: `From central Penrith it is ${describeTrip(wsiTrip("penrith"))}. From Liverpool it is ${describeTrip(wsiTrip("liverpool"))}, and from Campbelltown ${describeTrip(wsiTrip("campbelltown"))}.`,
    },
    {
      question: "Can I book a taxi between Sydney Airport and Western Sydney Airport?",
      answer: `Yes. Set one airport in the airport panel and enter the other as the other end of the trip — "Western Sydney Airport (WSI)" and "Sydney Airport" both appear as address suggestions. From Sydney Airport T1 it is ${describeTrip(wsiTrip("sydney-airport"))}. The airport pickup minimum and pickup toll apply because the trip starts at an airport.`,
    },
    {
      question: "Is the M12 Motorway tolled?",
      answer:
        "No. The M12 Motorway between the M7 at Cecil Hills and The Northern Road at Luddenham is toll-free. Routes from further east may still use tolled roads such as the M4, M5 or M7, and road tolls are not included in the fare estimate.",
    },
    {
      question: "When do passenger flights start at Western Sydney Airport?",
      answer:
        "Passenger flights are scheduled to start on 25 October 2026. You can send a booking request up to 90 days ahead, so you can request your transfer as soon as you have your flight.",
    },
    {
      question: "Where will the driver pick me up at Western Sydney Airport?",
      answer:
        "At the terminal's designated pick-up area — follow the airport signs for Arrivals. Add your flight number and a note about where you will wait, and call us if your flight is delayed or your plans change.",
    },
  ],
  structuredData: {
    areaName: "Western Sydney Airport",
    areaServed: {
      "@type": "Airport",
      name: "Western Sydney International (Nancy-Bird Walton) Airport",
      iataCode: "WSI",
      icaoCode: "YSWS",
      address: {
        "@type": "PostalAddress",
        streetAddress: "40 Nancy Drive",
        addressLocality: "Luddenham",
        addressRegion: "NSW",
        postalCode: "2745",
        addressCountry: "AU",
      },
      geo: { "@type": "GeoCoordinates", latitude: WSI.lat, longitude: WSI.lng },
    },
  },
  bookingHeading: "Request a Western Sydney Airport taxi",
  bookingDescription:
    "Choose Western Sydney Airport in the airport panel, add your flight number, and send the request.",
  ctaTitle: "Flying from Western Sydney?",
  ctaDescription:
    "Send a Western Sydney Airport booking request online, or call and we can take the flight details over the phone.",
  related: [
    { href: airportTaxi.slug, label: "Sydney Airport transfers (T1, T2, T3)" },
    { href: "/services/maxi-taxi-sydney", label: "Maxi taxi for groups and luggage" },
    { href: "/services/baby-seat-taxi-sydney", label: "Airport trips with a baby seat" },
    { href: locationPath("penrith"), label: "Taxis in Penrith" },
    { href: locationPath("liverpool"), label: "Taxis in Liverpool" },
    { href: "/fares", label: "How fares are calculated" },
  ],
};

export const maxiTaxi: ServicePageContent = {
  slug: "/services/maxi-taxi-sydney",
  navLabel: "Maxi taxi",
  metaTitle: "Maxi Taxi Sydney | 7 & 11 Seats | Northern Silver Taxi",
  metaDescription:
    "Book a maxi taxi in Sydney for groups and luggage. Request a 7 seater maxi cab or an 11 seater, send your request online, or call to discuss your trip.",
  heroImage: "nst-maxi-hero-van-exterior",
  heroEyebrow: "Groups & luggage",
  h1: "Maxi Taxi Sydney — 7 & 11 Seater Maxi Cabs",
  heroDescription:
    "Request a larger vehicle for a group, a family, or a trip with more luggage than a sedan will take — up to 11 seats across the Sydney metro area.",
  heroPoints: ["7 seater maxi", "11 seater for larger groups", "Luggage count on the booking"],
  preset: { vehicle: "Maxi" },
  sections: [
    {
      id: "seven-seater",
      eyebrow: "7 seater",
      title: "The maxi covers groups of up to seven",
      body: [
        "The Maxi option in the booking form is for up to 7 passengers. It is the usual choice for a family with bags, a group heading to the airport together, or a night out where splitting across two sedans does not make sense.",
        "Set the passenger count first. Vehicles that cannot take the number of people you entered are shown as unavailable, so the option you pick always fits the group.",
      ],
      bullets: [
        "Up to 7 passengers in a maxi",
        "Luggage count from 0 to 7 on the same form",
        "Vehicle options filter by passenger count",
      ],
      image: "nst-maxi-interior-seating",
    },
    {
      id: "eleven-seater",
      eyebrow: "11 seater",
      title: "Larger parties can request an 11 seater",
      body: [
        "For 8 or more passengers the 11 seater is the vehicle the form keeps available. It is a request rather than a guaranteed allocation — availability for the larger vehicles is confirmed by dispatch after the booking is sent.",
        "If your group size is uncertain, book for the number you expect and add a note. Changing a submitted booking is a phone call.",
      ],
      bullets: [
        "11 seater available for 8 or more passengers",
        "Availability confirmed by dispatch",
        "Notes field for anything the driver should know",
      ],
      image: "nst-maxi-eleven-seater-rear",
    },
    {
      id: "group-luggage",
      eyebrow: "Luggage",
      title: "Room for the bags, not just the seats",
      body: [
        "A group of six with six suitcases needs more than six seats. The luggage count sits alongside the passenger count on the booking form so the vehicle is matched to both.",
        "For airport runs with a full set of checked bags, or a trip where someone is carrying sports gear or an instrument, put the detail in the notes field and choose the larger vehicle.",
      ],
      image: "nst-maxi-group-luggage",
    },
    {
      id: "maxi-airport",
      eyebrow: "Airport",
      title: "Maxi taxis for Sydney Airport",
      body: [
        "For a group airport transfer, plan for passengers and luggage together. Use the airport panel to set your terminal and flight number, then choose Maxi or 11 seater as the vehicle.",
        "Airport minimum fares and the airport pickup toll apply to maxi bookings in the same way as any other vehicle, and are included in the estimate shown on confirmation.",
      ],
      image: "nst-airport-boot-loading",
    },
  ],
  bookingHeading: "Request a maxi taxi in Sydney",
  bookingDescription:
    "Set your passenger and luggage counts, choose Maxi or 11 seater, and send the request.",
  ctaTitle: "Travelling as a group?",
  ctaDescription:
    "Send a maxi taxi booking request online, or call so we can talk through the group size and luggage.",
  related: [
    { href: "/services/airport-taxi-sydney", label: "Sydney Airport transfers" },
    { href: "/fleet", label: "Vehicle types and capacities" },
    { href: "/fares", label: "How fares are calculated" },
  ],
  faqs: [
    { question: "How many seats are in a maxi taxi?", answer: "Our Maxi booking option accommodates up to seven passengers. For eight to eleven passengers, request an 11 seater. Include children and every travelling companion in the passenger count. Dispatch confirms vehicle availability after submission." },
    { question: "Can I book a maxi taxi to or from Sydney Airport?", answer: "Yes. Select Sydney Airport and T1, T2 or T3, then choose Maxi or 11 seater. Add the flight number for an arrival and provide the number of bags. A terminal pickup still requires agreed meeting arrangements with dispatch." },
    { question: "Can nine passengers travel in one taxi?", answer: "For nine passengers, choose the 11 seater rather than the seven-passenger Maxi. Enter nine as the passenger count and list all luggage and oversized equipment so dispatch can confirm a suitable vehicle." },
    { question: "How much does a maxi taxi in Sydney cost?", answer: "The route, vehicle, pickup time and requested extras affect the price. A fare estimate range is shown after the request is sent. Tolls, airport parking and waiting may be charged separately. Call to discuss your group and route before booking if needed." },
  ],
};

export const wheelchairTaxi: ServicePageContent = {
  slug: "/services/wheelchair-accessible-taxi-sydney",
  navLabel: "Wheelchair accessible",
  metaTitle:
    "Wheelchair Accessible Taxi Sydney | Northern Silver Taxi",
  metaDescription:
    "Request a wheelchair accessible taxi in Sydney. Step-free, ramp-equipped vehicles requested through the booking form or by phone, with availability confirmed by dispatch.",
  heroImage: "nst-wav-hero-ramp-deployed",
  heroEyebrow: "Accessible travel",
  h1: "Wheelchair Accessible Taxi Sydney",
  heroDescription:
    "Request a step-free, ramp-equipped vehicle for passengers who travel seated in a wheelchair, across the Sydney metropolitan area.",
  heroPoints: [
    "Ramp-equipped vehicles",
    "Requested on the booking form",
    "Availability confirmed by dispatch",
  ],
  preset: { vehicle: "Wheelchair accessible taxi" },
  sections: [
    {
      id: "requesting",
      eyebrow: "How to request one",
      title: "Choose the wheelchair accessible vehicle when you book",
      body: [
        "Wheelchair accessible taxi is one of the vehicle options in the booking form, and there is a shortcut on the home page that selects it for you. Pick it, enter the trip as normal, and send the request.",
        "Accessible vehicles are a smaller part of any Sydney fleet, so this option is a request rather than an immediate allocation — dispatch confirms availability after the booking is received. Booking further ahead gives more room to arrange one.",
      ],
      bullets: [
        "Selectable as a vehicle type on the booking form",
        "Availability confirmed by dispatch, not guaranteed at submission",
        "Advance bookings can be made up to 90 days ahead",
      ],
      image: "nst-wav-interior-restraints",
    },
    {
      id: "access",
      eyebrow: "Getting in and out",
      title: "Step-free access at both ends of the trip",
      body: [
        "Ramp-equipped vehicles load from the rear or side and are designed so a passenger can stay seated in their wheelchair for the journey, with the chair secured before the vehicle moves.",
        "Kerbside conditions matter as much as the vehicle. If the pickup or drop-off has steps, a steep driveway, a narrow gate or restricted parking, put that in the notes field so the driver knows before arriving.",
      ],
      bullets: [
        "Notes field for access details at either end",
        "Mention the wheelchair type and dimensions if it is oversized",
        "Call if the trip is time-critical, such as a medical appointment",
      ],
      image: "nst-wav-kerbside-approach",
    },
    {
      id: "travelling-together",
      eyebrow: "Companions",
      title: "Travelling with companions or carers",
      body: [
        "Set the passenger count to include everyone travelling, not just the wheelchair user, so the vehicle is matched to the whole party. Add luggage and any mobility equipment to the counts as well.",
        DISPATCH_NOTE,
      ],
      image: "nst-service-wheelchair-ramp",
    },
  ],
  bookingHeading: "Request a wheelchair accessible taxi",
  bookingDescription:
    "The wheelchair accessible vehicle is pre-selected. Add your trip, passengers and any access notes, then send the request.",
  ctaTitle: "Need an accessible vehicle?",
  ctaDescription:
    "Send the request online with your access notes, or call and we can take the details and check what can be arranged.",
  related: [
    { href: "/services/pre-booked-corporate-taxi-sydney", label: "Booking ahead of time" },
    { href: "/fleet", label: "Vehicle types and capacities" },
    { href: "/faqs", label: "Booking questions" },
  ],
};

export const babySeatTaxi: ServicePageContent = {
  slug: "/services/baby-seat-taxi-sydney",
  navLabel: "Baby seat taxi",
  metaTitle: "Baby Seat Taxi Sydney | Northern Silver Taxi Sydney",
  metaDescription:
    "Request a Sydney taxi with a baby seat. Add a child restraint to your booking online or by phone, for airport transfers and everyday trips across Sydney.",
  heroImage: "nst-babyseat-hero-installed",
  heroEyebrow: "Family travel",
  h1: "Baby Seat Taxi Sydney",
  heroDescription:
    "Add a baby seat to your booking request so a child restraint is arranged with the vehicle, for airport runs and everyday trips alike.",
  heroPoints: [
    "Baby seat requested on the booking",
    "Works with airport bookings",
    "Surcharge shown in the estimate",
  ],
  preset: { babySeat: true },
  sections: [
    {
      id: "add-a-seat",
      eyebrow: "Adding a seat",
      title: "Request the baby seat as part of the booking",
      body: [
        "Baby seat is a switch on the booking form, next to the passenger count, and there is a shortcut on the home page that turns it on for you. Turning it on flags the requirement with the job so it reaches dispatch and the driver.",
        "A baby seat surcharge is added to the fare estimate when the option is selected, so the figure you see on confirmation already reflects it.",
      ],
      bullets: [
        "Switch on the booking form and a home page shortcut",
        "Surcharge included in the fare estimate",
        "Add the age of the child in the notes so the right restraint is arranged",
      ],
      image: "nst-babyseat-restraint-detail",
    },
    {
      id: "family-airport",
      eyebrow: "Airport trips",
      title: "Family airport transfers with a restraint fitted",
      body: [
        "Airport bookings take the baby seat option alongside the terminal and flight number, so one request covers the whole trip. Travelling with a pram, a capsule and checked bags usually means choosing a larger vehicle.",
        "Set the passenger and luggage counts to include everything you are bringing, and note the pram in the driver notes so there are no surprises at the kerb.",
      ],
      bullets: [
        "Combine a baby seat with an airport pickup or drop-off",
        "Count the pram in your luggage total",
        "Choose a maxi when the bags will not fit a sedan",
      ],
      image: "nst-babyseat-family-departure",
    },
    {
      id: "plan-ahead",
      eyebrow: "Timing",
      title: "Request it early where you can",
      body: [
        "A baby seat is an extra that has to be arranged with the vehicle, so a booking made in advance gives more room to organise one than a request for an immediate pickup.",
        "Bookings can be placed up to 90 days ahead. If your trip is time-sensitive, calling is the fastest way to confirm what can be arranged.",
      ],
      image: "nst-corporate-early-departure",
    },
  ],
  bookingHeading: "Request a taxi with a baby seat",
  bookingDescription:
    "The baby seat option is already switched on. Add your trip and passenger details, then send the request.",
  ctaTitle: "Travelling with a child?",
  ctaDescription:
    "Send the booking request with a baby seat attached, or call us and we can take the details over the phone.",
  related: [
    { href: "/services/airport-taxi-sydney", label: "Sydney Airport transfers" },
    { href: "/services/maxi-taxi-sydney", label: "Maxi taxi for prams and luggage" },
    { href: "/fares", label: "How fares are calculated" },
  ],
};

export const localTaxi: ServicePageContent = {
  slug: "/services/local-taxi-sydney",
  navLabel: "Local taxi",
  metaTitle: "Local Taxi Sydney | Northern Silver Taxi Sydney",
  metaDescription:
    "Book a local taxi in Sydney for everyday point-to-point trips — home, work, appointments and nights out — with a clear fare estimate for every request.",
  heroImage: "nst-local-hero-suburban-street",
  heroEyebrow: "Point to point",
  h1: "Local Taxi Sydney — Everyday Point-to-Point Trips",
  heroDescription:
    "Everyday Sydney trips across the metro area, with the route and vehicle settled in one short booking form.",
  heroPoints: [
    "Across the Sydney metro area",
    "Up to five stops on one trip",
    "Book now or for later",
  ],
  sections: [
    {
      id: "everyday-trips",
      eyebrow: "Everyday trips",
      title: "Home, work, appointments and nights out",
      body: [
        "Enter a pickup and a destination and the form works out the route for the vehicle you picked. You can type an address, choose from the place suggestions, drop a pin on the map, or use your current location.",
        "Choose Book for Now for an immediate request, or Book for Later and set a date and time in Sydney time.",
      ],
      bullets: [
        "Address search, map pin, or current location",
        "Book for now or schedule for later",
        "Fare estimate shown once the request is sent",
      ],
      image: "nst-local-night-city-pickup",
    },
    {
      id: "multi-stop",
      eyebrow: "Multiple stops",
      title: "Add stops along the way",
      body: [
        "A trip does not have to be a straight line. You can add destinations to a single booking — up to five points in total including the pickup — so a run that drops someone off on the way is one job rather than two.",
        "The route calculation covers every leg, and the fare estimate reflects the full distance. If a leg cannot be resolved automatically, the form says so and you can call to confirm the fare.",
      ],
      bullets: [
        "Up to five points on one booking, pickup included",
        "Estimate covers the whole route, not just the final leg",
        "Return trips can be added as a linked second job",
      ],
      image: "nst-local-multistop-route",
    },
    {
      id: "coverage",
      eyebrow: "Coverage",
      title: "Booking requests across the Sydney metro area",
      body: [
        "We take booking requests for trips across the Sydney metropolitan area and the airport, subject to availability — the CBD, Eastern Suburbs, Inner West, North Shore, Northern Beaches, Greater Western Sydney and the Sutherland Shire.",
        DISPATCH_NOTE,
      ],
      image: "nst-why-sydney-coverage",
    },
  ],
  bookingHeading: "Request a local Sydney taxi",
  bookingDescription:
    "Enter your pickup and destination, add any stops, and send the request.",
  ctaTitle: "Need a taxi around Sydney?",
  ctaDescription:
    "Send a booking request online in a couple of minutes, or call and we can confirm the trip directly.",
  related: [
    { href: "/services/pre-booked-corporate-taxi-sydney", label: "Booking ahead of time" },
    { href: "/fares", label: "How fares are calculated" },
    { href: "/how-it-works", label: "How booking works" },
  ],
  faqs: [
    { question: "How can I book a taxi near me in Sydney?", answer: "Enter an exact pickup address or use the current-location option and check the map point. Add the destination and pickup time, then send the request. For an urgent pickup, call 1300 046 956 to check availability; a request does not guarantee a nearby car or arrival time." },
    { question: "What is the phone number for Northern Silver Taxi Sydney?", answer: "Call 1300 046 956 for Northern Silver Taxi Sydney booking requests, changes and trip enquiries. Have your pickup street, destination, passenger count and preferred time ready." },
    { question: "Can I book a local taxi ahead of time?", answer: "Yes. Choose Book for Later and select your date and time in Sydney time. Include the return journey if needed. Dispatch confirms the booking subject to driver availability." },
  ],
};

export const corporateTaxi: ServicePageContent = {
  slug: "/services/pre-booked-corporate-taxi-sydney",
  navLabel: "Pre-booked & corporate",
  metaTitle: "Pre-Booked & Corporate Taxi Sydney | Northern Silver Taxi",
  metaDescription:
    "Pre-book a Sydney taxi for meetings, events and early departures. Advance bookings up to 90 days ahead, with a fare estimate and payment options set before the trip.",
  heroImage: "nst-corporate-hero-forecourt",
  heroEyebrow: "Plan ahead",
  h1: "Pre-Booked & Corporate Taxi Sydney",
  heroDescription:
    "Arrange a vehicle ahead of time for meetings, events and early departures, with the trip details and fare estimate settled well before the pickup.",
  heroPoints: ["Book up to 90 days ahead", "Return trips on one request", "Three payment options"],
  preset: { bookingType: "later" },
  sections: [
    {
      id: "advance",
      eyebrow: "Advance bookings",
      title: "Set the pickup time now, not on the day",
      body: [
        "Choose Book for Later and pick a date and time in Sydney time, up to 90 days ahead. The request goes into the queue with that time attached, rather than being treated as an immediate job.",
        "Early departures are the common case — a pre-dawn airport run is far easier to arrange the week before than at five in the morning.",
      ],
      bullets: [
        "Scheduled up to 90 days in advance",
        "Times are handled in Australia/Sydney time",
        "Notes field for building access or meeting points",
      ],
      image: "nst-corporate-early-departure",
    },
    {
      id: "return-trips",
      eyebrow: "Return trips",
      title: "Add the return leg to the same request",
      body: [
        "A booking can include a return trip with its own date, time, pickup and destination. It is dispatched as a linked second job, so both legs are arranged from one request.",
        "This suits a meeting across town, an event with a known finish time, or a trip out and back from an airport.",
      ],
      image: "nst-corporate-calendar-planning",
    },
    {
      id: "payment",
      eyebrow: "Payment",
      title: "Settle how the trip will be paid before it happens",
      body: [
        "Payment is chosen from a dropdown on the booking form, set to Pay to driver by default: pay the driver directly, pay online by card, or settle with a Cabcharge card or account. Online card authorisation is offered when the whole trip falls within the next six days.",
        "With an online card booking the amount is authorised up front and only captured once the ride is marked completed. Full detail is on the payment policy page.",
      ],
      bullets: [
        "Online card, pay to driver, or Cabcharge",
        "Card amounts are authorised first and captured after the ride",
        "Cancelling an eligible booking releases an uncaptured authorisation",
      ],
      image: "nst-service-corporate-morning",
    },
  ],
  bookingHeading: "Pre-book a Sydney taxi",
  bookingDescription:
    "The form is already set to Book for Later. Choose your date and time, add the trip, and send the request.",
  ctaTitle: "Planning ahead?",
  ctaDescription:
    "Send the booking request now with your pickup time attached, or call to arrange a set of trips.",
  related: [
    { href: "/services/airport-taxi-sydney", label: "Sydney Airport transfers" },
    { href: "/payment-policy", label: "Payment policy" },
    { href: "/fares", label: "How fares are calculated" },
  ],
};

export const servicePages: ServicePageContent[] = [
  airportTaxi,
  westernSydneyAirportTaxi,
  maxiTaxi,
  wheelchairTaxi,
  babySeatTaxi,
  localTaxi,
  corporateTaxi,
];

export interface ServiceCardEntry {
  href: string;
  title: string;
  eyebrow: string;
  description: string;
  metric: string;
  image: SiteImageName;
}

/** Cards for the /services hub. Titles stay keyword-led; metrics are factual. */
export const serviceCards: ServiceCardEntry[] = [
  {
    href: airportTaxi.slug,
    title: "Airport taxi",
    eyebrow: "Airport trips",
    description:
      "Pickups and drop-offs at T1 International, T2 and T3 Domestic, with your terminal and flight number attached to the booking.",
    metric: "T1, T2 and T3",
    image: "nst-service-airport-terminal-luggage",
  },
  {
    href: westernSydneyAirportTaxi.slug,
    title: "Western Sydney Airport taxi",
    eyebrow: "WSI transfers",
    description:
      "Pickups and drop-offs at Western Sydney International Airport in Luddenham, with your flight number attached to the booking.",
    metric: "40 Nancy Drive, Luddenham",
    image: "nst-hero-airport-kerbside-dawn",
  },
  {
    href: maxiTaxi.slug,
    title: "Maxi taxi",
    eyebrow: "Groups & luggage",
    description:
      "Larger vehicles for groups, families and extra luggage — a 7 seater maxi, or an 11 seater for bigger parties.",
    metric: "Up to 11 seats",
    image: "nst-service-maxi-van-group",
  },
  {
    href: wheelchairTaxi.slug,
    title: "Wheelchair accessible taxi",
    eyebrow: "Accessible travel",
    description:
      "Step-free, ramp-equipped vehicles for passengers travelling seated in a wheelchair. Availability confirmed by dispatch.",
    metric: "Request on booking",
    image: "nst-service-wheelchair-ramp",
  },
  {
    href: babySeatTaxi.slug,
    title: "Baby seat taxi",
    eyebrow: "Family travel",
    description:
      "Add a child restraint to the booking request so it is arranged with the vehicle, on airport runs and everyday trips.",
    metric: "Added on the form",
    image: "nst-babyseat-restraint-detail",
  },
  {
    href: localTaxi.slug,
    title: "Local taxi",
    eyebrow: "Point to point",
    description:
      "Everyday Sydney trips with a clear fare estimate on confirmation, and up to five points on a single multi-stop booking.",
    metric: "Across Sydney metro",
    image: "nst-service-local-street-pickup",
  },
  {
    href: corporateTaxi.slug,
    title: "Pre-booked & corporate",
    eyebrow: "Plan ahead",
    description:
      "Book ahead for meetings, events and early departures, up to 90 days in advance, with the return leg on the same request.",
    metric: "Up to 90 days ahead",
    image: "nst-service-corporate-morning",
  },
];
