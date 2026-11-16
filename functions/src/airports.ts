// The airports the booking form serves. Shared by the website (imported directly,
// like fare-pricing) and the Cloud Functions, so client and server always agree on
// which terminal ids are valid and which coordinates count as an airport trip.

export type AirportId = "sydney" | "western-sydney";

export interface AirportTerminal {
  id: string;
  name: string;
  address: string;
}

export interface Airport {
  id: AirportId;
  name: string;
  /** Label in the booking form's airport dropdown and switch link. */
  shortName: string;
  /** Suburb the airport is in. */
  area: string;
  /** Heading above the terminal buttons in the airport panel. */
  panelHint: string;
  /** Terminal (or terminal precinct) coordinates, used for recognition and as a geocoding fallback. */
  lat: number;
  lng: number;
  recognitionRadiusKm: number;
  terminals: AirportTerminal[];
}

interface Point {
  lat: number;
  lng: number;
}

interface IdentifiedPoint extends Point {
  id: string;
}

export const AIRPORTS: Record<AirportId, Airport> = {
  // Sydney (Kingsford Smith) Airport. Terminal addresses are geocoded to lat/lng for the fare.
  sydney: {
    id: "sydney",
    name: "Sydney Airport",
    shortName: "Sydney Airport",
    area: "Mascot",
    panelHint: "Choose terminal (Mascot)",
    lat: -33.9399,
    lng: 151.1753,
    recognitionRadiusKm: 2,
    terminals: [
      {
        id: "t1-international",
        name: "T1 International",
        address: "Sydney Airport T1 International, Departure Plaza, Mascot NSW 2020, Australia",
      },
      {
        id: "t2-domestic",
        name: "T2 Domestic",
        address: "Sydney Airport T2 Domestic, Ross Smith Ave, Mascot NSW 2020, Australia",
      },
      {
        id: "t3-domestic",
        name: "T3 Domestic (Qantas)",
        address: "Sydney Airport T3 Domestic, Qantas Dr, Mascot NSW 2020, Australia",
      },
    ],
  },
  // Western Sydney International (Nancy-Bird Walton) Airport: one terminal for domestic
  // and international flights. Coordinates are Google's rooftop geocode of 40 Nancy Drive.
  // The 2 km radius covers the terminal precinct but not Luddenham village (~2.7 km west).
  "western-sydney": {
    id: "western-sydney",
    name: "Western Sydney International Airport",
    shortName: "Western Sydney Airport",
    area: "Luddenham",
    panelHint: "Terminal — 40 Nancy Drive, Luddenham",
    lat: -33.887206,
    lng: 150.7199018,
    recognitionRadiusKm: 2,
    terminals: [
      {
        id: "wsi-terminal",
        name: "WSI Terminal",
        address:
          "Western Sydney International Airport, 40 Nancy Drive, Luddenham NSW 2745, Australia",
      },
    ],
  },
};

export const AIRPORT_LIST: Airport[] = Object.values(AIRPORTS);

/** Place-preset ids that always mean an airport, regardless of coordinates. */
const AIRPORT_PRESET_IDS = new Set(["sydney-airport", "western-sydney-airport"]);

export const ACTIVE_AIRPORT_TERMINAL_IDS: readonly string[] = AIRPORT_LIST.flatMap((airport) =>
  airport.terminals.map((terminal) => terminal.id),
);

export function isActiveAirportTerminalId(value: unknown): value is string {
  return typeof value === "string" && ACTIVE_AIRPORT_TERMINAL_IDS.includes(value);
}

export function distanceKm(first: Point, second: Point) {
  const earthRadiusKm = 6371;
  const latitudeDelta = ((second.lat - first.lat) * Math.PI) / 180;
  const longitudeDelta = ((second.lng - first.lng) * Math.PI) / 180;
  const firstLatitude = (first.lat * Math.PI) / 180;
  const secondLatitude = (second.lat * Math.PI) / 180;
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(firstLatitude) * Math.cos(secondLatitude) * Math.sin(longitudeDelta / 2) ** 2;

  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export function isRecognizedAirportLocation(location: IdentifiedPoint | null | undefined): boolean {
  if (!location) {
    return false;
  }

  if (AIRPORT_PRESET_IDS.has(location.id) || location.id.startsWith("terminal-")) {
    return true;
  }

  return AIRPORT_LIST.some(
    (airport) => distanceKm(location, airport) <= airport.recognitionRadiusKm,
  );
}
