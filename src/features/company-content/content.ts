import { businessInfo } from "@/features/company-content/business-info";

export const COMPANY_CONTENT_COLLECTION = "websiteContent";
export const COMPANY_CONTENT_DOCUMENT_ID = "main";
const PRICING_POLICY_UPDATED_DATE = "28 August 2026";
// Single-step booking form + Stripe-page disclosure wording, and the independent-brand statement.
const POLICY_REVISION_DATE = "21 September 2026";

export type CompanyWebsiteSection = "top" | "services" | "articles";

export type ServiceIcon =
  | "airport"
  | "fare"
  | "route"
  | "dispatch"
  | "passengers"
  | "local"
  | "maxi"
  | "accessible"
  | "corporate";
export type ProcessIcon = "route" | "calendar" | "check";
export type CompanyLegalPageKey =
  | "about"
  | "privacy"
  | "terms"
  | "fare"
  | "payment"
  | "cookies"
  | "refund"
  | "cancellation"
  | "driverBehaviour";

export interface CompanyHeroContent {
  eyebrow: string;
  title: string;
  description: string;
  primaryActionLabel: string;
  secondaryActionLabel: string;
}

export interface CompanyInfoRow {
  id: string;
  label: string;
  value: string;
}

export interface CompanySectionIntro {
  eyebrow: string;
  title: string;
  description: string;
}

export interface CompanyService {
  id: string;
  title: string;
  eyebrow: string;
  description: string;
  metric: string;
  icon: ServiceIcon;
  published: boolean;
}

export interface CompanyProcessStep {
  id: string;
  label: string;
  title: string;
  text: string;
  icon: ProcessIcon;
}

export interface CompanyArticle {
  id: string;
  title: string;
  category: string;
  date: string;
  readTime: string;
  excerpt: string;
  body: string;
  published: boolean;
}

export interface EditableContentSection {
  id: string;
  heading: string;
  body: string;
}

export interface EditablePageContent {
  title: string;
  eyebrow: string;
  updated: string;
  imageUrl: string;
  imageAlt: string;
  sections: EditableContentSection[];
}

export interface CompanyWebsiteContent {
  hero: CompanyHeroContent;
  infoRows: CompanyInfoRow[];
  servicesIntro: CompanySectionIntro;
  services: CompanyService[];
  processSteps: CompanyProcessStep[];
  articlesIntro: CompanySectionIntro;
  articles: CompanyArticle[];
  footerText: string;
}

export interface CompanyContent {
  website: CompanyWebsiteContent;
  pages: Record<CompanyLegalPageKey, EditablePageContent>;
}

const serviceIconValues: ServiceIcon[] = [
  "airport",
  "fare",
  "route",
  "dispatch",
  "passengers",
  "local",
  "maxi",
  "accessible",
  "corporate",
];

const processIconValues: ProcessIcon[] = ["route", "calendar", "check"];

function joinPresent(values: Array<string | null>, separator = "\n") {
  return values.filter((value): value is string => Boolean(value)).join(separator);
}

const businessDetailsSummary = joinPresent(
  [
    businessInfo.name,
    businessInfo.operator ? `operated by ${businessInfo.operator}` : null,
    businessInfo.abn ? `ABN ${businessInfo.abn}` : null,
    `${businessInfo.bspLicenceStatement}, BSP Licence No: ${businessInfo.bspLicenceNumber}`,
    businessInfo.address,
  ],
  ", ",
);

const businessDetailsBody = joinPresent([
  `Business name: ${businessInfo.name}`,
  businessInfo.operator ? `Operated by: ${businessInfo.operator}` : null,
  businessInfo.abn ? `ABN: ${businessInfo.abn}` : null,
  businessInfo.bspLicenceStatement,
  `BSP Licence No: ${businessInfo.bspLicenceNumber}`,
  `Address: ${businessInfo.address}`,
  `Service area: ${businessInfo.serviceArea}`,
  // Blank line first so it renders as its own paragraph after the detail lines.
  `\n${businessInfo.brandDisclaimer}`,
]);

