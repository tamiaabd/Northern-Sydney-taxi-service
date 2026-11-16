// Admin edits to an existing booking. Pure helpers only, so the rules can be
// unit-tested without Firebase; `updateBookingDetails` in index.ts applies them.

import { PAID_WITH_OUTBOUND, type TripLeg } from "./return-jobs.js";

/** The stored quote; it stops describing the trip once the fare or route changes. */
export const FARE_QUOTE_FIELDS = [
  "fareBreakdown",
  "estimateLowerCents",
  "estimateUpperCents",
  "estimateVersion",
] as const;

const EDITABLE_STATUSES: readonly unknown[] = ["pending", "accepted", "tomorrow", "future"];

interface LocationIdentity {
  address: string;
  lat: number;
  lng: number;
}

export interface BookingEditSnapshot<L extends LocationIdentity = LocationIdentity> {
  name: string;
  phone: string;
  email: string;
  pickup: L;
  destination: L;
  stops: L[];
  bookingType: string;
  scheduledAt: string | null;
  vehicle: string;
  passengerCount: number;
  luggage: number;
  babySeat: boolean;
  notes: string;
  callBookingPaymentType: string | null;
  fareCents: number;
}

interface FareRecord {
  fare?: number;
  jobFareCents?: number;
  rideFareCents?: number;
  paymentTotalCents?: number;
}

export function isEditableBookingStatus(status: unknown) {
  return EDITABLE_STATUSES.includes(status);
}

/** Stripe cannot raise an authorization, so a card-held booking keeps its fare. */
export function isFareLocked(booking: { paymentMethod?: unknown; paymentStatus?: unknown }) {
  return booking.paymentMethod === "online" || booking.paymentStatus === PAID_WITH_OUTBOUND;
}

function isSameLocation(first: LocationIdentity, second: LocationIdentity) {
  return (
    first.address === second.address && first.lat === second.lat && first.lng === second.lng
  );
}

export function isRouteChanged(before: BookingEditSnapshot, after: BookingEditSnapshot) {
  return (
    !isSameLocation(before.pickup, after.pickup) ||
    !isSameLocation(before.destination, after.destination) ||
    before.stops.length !== after.stops.length ||
    before.stops.some((stop, index) => !isSameLocation(stop, after.stops[index]))
  );
}

/** Customer-facing names of the changed fields; empty when nothing changed. */
export function summarizeBookingChanges(before: BookingEditSnapshot, after: BookingEditSnapshot) {
  const checks: Array<[string, boolean]> = [
    ["Passenger name", before.name !== after.name],
    ["Phone", before.phone !== after.phone],
    ["Email", before.email !== after.email],
    ["Route", isRouteChanged(before, after)],
    [
      "Pickup time",
      before.bookingType !== after.bookingType || before.scheduledAt !== after.scheduledAt,
    ],
    ["Vehicle", before.vehicle !== after.vehicle],
    ["Passengers", before.passengerCount !== after.passengerCount],
    ["Luggage", before.luggage !== after.luggage],
    ["Baby seat", before.babySeat !== after.babySeat],
    ["Notes", before.notes !== after.notes],
    ["Payment type", before.callBookingPaymentType !== after.callBookingPaymentType],
    ["Fare", before.fareCents !== after.fareCents],
  ];

  return checks.filter(([, changed]) => changed).map(([label]) => label);
}

function customerTotalFields(record: FareRecord, totalCents: number) {
  return {
    fare: totalCents / 100,
    amountCents: totalCents,
    ...(typeof record.rideFareCents === "number" ? { rideFareCents: totalCents } : {}),
    ...(typeof record.paymentTotalCents === "number" ? { paymentTotalCents: totalCents } : {}),
  };
}

/**
 * The fare fields each job writes when one job's fare changes.
 *
 * Mirrors return-jobs.ts: the outbound job holds the customer total, and each
 * job's `jobFareCents` is the one-way fare, so the two legs always add up.
 */
export function planFareEdit(
  booking: FareRecord & { tripLeg?: TripLeg },
  nextFareCents: number,
  linked: FareRecord | null,
) {
  if (!booking.tripLeg || !linked) {
    return {
      bookingFields: {
        ...customerTotalFields(booking, nextFareCents),
        ...(booking.tripLeg ? { jobFareCents: nextFareCents } : {}),
      },
      linkedFields: null,
    };
  }

  const linkedFareCents = linked.jobFareCents ?? Math.round((linked.fare ?? 0) * 100);
  const totalCents = nextFareCents + linkedFareCents;

  if (booking.tripLeg === "outbound") {
    return {
      bookingFields: { ...customerTotalFields(booking, totalCents), jobFareCents: nextFareCents },
      linkedFields: null,
    };
  }

  return {
    bookingFields: {
      fare: nextFareCents / 100,
      amountCents: nextFareCents,
      jobFareCents: nextFareCents,
    },
    linkedFields: customerTotalFields(linked, totalCents),
  };
}
