// Terminal facts for the Sydney Airport destination guides (T1, T2, T3).
//
// Every statement here comes from Sydney Airport's own pages, read on the date below.
// Do not add airline-to-terminal lists or rank locations: the airport's pages did not
// state them when checked. Recheck the sources before changing anything here.

export const AIRPORT_TERMINALS_CHECKED_ON = "9 December 2026";

const SOURCES = {
  dropoff: { href: "https://www.sydneyairport.com.au/dropoff", label: "Sydney Airport drop-off rules" },
  pickup: { href: "https://www.sydneyairport.com.au/pickup", label: "Sydney Airport pick-up zones" },
  taxi: { href: "https://www.sydneyairport.com.au/info-sheet/by-taxi-and-rideshare", label: "Sydney Airport taxi and rideshare information" },
  transfer: { href: "https://www.sydneyairport.com.au/info-sheet/get-to-your-next-flight", label: "Sydney Airport terminal transfer options" },
};

export interface AirportTerminalNotes {
  heading: string;
  facts: { title: string; text: string }[];
  sources: { href: string; label: string }[];
}

const domesticTransfer = {
  title: "Getting to T1 International",
  text: "You cannot walk between the domestic and international terminals. Sydney Airport runs a free terminal transfer bus about every 15 minutes between 5.30 am and 10.30 pm, taking about 10 minutes. The Airport Link train between the domestic and international stations takes about 2 minutes.",
};

const domesticShared = [
  {
    title: "Drop-off at departures",
    text: "Drop-offs at both domestic terminals are on the Departures level. The airport allows a stop of no more than one minute, and the driver must stay with the vehicle, so have bags ready to unload.",
  },
  {
    title: "Accessible pick-up",
    text: "There are two accessible kerbside pick-up spaces on the Arrivals level outside each domestic terminal. Tell dispatch about mobility needs when you request your taxi.",
  },
  {
    title: "Arriving and need a taxi",
    text: "Each terminal has its own sheltered taxi rank, and the airport does not allow taxis to pick up away from a rank. For a booked trip from the terminal, follow the collection instructions dispatch confirms with you and the airport's current signs.",
  },
];

export const AIRPORT_TERMINAL_NOTES: Record<string, AirportTerminalNotes> = {
  "sydney-airport-t3": {
    heading: "T3 Domestic drop-off, pick-up and transfers",
    facts: [
      { title: "Terminal address", text: "T3 Domestic is on Qantas Drive, Mascot NSW 2020. Choose T3 in the booking form's airport panel and the terminal address fills in for you." },
      ...domesticShared,
      { title: "Walking to T2", text: "T2 Domestic is about a 5-minute walk from T3 along the pedestrian path through the P1 car park." },
      domesticTransfer,
    ],
    sources: [SOURCES.dropoff, SOURCES.pickup, SOURCES.taxi, SOURCES.transfer],
  },
  "sydney-airport-t2": {
    heading: "T2 Domestic drop-off, pick-up and transfers",
    facts: [
      { title: "Terminal address", text: "T2 Domestic is on Ross Smith Avenue, Mascot NSW 2020. Choose T2 in the booking form's airport panel and the terminal address fills in for you." },
      ...domesticShared,
      { title: "Walking to T3", text: "T3 Domestic is about a 5-minute walk from T2 along the pedestrian path through the P1 car park." },
      domesticTransfer,
    ],
    sources: [SOURCES.dropoff, SOURCES.pickup, SOURCES.taxi, SOURCES.transfer],
  },
  "sydney-airport-t1": {
    heading: "T1 International drop-off, pick-up and transfers",
    facts: [
      { title: "Terminal address", text: "T1 International is on Departure Plaza, Mascot NSW 2020. Choose T1 in the booking form's airport panel and the terminal address fills in for you." },
      {
        title: "Drop-off at departures",
        text: "Drop-offs are on the Departures level at T1. The airport allows a stop of no more than one minute, so have passports and bags ready before you arrive.",
      },
      {
        title: "Arriving and need a taxi",
        text: "Each terminal has its own sheltered taxi rank, and the airport does not allow taxis to pick up away from a rank. For a booked trip from T1, give dispatch your flight number and follow the collection instructions confirmed with you once you have cleared customs.",
      },
      {
        title: "Getting to T2 or T3 Domestic",
        text: "You cannot walk between the international and domestic terminals. The free terminal transfer bus leaves from the Arrivals level outside Arrivals Hall B about every 15 minutes between 5.30 am and 10.30 pm and takes about 10 minutes. The Airport Link train takes about 2 minutes.",
      },
    ],
    sources: [SOURCES.dropoff, SOURCES.taxi, SOURCES.transfer],
  },
};