export const defaultCompanyContent: CompanyContent = {
  website: {
    hero: {
      eyebrow: businessInfo.name,
      title: "Book a cab for Sydney pickups, airport trips, and planned rides",
      description:
        "Choose your pickup and destination, add passenger details, and send the job through for confirmation.",
      primaryActionLabel: "Book a Taxi",
      secondaryActionLabel: "Booking notes",
    },
    infoRows: [
      {
        id: "service-area",
        label: "Service area",
        value: "Sydney metro and airport trips",
      },
      {
        id: "availability",
        label: "Availability",
        value: "Booking requests can be sent anytime; dispatch confirmation depends on availability",
      },
      {
        id: "flow",
        label: "Flow",
        value: "Route, fare, contact, confirmation",
      },
    ],
    servicesIntro: {
      eyebrow: "Our services",
      title: "Sydney taxi services we cover",
      description:
        "Airport, local, maxi, wheelchair-accessible, and pre-booked corporate taxi booking requests across Sydney.",
    },
    services: [
      {
        id: "airport-taxi",
        title: "Airport Taxi",
        eyebrow: "Airport trips",
        description:
          "Pickups and drop-offs for Sydney Airport terminals and Western Sydney Airport. Add your flight time and pickup point when you book.",
        metric: "Domestic & international",
        icon: "airport",
        published: true,
      },
      {
        id: "local-taxi",
        title: "Local Taxi",
        eyebrow: "Point to point",
        description:
          "Everyday Sydney trips — home, work, appointments, and nights out — with an estimated fare range on confirmation.",
        metric: "Across Sydney metro",
        icon: "local",
        published: true,
      },
      {
        id: "maxi-taxi",
        title: "Maxi Taxi",
        eyebrow: "Groups & luggage",
        description:
          "Larger vehicles for groups, families, and extra luggage. Request up to 11 seats for bigger parties.",
        metric: "Up to 11 seats",
        icon: "maxi",
        published: true,
      },
      {
        id: "wheelchair-accessible-taxi",
        title: "Wheelchair Accessible Taxi",
        eyebrow: "Accessible travel",
        description:
          "Wheelchair-accessible taxi requests for passengers who need step-free, ramp-equipped vehicles.",
        metric: "Request on booking",
        icon: "accessible",
        published: true,
      },
      {
        id: "corporate-prebooked-taxi",
        title: "Corporate / Pre-booked Taxi",
        eyebrow: "Plan ahead",
        description:
          "Book ahead for meetings, events, and early departures so a vehicle is arranged for your pickup time.",
        metric: "Book for later",
        icon: "corporate",
        published: true,
      },
    ],
    processSteps: [
      {
        id: "enter-pickup-destination",
        icon: "route",
        label: "1",
        title: "Enter pickup & destination",
        text: "Enter the exact pickup and destination so dispatch receives the right trip details.",
      },
      {
        id: "choose-vehicle",
        icon: "calendar",
        label: "2",
        title: "Choose vehicle & details",
        text: "Pick the vehicle, timing, passengers, and add any notes for the driver.",
      },
      {
        id: "submit-or-call",
        icon: "check",
        label: "3",
        title: "Submit request or call",
        text: "Send the booking request online, or call us to confirm your trip.",
      },
    ],
    articlesIntro: {
      eyebrow: "Planning",
      title: "Plain booking notes",
      description: "",
    },
    articles: [
      {
        id: "airport-pickup-details",
        title: "Airport pickup details that help",
        category: "Airport",
        date: "2026-05-20",
        readTime: "2 min read",
        excerpt: "Put the terminal, flight time, and pickup point in the booking notes.",
        body:
          "For airport pickups, include the terminal, flight time, passenger count, and luggage details. These are the details that usually affect the vehicle and pickup timing.\n\nFor early departures, choose a pickup time that leaves room for traffic, check-in, and security. A short note with the pickup point is enough.",
        published: true,
      },
      {
        id: "using-fixed-fare",
        title: "Using a pre-calculated fare estimate",
        category: "Fare",
        date: "2026-08-28",
        readTime: "2 min read",
        excerpt: "Fare estimates are based on the selected route and options.",
        body:
          "A pre-calculated fare estimate is based on the pickup, destination, vehicle type, passenger count, extras, and pickup time selected before the request is sent. The customer-facing range is derived from the complete formula-calculated ride fare; distance bands select only a multiplier and never a fixed price range.\n\nFor eligible online card payment, the exact server-calculated ride fare, any configured website online-payment surcharge, and the exact amount to be authorized are disclosed before Stripe checkout. Once accepted, that authorization settles the submitted booking inputs. A later customer-requested pricing change requires cancellation and a newly disclosed authorization, or an explicit payment/refund adjustment.",
        published: true,
      },
      {
        id: "driver-notes",
        title: "Driver notes to include",
        category: "Notes",
        date: "2026-05-20",
        readTime: "2 min read",
        excerpt: "Short notes are easier to use while a driver is on the way.",
        body:
          "Good instructions mention the entrance, landmark, gate, or reception point. Keep notes specific and easy to scan.\n\nDo not put payment or contact details in the driver notes. The booking form already has fields for those.",
        published: true,
      },
    ],
    footerText:
      "A Sydney taxi booking and dispatch service — you book online or by phone and we arrange a licensed driver for local trips, airport transfers, advance bookings, and passenger requests.",
  },
  pages: {
    about: {
      title: "About us",
      eyebrow: businessInfo.name,
      updated: "",
      imageUrl: "",
      imageAlt: `${businessInfo.name} service`,
      sections: [
        {
          id: "about-business",
          heading: `About ${businessInfo.name}`,
          body:
            `${businessInfo.name} is a Sydney taxi booking and dispatch service. You book online or by phone, we arrange a licensed driver or operator, and the driver provides your ride — we are the booking service, not the vehicle operator on the road.\n\n` +
            `${businessInfo.name} takes booking requests for Sydney pickups, airport transfers, group travel, wheelchair-accessible cab requests where available, baby seat requests, and point-to-point trips.\n\n` +
            "The booking form collects the trip details needed to quote and confirm the ride. If a booking is urgent or needs a change, call us directly.",
        },
        {
          id: "business-details",
          heading: "Business details",
          body: businessDetailsBody,
        },
        {
          id: "contact",
          heading: "Contact",
          body:
            "For urgent bookings or changes, call us. For privacy, booking, or general questions, email us and include your booking reference if you have one.",
        },
      ],
    },
    privacy: {
      title: "Privacy policy",
      eyebrow: "Privacy",
      updated: POLICY_REVISION_DATE,
      imageUrl: "",
      imageAlt: "",
      sections: [
        {
          id: "who-we-are",
          heading: "Who we are",
          body:
            `This Privacy policy explains how ${businessInfo.name} handles personal information for taxi booking, contact, payment, support, advertising, and website operations.\n\n` +
            `Business details: ${businessDetailsSummary}. Privacy contact: ${businessInfo.email}.`,
        },
        {
          id: "collection-statement",
          heading: "Collection statement",
          body:
            `We collect the personal information you enter because it is reasonably needed to quote, arrange, manage, and support your booking. If required booking details are not provided, we may be unable to calculate a route, provide a fare, contact you, or send the request to dispatch.\n\n` +
            `Your booking information may be disclosed to dispatch staff, the assigned driver or operator, Stripe, Firebase, Google Maps Platform, communications providers, and advisers or authorities where reasonably required. Privacy enquiries may be sent to ${businessInfo.email}.`,
        },
        {
          id: "information-we-collect",
          heading: "Information we collect",
          body:
            "We may collect and hold the following information when you use the website:\n\n" +
            "- Passenger name, phone number, country code, and booking reference.\n" +
            "- Pickup, destination, route distance, route duration, and booking time.\n" +
            "- Vehicle, passenger count, baby seat, full-vehicle, payment, and driver-note details.\n" +
            "- Contact messages, support requests, cancellation requests, and privacy enquiries.\n" +
            "- Technical data such as browser, device, IP address, cookies, and similar identifiers.\n" +
            "- Airport terminal and direction selections, calculated fare components, minimum-fare and night-pricing adjustments, and the pricing settings used for a confirmed booking.\n" +
            "- Payment status and Stripe payment identifiers. We do not store full card numbers.\n" +
            "- Your versioned choices for website analytics and advertising measurement stored in your browser.\n" +
            "- With Website analytics consent, a random pseudonymous session identifier and fixed categories for website activity, taxi-booking progress, traffic source, campaign status, and landing page. Analytics never includes form values, addresses, names, phone numbers, email addresses, notes, full URLs, query strings, click IDs, or payment details.",
        },
        {
          id: "how-we-collect",
          heading: "How we collect information",
          body:
            "We collect information directly from you when you complete booking forms, use contact links, call or email us, allow browser location access, or complete secure Stripe checkout. Draft booking details such as pickup, destination, contact details, driver notes, and booking status may be temporarily stored in your browser so the booking flow can continue if the page is refreshed. We also collect limited technical information through Firebase, Google Maps, Google Ads, and similar website services.",
        },
        {
          id: "why-we-use",
          heading: "Why we use information",
          body:
            "We use personal information to:\n\n" +
            "- create, review, dispatch, manage, cancel, and complete bookings;\n" +
            "- calculate route distance and fare estimates;\n" +
            "- contact passengers about bookings and support requests;\n" +
            "- process online card authorization and payment capture through Stripe;\n" +
            "- keep records for business, tax, fraud prevention, safety, and dispute handling;\n" +
            "- measure consented website and taxi-booking use, understand funnel drop-off, and improve the service;\n" +
            "- measure website contact conversions and improve advertising performance when the relevant advertising choice permits it.",
        },
        {
          id: "booking-communications",
          heading: "Booking communications",
          body:
            "By providing a phone number or email address, you ask us to use it for transactional communications needed to quote, dispatch, confirm, update, cancel, support, or complete the booking. These may include calls, SMS messages, and emails from the booking service, dispatch, an assigned driver or operator, or a communications provider acting for us.\n\nDriver contact and arrival times depend on safety, traffic, and operational conditions and are not guaranteed. Booking contact details are not used for unrelated marketing messages unless separate consent is obtained.",
        },
        {
          id: "providers",
          heading: "Service providers and disclosures",
          body:
            "We may disclose information to drivers, dispatch staff, payment processors, hosting and database providers, map and route providers, advertising providers, professional advisers, and regulators where required by law.\n\n" +
            "The website uses Firebase for hosting, functions, authentication, and Firestore database services. It uses Stripe for secure online checkout, manual card authorization, and payment capture. It uses Google Maps Platform for maps, places, route, geocoding, and distance services.",
        },
        {
          id: "google-maps",
          heading: "Google Maps",
          body:
            "The website includes Google Maps features and content. Your use of Google Maps features is subject to the Google Maps/Google Earth Additional Terms of Service and the Google Privacy Policy. Location, place, route, and device information may be processed by Google when Maps features are used.",
        },
        {
          id: "google-ads",
          heading: "Google Ads, cookies, and identifiers",
          body:
            "We use Google Ads conversion tracking to measure contact link selections, successfully submitted booking requests and contact forms. We do not intentionally send names, phone numbers, email addresses, pickup addresses, destinations, driver notes, booking references, or payment identifiers to Google Ads as conversion data.\n\n" +
            "Website analytics and Advertising measurement are separate choices. Google Consent Mode is set to denied before a visitor makes a choice. If optional choices are rejected, Google storage remains denied, although Advanced Consent Mode may send limited cookieless signals. Analytics-only consent grants analytics storage while advertising storage, advertising user data, and advertising personalisation remain denied. Accept all grants the supported signals.\n\n" +
            "You can change your choice at any time using Cookie settings in the website footer. Learn how Google processes information from sites using Google services at https://business.safety.google/privacy/ and manage personalised advertising at https://adssettings.google.com/.",
        },
        {
          id: "analytics-measurement",
          heading: "First-party website analytics",
          body:
            "Website analytics is optional and begins only after you consent. The website then creates a cryptographically random pseudonymous session identifier in session storage. It rotates after 30 minutes of inactivity and is cleared when consent is revoked. Safe queued events are also cleared and are not replayed after revocation.\n\n" +
            "We retain consented event-level analytics, pseudonymous contributions, ingestion attempts, and recent activity for up to 90 days. We retain only fixed categories such as Google Ads, Google Organic, Direct, Referral, Other, and fixed landing-page categories. We do not retain the underlying referrer URL, URL path, query string, advertising click ID, search term, arbitrary campaign text, or any booking-form value in analytics. Authoritative booking and payment records follow their separate business and legal retention requirements.",
        },
        {
          id: "cookies-local-storage",
          heading: "Cookies and browser storage",
          body:
            "The website uses necessary browser storage to retain an unfinished booking and your versioned consent choices. If Website analytics is enabled, approved session storage holds the random analytics session and safe pending event queue. Advertising measurement is optional and can be disabled independently; selecting it enables its required analytics dependency. See the Cookie policy for categories, retention, revocation, and Advanced Consent Mode details.",
        },
        {
          id: "security",
          heading: "Security, retention, and deletion",
          body:
            "We use reasonable technical and organisational measures to protect personal information. No online system is completely secure, but access to booking records is limited and full card details are handled by Stripe rather than stored on this website.\n\n" +
            "We keep consented event-level analytics for up to 90 days. Booking, contact, payment status, and support records follow separate retention periods for business, tax, dispute, safety, legal, and fraud prevention purposes. You may request deletion, but some authoritative records may need to be retained where legally or operationally required.",
        },
        {
          id: "access",
          heading: "Access, correction, and complaints",
          body:
            `You may request access to, correction of, or deletion of personal information we hold about you by emailing ${businessInfo.email}. Include your name, phone number, and booking reference if available.\n\n` +
            "If you have a privacy complaint, email us first so we can review and respond. If you are not satisfied, you may contact the Office of the Australian Information Commissioner.",
        },
        {
          id: "payment-policy",
          heading: "Payment policy",
          body:
            "Fare estimates are calculated from the complete existing pricing formula. The server recalculates route distance in metres, the exact ride fare, the estimate range, and payment amounts before a booking is created.\n\n" +
            "For eligible website-processed Stripe card payments, the review shows the estimated ride-fare range, any configured online card surcharge and its percentage, and the exact amount authorized. That accepted amount settles the submitted booking inputs and is captured only when the ride is marked completed. No website online-payment surcharge is added to Pay to Driver or Cabcharge.\n\n" +
            "Later pricing changes require an explicit new authorization or post-capture adjustment. Separately disclosed lawful driver or operator charges may apply for items not included in the website calculation.",
        },
        {
          id: "cancellation-policy",
          heading: "Cancellation policy",
          body:
            "You can cancel an eligible booking from the booking status screen until the ride is marked completed. Please cancel as early as possible so the vehicle can be reassigned. The cancellation option is not shown after a booking is completed, cancelled, or rejected.\n\n" +
            "There is no website cancellation fee in this booking flow unless clearly stated at the time of booking. Driver or operator terms may apply for late cancellations or no-shows. Dispatch may also cancel a request where it cannot be fulfilled, details are incomplete, the requested service is unavailable, payment cannot be authorized, or there are safety or operational concerns.",
        },
        {
          id: "refund-policy",
          heading: "Refund policy",
          body:
            "If an online card authorization has not been captured, we request release or cancellation through Stripe. The issuer controls how quickly a released authorization disappears.\n\n" +
            "For a full captured-payment refund, the remaining ride fare and its remaining website surcharge are refunded. For a partial ride-fare adjustment, the corresponding cumulative surcharge reduction is included using nearest-cent rounding. Pay-to-driver and externally handled Cabcharge adjustments are handled with the driver or operator. Contact us with your booking reference if a website payment is incorrect.",
        },
      ],
    },
    terms: {
      title: "Terms and conditions",
      eyebrow: "Terms",
      updated: POLICY_REVISION_DATE,
      imageUrl: "",
      imageAlt: "",
      sections: [
        {
          id: "business-details",
          heading: "Business details",
          body: `These terms apply to bookings and website use for ${businessDetailsSummary}. Contact us at ${businessInfo.email} or ${businessInfo.phone}.`,
        },
        {
          id: "bookings",
          heading: "Bookings",
          body:
            "A booking request is not guaranteed until dispatch has reviewed and accepted it. We may contact you to confirm pickup, destination, timing, passenger, vehicle, payment, and driver instruction details.\n\n" +
            "You are responsible for entering accurate pickup, destination, contact, passenger, and timing details. Incorrect details may delay or prevent the service.",
        },
        {
          id: "fares-payment",
          heading: "Fares and payment",
          body:
            "After a booking request is sent, the booking confirmation shows a formula-based range labelled Est. The exact ride fare remains an internal operational amount. Before online card payment, the server recalculates all submitted inputs and the secure Stripe checkout page itemises the ride amount, the online card surcharge and its percentage, and the exact total before anything is authorized.\n\n" +
            "Default minimum fares are $38 for a standard booking, $45 for a recognised airport pickup, and $40 for a recognised airport drop-off. The active values are controlled by dispatch fare settings. After the applicable minimum is enforced, a configurable night percentage applies once when the pickup time falls in the displayed Australia/Sydney night-pricing window. Airport-to-airport trips use the airport-pickup minimum. Multi-stop bookings receive the night adjustment only once.\n\n" +
            "The calculation also reflects total route distance, pricing mode, vehicle/service, eligible extra passengers, baby seat, and at most one distance adjustment: the under-12 multiplier below 12,000 metres, no adjustment from 12,000 through 20,000 metres, the over-20 multiplier through 35,000 metres, the over-35 multiplier through 60,000 metres, or the over-60 multiplier above 60,000 metres. Distance selects a multiplier only and never a fixed displayed price.\n\n" +
            "When enabled, eligible website-processed Stripe card and card-backed wallet payments include a separately disclosed website online-payment surcharge. Its configured percentage is shown before payment, cannot exceed the current 5% inclusive-of-GST NSW cap, and is rounded to the nearest cent. No website online-payment surcharge is added to Pay to Driver or Cabcharge.\n\n" +
            "The exact amount accepted in Stripe settles the submitted pickup, stops, destination, time, vehicle, passengers, extras, and payment method. It is not silently repriced later. A customer-requested pricing change requires cancellation or release and a fresh disclosed authorization, or an explicit post-capture refund or payment adjustment. Separately disclosed lawful driver or operator charges may still apply where described in the Fare pricing policy.",
        },
        {
          id: "customer-cancellation",
          heading: "Customer cancellation",
          body:
            "Customers may cancel an eligible booking from the booking status screen until the ride is marked completed. The cancellation button is not shown after a booking is completed, cancelled, or rejected.\n\n" +
            "There is no cancellation fee in this website flow. If an online card authorization has not been captured, we will request release or cancellation of that authorization through Stripe. The time it takes for a released authorization to disappear from your card or bank account depends on your card issuer or bank.",
        },
        {
          id: "dispatch-cancellation",
          heading: "Dispatch cancellation and service availability",
          body:
            "Dispatch may reject or cancel a booking if the booking cannot be fulfilled, details are incomplete, the requested service is unavailable, payment cannot be authorized where required, or there are safety or operational concerns.\n\n" +
            "Availability may be affected by demand, traffic, weather, airport conditions, driver availability, vehicle availability, and events outside our reasonable control.",
        },
        {
          id: "consumer-law",
          heading: "Australian Consumer Law",
          body:
            "Nothing in these terms excludes, restricts, or modifies any consumer guarantee, right, or remedy you have under the Australian Consumer Law or any other law that cannot lawfully be excluded.",
        },
        {
          id: "google-maps",
          heading: "Google Maps",
          body:
            "This website includes Google Maps features and content. Use of Google Maps features and content is subject to the then-current Google Maps/Google Earth Additional Terms of Service and Google Privacy Policy. Map, route, distance, and time information may differ from actual road, traffic, pickup, and trip conditions.",
        },
        {
          id: "website-information",
          heading: "Website information",
          body:
            "We try to keep website information accurate and useful, but errors can occur. Contact us if you notice incorrect booking, contact, pricing, or service information.\n\n" +
            "These practical terms are provided for website and booking clarity and are not formal legal advice.",
        },
      ],
    },
    fare: {
      title: "Fare pricing policy",
      eyebrow: "Transparent pricing",
      updated: POLICY_REVISION_DATE,
      imageUrl: "",
      imageAlt: "",
      sections: [
        {
          id: "fare-status",
          heading: "Formula-based fare estimate",
          body:
            "The website calculates the complete ride fare using the current formula, then shows a clean range labelled Est. on the booking confirmation. The range is not a fixed price for a distance band. It is created from 95% to 105% of the complete calculated ride fare, rounded outward to $1 increments below a $50 exact fare and $5 increments from $50 upward. The exact calculated fare always remains inside the range.\n\nBefore online card payment, the server recalculates the route and all pricing rules, and the secure Stripe checkout page discloses the ride amount, the online card surcharge, and the exact amount to be authorized. A booking request remains subject to dispatch acceptance and driver availability.",
        },
        {
          id: "fare-calculation",
          heading: "How the website fare is calculated",
          body:
            "The website preserves this calculation order: route/distance formula and pricing-mode branch; vehicle pricing; passenger and extras adjustments; exactly one distance-band multiplier; applicable minimum fare; night pricing; then airport pickup toll and other final additions.\n\nRoutes below 12,000 metres use the under-12 multiplier. Routes from exactly 12,000 through 20,000 metres receive no distance adjustment. Routes from 20,001 to 35,000 metres use the over-20 multiplier; 35,001 to 60,000 metres use the over-35 multiplier; and routes above 60,000 metres use the over-60 multiplier. These multipliers never stack.\n\nIt then enforces one applicable minimum. Current defaults are $45 for a recognised airport pickup, $40 for a recognised airport destination, and $38 for other bookings. Recognised airports are Sydney Airport and Western Sydney International Airport. Dispatch can update these settings. If both endpoints are recognised airport locations, the airport-pickup minimum applies.",
        },
        {
          id: "night-pricing",
          heading: "Night percentage increase",
          body:
            "When night pricing is enabled, the active percentage is added once after the applicable minimum fare has been enforced. It applies to standard and airport bookings, including multi-stop bookings, and is never added once per stop.\n\nThe current percentage and start/end times are listed on the Fare estimates page. Times use Australia/Sydney and account for daylight-saving changes. The start time is included and the end time is excluded. For scheduled bookings, the selected Sydney pickup time is used; for immediate bookings, the current Sydney time is used.",
        },
        {
          id: "fare-breakdown",
          heading: "What you see before submitting",
          body:
            "After sending a booking request, the customer sees a range such as Est. $90–$105 on the booking confirmation, derived from the complete formula-calculated ride fare. Example ranges are display examples only and are never assigned to distance bands. For online card payment, the secure Stripe checkout page separately itemises the ride amount, the online card surcharge, and the exact amount authorized online. Route distance is carried in integer metres through pricing and the booking snapshot.",
        },
        {
          id: "included-excluded",
          heading: "Included items and possible additional charges",
          body:
            "The displayed website estimate is derived from the complete calculated ride fare, including the submitted route and applicable booking inputs such as a selected baby seat and eligible extra-passenger adjustments.\n\nUnless expressly itemised in the website calculation, road tolls, airport or parking access charges, waiting time, cleaning or soiling charges, and costs caused by a customer-requested route, pickup, destination, timing, vehicle, passenger, or service change are not represented as included. A driver or operator may apply a lawful separately disclosed charge for these items. Ask dispatch before travel if you need clarification.",
        },
        {
          id: "fixed-metered",
          heading: "Pre-calculated and metered fare estimates",
          body:
            "When Pre-calculated fare estimate is selected, the website uses its existing pre-calculated pricing branch and shows a customer estimate range for the submitted route and options on the booking confirmation. When Metered fare estimate is selected, the website uses its existing metered-estimate branch. The internal calculation branches are preserved; neither label promises a fixed or guaranteed customer fare.\n\nFor online card payment, the exact authorization disclosed and accepted for the submitted inputs is the website payment settlement amount. Later changes occur only through an explicit cancellation/new authorization or an explicit post-capture adjustment.",
        },
        {
          id: "settings-snapshot",
          heading: "Confirmed bookings and later setting changes",
          body:
            "Each new booking stores the fare total and an auditable pricing snapshot, including the applied distance band and multiplier, applicable minimum, airport classification, night percentage and hours, and pricing time. A later admin change to general fare settings does not silently change an already-confirmed booking. If pricing-related trip details are changed, dispatch must provide any revised fare before proceeding.",
        },
        {
          id: "fare-questions",
          heading: "Questions or fare disputes",
          body:
            `Contact ${businessInfo.name} at ${businessInfo.email} or ${businessInfo.phoneDisplay} with your booking reference. Driver conduct or overcharging concerns can also be reported through the Driver behaviour report page. Refund and cancellation rules are available on their dedicated policy pages.`,
        },
      ],
    },
    payment: {
      title: "Payment policy",
      eyebrow: "Payment choices",
      updated: POLICY_REVISION_DATE,
      imageUrl: "",
      imageAlt: "",
      sections: [
        {
          id: "payment-options",
          heading: "Available payment choices",
          body:
            "The payment method is chosen from a dropdown on the booking form and is set to Pay to Driver by default. Options may include online card payment through Stripe, payment directly to the driver, and Cabcharge payment to the driver; online card can only be selected when the complete trip is within the next six days. The selected method is shown again on the booking confirmation.",
        },
        {
          id: "online-authorization",
          heading: "Online card authorization",
          body:
            "For eligible online bookings, the booking form states that a website card surcharge applies, and the secure Stripe checkout page shows the ride amount, any configured online card surcharge and its percentage, and the exact total Stripe will authorize before you confirm payment. The booking confirmation shows the formula-based ride-fare estimate. The authorization reserves that exact amount and is captured when the submitted ride is marked completed; it is not silently repriced later.\n\nBecause card authorizations are time-limited, online payment is available only for pickups within the next six days. For a later pickup, choose Pay to Driver or Cabcharge. Your bank may display an authorization as pending and controls how quickly a released authorization disappears.",
        },
        {
          id: "driver-payment",
          heading: "Pay to driver and Cabcharge",
          body:
            "When Pay to Driver is selected, payment is made directly to the driver or operator at the end of the trip. When Cabcharge is selected, the Cabcharge card or account is presented to the driver or operator. The website does not process those driver-side payments. No website online-payment surcharge is added to Pay to Driver or Cabcharge. This statement does not exclude another lawful, separately disclosed driver or operator charge.",
        },
        {
          id: "payment-amount",
          heading: "Amount and fare changes",
          body:
            "When online card is selected, the booking form states that a website card surcharge applies. The secure Stripe checkout page then itemises the ride amount, any applicable Online card surcharge with its configured percentage, and the total to be authorized before you confirm payment. Stripe authorizes the exact disclosed total, not a range. The accepted amount settles the submitted booking inputs.\n\nA pricing-related customer change requires cancellation or release and a newly disclosed authorization, or an explicit post-capture payment/refund adjustment. General admin setting changes never alter a stored booking snapshot.",
        },
        {
          id: "payment-cancellation",
          heading: "Cancellation, failed payment, and release",
          body:
            "If an eligible booking is cancelled before capture, the website requests cancellation or release of the Stripe authorization. Dispatch may reject a request if payment cannot be authorized. If capture fails, the booking record identifies the failure for follow-up. Refund and cancellation rights are explained on the dedicated Refund and Cancellation policy pages.",
        },
        {
          id: "payment-security",
          heading: "Payment security and questions",
          body:
            `Stripe hosts secure online checkout and handles card details; this website does not store full card numbers. Contact ${businessInfo.email} or ${businessInfo.phoneDisplay} with your booking reference if you have a payment question or believe an incorrect website charge occurred.`,
        },
      ],
    },
    cookies: {
      title: "Cookie policy",
      eyebrow: "Cookies & choices",
      updated: "19 July 2026",
      imageUrl: "",
      imageAlt: "",
      sections: [
        {
          id: "cookie-overview",
          heading: "How this website uses browser storage",
          body:
            "This policy explains three categories: Necessary, Website analytics, and Advertising measurement. Necessary features remain enabled. Website analytics and advertising measurement are optional and controlled through versioned choices.",
        },
        {
          id: "necessary-storage",
          heading: "Necessary and functional storage",
          body:
            "The website stores an unfinished booking on your device so entered trip details can survive a refresh. It also stores your versioned analytics and advertising choices so the banner does not ask on every page. These necessary entries remain until cleared, replaced, or removed. Firebase authentication storage is used for the restricted admin area.",
        },
        {
          id: "third-party-services",
          heading: "Maps, payment, and service providers",
          body:
            "Google Maps Platform may process location, place, route, device, and technical information when map or address features are used. Stripe may use necessary cookies and technical information when secure checkout is opened. Firebase provides hosting, database, function, and authentication services. These providers handle information under their own terms and privacy policies.",
        },
        {
          id: "analytics-storage",
          heading: "Website analytics storage",
          body:
            "Website analytics begins only after consent. A random pseudonymous session identifier and a safe pending-event queue are stored in session storage. The session rotates after 30 minutes of inactivity. Consented event-level server records are retained for up to 90 days. Analytics stores fixed event and attribution categories only, never names, contact details, addresses, notes, form values, full URLs, query strings, click IDs, search terms, arbitrary campaign values, card details, or booking/payment identifiers in the admin activity view.\n\nIf analytics is rejected, reset, or revoked, first-party tracking stops immediately and the session and queue are removed. Activity observed before consent is not persisted or sent later.",
        },
        {
          id: "advertising-storage",
          heading: "Google Ads measurement",
          body:
            "Google Ads conversion tracking measures contact link selections and successful booking and contact-form submissions. Advanced Google Consent Mode defaults analytics storage, advertising storage, advertising user data, and advertising personalisation to denied. Reject optional keeps all four denied but may permit Google's documented limited cookieless signals. Analytics-only grants analytics storage while advertising signals remain denied. Accept all grants the supported signals. Booking, contact-form, and payment information is not included in Google Ads conversion events.",
        },
        {
          id: "cookie-controls",
          heading: "Your choices",
          body:
            "Use Accept all, Reject optional, or Manage choices in the consent banner. Website analytics may be enabled while advertising measurement remains disabled. Advertising measurement requires analytics, so selecting advertising enables analytics; disabling analytics also disables advertising. Reopen the choices at any time using Cookie settings in the footer. Revoking analytics clears its session and pending queue immediately. Clearing browser storage may also remove an unfinished booking and cause the banner to reappear.\n\nGoogle advertising choices are available at https://adssettings.google.com/. Information about Google's processing of business data is available at https://business.safety.google/privacy/.",
        },
        {
          id: "cookie-contact",
          heading: "Contact",
          body: `For questions about cookies, advertising measurement, or privacy, contact ${businessInfo.email}.`,
        },
      ],
    },
    refund: {
      title: "Refund policy",
      eyebrow: "Refunds",
      updated: PRICING_POLICY_UPDATED_DATE,
      imageUrl: "",
      imageAlt: "",
      sections: [
        {
          id: "refund-policy",
          heading: "Refund policy",
          body:
            "If an online card authorization has not been captured, we request release or cancellation through Stripe. Your card issuer or bank controls how quickly the pending authorization disappears.\n\n" +
            "A full captured-payment refund returns the remaining ride-fare payment and its remaining website online-payment surcharge. A partial ride-fare adjustment includes the corresponding surcharge reduction, calculated cumulatively to avoid rounding drift. Pay-to-driver fares and externally handled Cabcharge payments are settled with the driver or operator, so their refund or adjustment is handled with them. Manual Stripe refunds whose ride-fare and surcharge allocation cannot be verified are flagged for reconciliation.",
        },
        {
          id: "how-to-request",
          heading: "How to request a refund",
          body:
            `Email ${businessInfo.email} or call ${businessInfo.phoneDisplay} with your booking reference, the trip date, and a short description. We review valid website refund requests and respond by email.`,
        },
      ],
    },
    cancellation: {
      title: "Cancellation policy",
      eyebrow: "Cancellations",
      updated: "21 May 2026",
      imageUrl: "",
      imageAlt: "",
      sections: [
        {
          id: "cancellation-policy",
          heading: "Cancellation policy",
          body:
            "You can cancel an eligible booking from the booking status screen until the ride is marked completed. Please cancel as early as possible so the vehicle can be reassigned. The cancellation option is not shown after a booking is completed, cancelled, or rejected.\n\n" +
            "There is no website cancellation fee in this booking flow unless clearly stated at the time of booking. Driver or operator terms may apply for late cancellations or no-shows. Dispatch may also cancel a request where it cannot be fulfilled, details are incomplete, the requested service is unavailable, payment cannot be authorized, or there are safety or operational concerns.",
        },
      ],
    },
    driverBehaviour: {
      title: "Driver behaviour report",
      eyebrow: "Safety & conduct",
      updated: "",
      imageUrl: "",
      imageAlt: "",
      sections: [
        {
          id: "about-this-report",
          heading: "About this report",
          body:
            "Passenger safety and respectful, professional driver conduct matter to us. Use this page to report any concern about a driver's behaviour, vehicle condition, route, or how a trip was handled, whether the trip was completed, cancelled, or did not arrive.\n\n" +
            "Examples of what you can report include unsafe or aggressive driving, rude or inappropriate conduct, overcharging or fare disputes, a vehicle that did not match the booking, or any safety incident during the trip.",
        },
        {
          id: "how-to-report",
          heading: "How to report a concern",
          body:
            `If you have a concern about driver conduct or safety on a recent trip, contact us at ${businessInfo.email} or ${businessInfo.phone}. Include your booking reference, the trip date, and a short description so we can review it.`,
        },
      ],
    },
  },
};

