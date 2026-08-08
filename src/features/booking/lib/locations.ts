import {
  hasGoogleMapsKey,
  loadGoogleMapsLibrary,
} from "@/features/booking/lib/google-maps";
import type { Location, LocationKind } from "@/features/booking/types/booking";

export interface AirportTerminal {
  id: string;
  name: string;
  address: string;
}

// The real, fixed Sydney (Kingsford Smith) Airport terminals. Names are shown
// in the "Airport Pickup" panel; addresses are geocoded to lat/lng for the fare.
export const SYDNEY_AIRPORT_TERMINALS: AirportTerminal[] = [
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
];

export const AUSTRALIAN_PLACE_PRESETS: Location[] = [
  {
    id: "sydney-airport",
    label: "Sydney Airport",
    address: "Sydney Airport, Mascot NSW 2020, Australia",
    lat: -33.9399,
    lng: 151.1753,
    source: "preset",
  },
  {
    id: "sydney-opera-house",
    label: "Sydney Opera House",
    address: "Bennelong Point, Sydney NSW 2000, Australia",
    lat: -33.8568,
    lng: 151.2153,
    source: "preset",
  },
  {
    id: "barangaroo",
    label: "Barangaroo",
    address: "Barangaroo NSW 2000, Australia",
    lat: -33.8608,
    lng: 151.2017,
    source: "preset",
  },
  {
    id: "parramatta",
    label: "Parramatta",
    address: "Parramatta NSW 2150, Australia",
    lat: -33.815,
    lng: 151.0011,
    source: "preset",
  },
  {
    id: "bondi-beach",
    label: "Bondi Beach",
    address: "Bondi Beach NSW 2026, Australia",
    lat: -33.8915,
    lng: 151.2767,
    source: "preset",
  },
];

const SYDNEY_CENTER = {
  lat: -33.8688,
  lng: 151.2093,
};

function hashText(text: string) {
  return text.split("").reduce((total, char) => total + char.charCodeAt(0), 0);
}

export function resolveLocationFromText(
  text: string,
  kind: LocationKind,
): Location | null {
  const normalizedText = text.trim();

  if (!normalizedText) {
    return null;
  }

  const searchText = normalizedText.toLowerCase();
  const preset = AUSTRALIAN_PLACE_PRESETS.find((place) => {
    return (
      place.label.toLowerCase() === searchText ||
      place.address.toLowerCase() === searchText
    );
  });

  if (preset) {
    return preset;
  }

  const seed = hashText(normalizedText);
  const direction = kind === "pickup" ? -1 : 1;
  const latOffset = ((seed % 17) / 1000) * direction;
  const lngOffset = (((seed * 7) % 23) / 1000) * direction;

  return {
    id: `${kind}-${seed}`,
    label: normalizedText,
    address: normalizedText,
    lat: SYDNEY_CENTER.lat + latOffset,
    lng: SYDNEY_CENTER.lng + lngOffset,
    source: "manual",
  };
}

/**
 * Turns a free-text address into a usable {@link Location} for fare/route calc.
 * Geocodes via Google when a Maps key is present; otherwise (or on any failure)
 * returns `fallback` when provided, else the deterministic preset/manual result
 * of {@link resolveLocationFromText}. Always returns a usable Location for a
 * non-empty address.
 */
export async function geocodeAddressToLocation(
  address: string,
  kind: LocationKind,
  fallback?: Location | null,
): Promise<Location | null> {
  const trimmed = address.trim();

  if (!trimmed) {
    return fallback ?? null;
  }

  const manualFallback = fallback ?? resolveLocationFromText(trimmed, kind);

  if (!hasGoogleMapsKey()) {
    return manualFallback;
  }

  try {
    const loaded = await loadGoogleMapsLibrary("geocoding");

    if (!loaded) {
      return manualFallback;
    }

    const geocoder = new google.maps.Geocoder();
    const response = await geocoder.geocode({
      address: trimmed,
      componentRestrictions: { country: "AU" },
    });

    const result = response.results[0];
    const geometry = result?.geometry?.location;

    if (!geometry) {
      return manualFallback;
    }

    return {
      id: result.place_id || `${kind}-${trimmed}`,
      label: result.formatted_address?.split(",")[0] || trimmed,
      address: result.formatted_address || trimmed,
      lat: geometry.lat(),
      lng: geometry.lng(),
      placeId: result.place_id,
      source: "places",
    };
  } catch {
    return manualFallback;
  }
}

export function createMapLocation(
  kind: LocationKind,
  lat: number,
  lng: number,
  formattedAddress?: string,
  placeId?: string,
): Location {
  const roundedLat = lat.toFixed(5);
  const roundedLng = lng.toFixed(5);
  const address = formattedAddress || `${roundedLat}, ${roundedLng}`;

  return {
    id: `${kind}-map-${roundedLat}-${roundedLng}`,
    label: formattedAddress?.split(",")[0] || `${kind === "pickup" ? "Pickup" : "Destination"} pin`,
    address,
    lat,
    lng,
    placeId,
    source: "map",
  };
}

export function createCurrentLocation(
  lat: number,
  lng: number,
  formattedAddress?: string,
  placeId?: string,
): Location {
  const roundedLat = lat.toFixed(5);
  const roundedLng = lng.toFixed(5);
  const address = formattedAddress || `${roundedLat}, ${roundedLng}`;

  return {
    id: `current-${roundedLat}-${roundedLng}`,
    label: formattedAddress?.split(",")[0] || "Current location",
    address,
    lat,
    lng,
    placeId,
    source: "current",
  };
}
