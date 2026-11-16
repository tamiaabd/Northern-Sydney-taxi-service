import type { SiteImageName } from "@/content/images";
import { SERVICE_OPTIONS } from "@/features/booking/lib/service-options";

// Vehicle copy for /fleet.
//
// `name` must match SERVICE_OPTIONS, which is what the booking form offers — the
// assertion at the bottom of this file fails the build if the two ever drift.
// We are a booking service, so these are vehicle types that can be requested,
// not a fleet we own.

export interface FleetVehicle {
  name: string;
  headline: string;
  capacity: string;
  description: string;
  image: SiteImageName;
  /** true when dispatch confirms availability rather than it being a standard option. */
  onRequest: boolean;
}

export const fleetVehicles: FleetVehicle[] = [
  {
    name: "Sedan",
    headline: "Sedan",
    capacity: "Up to 4 passengers",
    description:
      "The standard option for everyday trips. Suits up to four passengers with hand luggage or a couple of cases. The default vehicle when you open the booking form.",
    image: "nst-fleet-sedan",
    onRequest: false,
  },
  {
    name: "Premium",
    headline: "Premium",
    capacity: "Up to 4 passengers",
    description:
      "Same passenger capacity as a sedan, in a higher-specification vehicle. A common choice for client pickups and airport arrivals.",
    image: "nst-fleet-premium-interior",
    onRequest: false,
  },
  {
    name: "Maxi",
    headline: "Maxi (7 seater)",
    capacity: "Up to 7 passengers",
    description:
      "A van-bodied maxi cab for groups, families and trips with more luggage than a sedan will take. Extra passenger charges apply above four passengers.",
    image: "nst-maxi-interior-seating",
    onRequest: false,
  },
  {
    name: "Wheelchair accessible taxi",
    headline: "Wheelchair accessible taxi",
    capacity: "Step-free, ramp-equipped",
    description:
      "A ramp-equipped vehicle for passengers travelling seated in a wheelchair, with floor anchors to secure the chair. Availability is confirmed by dispatch after the request is sent.",
    image: "nst-fleet-accessible-van",
    onRequest: true,
  },
  {
    name: "11 seater",
    headline: "11 seater",
    capacity: "Up to 11 passengers",
    description:
      "The largest option, and the one the form keeps available for eight or more passengers. Extra passenger charges apply above eight. Availability is confirmed by dispatch.",
    image: "nst-maxi-eleven-seater-rear",
    onRequest: true,
  },
];

// Guard against /fleet advertising a vehicle the booking form cannot actually offer.
const bookableNames = new Set<string>(SERVICE_OPTIONS.map((option) => option.name));

for (const vehicle of fleetVehicles) {
  if (!bookableNames.has(vehicle.name)) {
    throw new Error(
      `/fleet lists "${vehicle.name}", which is not in SERVICE_OPTIONS. Update one or the other.`,
    );
  }
}
