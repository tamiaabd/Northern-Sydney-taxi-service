import type { PassengerCount } from "@/features/booking/types/booking";

export const PASSENGER_OPTIONS: PassengerCount[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

export const SERVICE_OPTIONS = [
  {
    name: "Sedan",
    label: "Sedan",
    detail: "Request a cab for up to 4 passengers.",
  },
  {
    name: "Premium",
    label: "Premium",
    detail: "Request a premium cab for up to 4 passengers.",
  },
  {
    name: "Maxi",
    label: "Maxi",
    detail: "Request a maxi cab for up to 7 passengers.",
  },
  {
    name: "Wheelchair accessible taxi",
    label: "Wheelchair accessible taxi",
    detail: "Request only; availability is confirmed by dispatch.",
  },
  {
    name: "11 seater",
    label: "11 seater",
    detail: "Request only; availability is confirmed by dispatch.",
  },
] as const;

export type ServiceName = (typeof SERVICE_OPTIONS)[number]["name"];

export function getPassengerFallbackVehicle(passengerCount: PassengerCount): ServiceName {
  if (passengerCount >= 8) {
    return "11 seater";
  }

  if (passengerCount >= 5) {
    return "Maxi";
  }

  return "Sedan";
}
