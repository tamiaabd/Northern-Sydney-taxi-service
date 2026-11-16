import type { AirportDirection, Location } from "@/features/booking/types/booking";
import { isRecognizedAirportLocation as isRecognizedAirportPoint } from "../../../../functions/src/airports";

export {
  ACTIVE_AIRPORT_TERMINAL_IDS,
  isActiveAirportTerminalId,
} from "../../../../functions/src/airports";

/** True for Sydney Airport or Western Sydney Airport, by preset/terminal id or coordinates. */
export function isRecognizedAirportLocation(location: Location | null): boolean {
  return isRecognizedAirportPoint(location);
}

// Pickup wins when both endpoints are airport locations, enforcing the higher minimum.
export function deriveAirportDirection(
  pickup: Location | null,
  destination: Location | null,
): AirportDirection | null {
  if (isRecognizedAirportLocation(pickup)) {
    return "pickup";
  }

  if (isRecognizedAirportLocation(destination)) {
    return "dropoff";
  }

  return null;
}