export const companyServices = defaultCompanyContent.website.services;
export const companyArticles = defaultCompanyContent.website.articles;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown, fallback: string) {
  return typeof value === "string" ? value : fallback;
}

function asBoolean(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

function asServiceIcon(value: unknown, fallback: ServiceIcon): ServiceIcon {
  return typeof value === "string" && serviceIconValues.includes(value as ServiceIcon)
    ? (value as ServiceIcon)
    : fallback;
}

function asProcessIcon(value: unknown, fallback: ProcessIcon): ProcessIcon {
  return typeof value === "string" && processIconValues.includes(value as ProcessIcon)
    ? (value as ProcessIcon)
    : fallback;
}

function normalizeHero(value: unknown, fallback: CompanyHeroContent): CompanyHeroContent {
  const record = asRecord(value);

  return {
    eyebrow: asString(record.eyebrow, fallback.eyebrow),
    title: asString(record.title, fallback.title),
    description: asString(record.description, fallback.description),
    primaryActionLabel: asString(record.primaryActionLabel, fallback.primaryActionLabel),
    secondaryActionLabel: asString(record.secondaryActionLabel, fallback.secondaryActionLabel),
  };
}

function normalizeInfoRows(value: unknown, fallback: CompanyInfoRow[]): CompanyInfoRow[] {
  const source = Array.isArray(value) && value.length > 0 ? value : fallback;

  return source.map((item, index) => {
    const record = asRecord(item);
    const fallbackItem = fallback[index] ?? fallback[0];

    return {
      id: asString(record.id, fallbackItem.id),
      label: asString(record.label, fallbackItem.label),
      value: asString(record.value, fallbackItem.value),
    };
  });
}

function normalizeIntro(value: unknown, fallback: CompanySectionIntro): CompanySectionIntro {
  const record = asRecord(value);

  return {
    eyebrow: asString(record.eyebrow, fallback.eyebrow),
    title: asString(record.title, fallback.title),
    description: asString(record.description, fallback.description),
  };
}

function normalizeServices(value: unknown, fallback: CompanyService[]): CompanyService[] {
  const source = Array.isArray(value) && value.length > 0 ? value : fallback;

  return source.map((item, index) => {
    const record = asRecord(item);
    const fallbackItem = fallback[index] ?? fallback[0];

    return {
      id: asString(record.id, fallbackItem.id),
      title: asString(record.title, fallbackItem.title),
      eyebrow: asString(record.eyebrow, fallbackItem.eyebrow),
      description: asString(record.description, fallbackItem.description),
      metric: asString(record.metric, fallbackItem.metric),
      icon: asServiceIcon(record.icon, fallbackItem.icon),
      published: asBoolean(record.published, fallbackItem.published),
    };
  });
}

function normalizeProcessSteps(value: unknown, fallback: CompanyProcessStep[]): CompanyProcessStep[] {
  const source = Array.isArray(value) && value.length > 0 ? value : fallback;

  return source.map((item, index) => {
    const record = asRecord(item);
    const fallbackItem = fallback[index] ?? fallback[0];

    return {
      id: asString(record.id, fallbackItem.id),
      label: asString(record.label, fallbackItem.label),
      title: asString(record.title, fallbackItem.title),
      text: asString(record.text, fallbackItem.text),
      icon: asProcessIcon(record.icon, fallbackItem.icon),
    };
  });
}

function normalizeArticles(value: unknown, fallback: CompanyArticle[]): CompanyArticle[] {
  const source = Array.isArray(value) && value.length > 0 ? value : fallback;
  const managedArticleIds = new Set(["using-fixed-fare"]);

  const normalized = source.map((item, index) => {
    const record = asRecord(item);
    const fallbackItem = fallback[index] ?? fallback[0];
    const legacyBody = Array.isArray(record.body)
      ? record.body.filter((bodyItem) => typeof bodyItem === "string").join("\n\n")
      : record.body;

    return {
      id: asString(record.id, fallbackItem.id),
      title: asString(record.title, fallbackItem.title),
      category: asString(record.category, fallbackItem.category),
      date: asString(record.date, fallbackItem.date),
      readTime: asString(record.readTime, fallbackItem.readTime),
      excerpt: asString(record.excerpt, fallbackItem.excerpt),
      body: asString(legacyBody, fallbackItem.body),
      published: asBoolean(record.published, fallbackItem.published),
    };
  });
  const normalizedById = new Map(normalized.map((article) => [article.id, article]));
  const fallbackIds = new Set(fallback.map((article) => article.id));

  return [
    ...fallback.map((fallbackArticle) =>
      managedArticleIds.has(fallbackArticle.id)
        ? fallbackArticle
        : normalizedById.get(fallbackArticle.id) ?? fallbackArticle,
    ),
    ...normalized.filter((article) => !fallbackIds.has(article.id)),
  ];
}

function normalizeSections(value: unknown, fallback: EditableContentSection[]): EditableContentSection[] {
  const source = Array.isArray(value) && value.length > 0 ? value : fallback;
  const managedPolicySectionIds = new Set([
    "business-details",
    "who-we-are",
    "collection-statement",
    "information-we-collect",
    "google-ads",
    "analytics-measurement",
    "analytics-storage",
    "cookies-local-storage",
    "fares-payment",
    "payment-policy",
    "refund-policy",
    "fare-status",
    "fare-calculation",
    "night-pricing",
    "fare-breakdown",
    "included-excluded",
    "fixed-metered",
    "payment-options",
    "online-authorization",
    "driver-payment",
    "payment-amount",
  ]);

  const normalized = source.map((item, index) => {
    const record = asRecord(item);
    const fallbackItem = fallback[index] ?? fallback[0];

    return {
      id: asString(record.id, fallbackItem.id),
      heading: asString(record.heading, fallbackItem.heading),
      body: asString(record.body, fallbackItem.body),
    };
  });
  const normalizedById = new Map(normalized.map((section) => [section.id, section]));
  const fallbackIds = new Set(fallback.map((section) => section.id));

  return [
    ...fallback.map((fallbackSection) =>
      managedPolicySectionIds.has(fallbackSection.id)
        ? fallbackSection
        : normalizedById.get(fallbackSection.id) ?? fallbackSection,
    ),
    ...normalized.filter((section) => !fallbackIds.has(section.id)),
  ];
}

function normalizePage(value: unknown, fallback: EditablePageContent): EditablePageContent {
  const record = asRecord(value);

  return {
    title: asString(record.title, fallback.title),
    eyebrow: asString(record.eyebrow, fallback.eyebrow),
    updated: asString(record.updated, fallback.updated),
    imageUrl: asString(record.imageUrl, fallback.imageUrl),
    imageAlt: asString(record.imageAlt, fallback.imageAlt),
    sections: normalizeSections(record.sections, fallback.sections),
  };
}

function normalizeWebsite(value: unknown, fallback: CompanyWebsiteContent): CompanyWebsiteContent {
  const record = asRecord(value);

  return {
    hero: normalizeHero(record.hero, fallback.hero),
    infoRows: normalizeInfoRows(record.infoRows, fallback.infoRows),
    servicesIntro: normalizeIntro(record.servicesIntro, fallback.servicesIntro),
    services: normalizeServices(record.services, fallback.services),
    processSteps: normalizeProcessSteps(record.processSteps, fallback.processSteps),
    articlesIntro: normalizeIntro(record.articlesIntro, fallback.articlesIntro),
    articles: normalizeArticles(record.articles, fallback.articles),
    footerText: asString(record.footerText, fallback.footerText),
  };
}

export function normalizeCompanyContent(value: unknown): CompanyContent {
  const record = asRecord(value);
  const pages = asRecord(record.pages);

  return {
    website: normalizeWebsite(record.website, defaultCompanyContent.website),
    pages: {
      about: normalizePage(pages.about, defaultCompanyContent.pages.about),
      privacy: {
        ...normalizePage(pages.privacy, defaultCompanyContent.pages.privacy),
        updated: defaultCompanyContent.pages.privacy.updated,
      },
      terms: {
        ...normalizePage(pages.terms, defaultCompanyContent.pages.terms),
        updated: defaultCompanyContent.pages.terms.updated,
      },
      fare: {
        ...normalizePage(pages.fare, defaultCompanyContent.pages.fare),
        updated: defaultCompanyContent.pages.fare.updated,
      },
      payment: {
        ...normalizePage(pages.payment, defaultCompanyContent.pages.payment),
        updated: defaultCompanyContent.pages.payment.updated,
      },
      cookies: normalizePage(pages.cookies, defaultCompanyContent.pages.cookies),
      refund: {
        ...normalizePage(pages.refund, defaultCompanyContent.pages.refund),
        updated: defaultCompanyContent.pages.refund.updated,
      },
      cancellation: normalizePage(pages.cancellation, defaultCompanyContent.pages.cancellation),
      driverBehaviour: normalizePage(
        pages.driverBehaviour,
        defaultCompanyContent.pages.driverBehaviour,
      ),
    },
  };
}

export function cloneCompanyContent(content: CompanyContent): CompanyContent {
  return normalizeCompanyContent(content);
}
