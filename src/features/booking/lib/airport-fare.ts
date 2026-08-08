import type { AirportDirection, Location } from "@/features/booking/types/booking";

export const ACTIVE_AIRPORT_TERMINAL_IDS = [
  "t1-international",
  "t2-domestic",
  "t3-domestic",
] as const;

const SYDNEY_AIRPORT_CENTER = {
  lat: -33.9399,
  lng: 151.1753,
};
const SYDNEY_AIRPORT_RECOGNITION_RADIUS_KM = 2;

export function isActiveAirportTerminalId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (ACTIVE_AIRPORT_TERMINAL_IDS as readonly string[]).includes(value)
  );
}

function distanceKm(first: Pick<Location, "lat" | "lng">, second: Pick<Location, "lat" | "lng">) {
  const earthRadiusKm = 6371;
  const latitudeDelta = ((second.lat - first.lat) * Math.PI) / 180;
  const longitudeDelta = ((second.lng - first.lng) * Math.PI) / 180;
  const firstLatitude = (first.lat * Math.PI) / 180;
  const secondLatitude = (second.lat * Math.PI) / 180;
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(firstLatitude) *
      Math.cos(secondLatitude) *
      Math.sin(longitudeDelta / 2) ** 2;

  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export function isRecognizedSydneyAirportLocation(location: Location | null): boolean {
  if (!location) {
    return false;
  }

  if (
    location.id === "sydney-airport" ||
    location.id.startsWith("terminal-")
  ) {
    return true;
  }

  return distanceKm(location, SYDNEY_AIRPORT_CENTER) <= SYDNEY_AIRPORT_RECOGNITION_RADIUS_KM;
}

// Pickup wins when both endpoints are airport locations, enforcing the higher minimum.
export function deriveAirportDirection(
  pickup: Location | null,
  destination: Location | null,
): AirportDirection | null {
  if (isRecognizedSydneyAirportLocation(pickup)) {
    return "pickup";
  }

  if (isRecognizedSydneyAirportLocation(destination)) {
    return "dropoff";
  }

  return null;
}
