// A return booking is dispatched as two jobs: the booking itself (the outbound
// leg) and a linked return job for the trip back. Each job has its own pickup
// time, status, rider, taxi and one-way fare, so dispatchers can run them
// independently.
//
// The customer still makes ONE booking and ONE payment. Every customer- and
// payment-facing field (fare, rideFareCents, paymentTotalCents, Stripe ids and
// the cancel token) stays on the outbound booking; the return job only carries
// what a driver needs. Pure helpers only, so they can be unit-tested without
// Firebase.

export type TripLeg = "outbound" | "return";

/** Payment status of an online-paid return job: the outbound booking holds the payment. */
export const PAID_WITH_OUTBOUND = "paid_with_outbound" as const;

export interface ReturnTripShape<L> {
  scheduledAt: string;
  pickup: L;
  destination: L;
}

/** Deterministic id, so creating the return job twice (e.g. a webhook retry) is a no-op. */
export function returnJobId(outboundBookingId: string) {
  return `${outboundBookingId}-return`;
}

export function returnJobDisplayId(outboundDisplayId: string) {
  return `${outboundDisplayId}-R`;
}

/**
 * Splits the total return fare into the two jobs' one-way fares. The outbound
 * job takes the odd cent so the two always add back up to the total.
 */
export function splitReturnFareCents(totalCents: number) {
  const returnCents = Math.floor(totalCents / 2);
  return { outboundCents: totalCents - returnCents, returnCents };
}

/** Fields added to the outbound booking once its return job exists. */
export function outboundLegFields(
  outboundBookingId: string,
  outboundDisplayId: string,
  outboundFareCents: number,
) {
  return {
    tripLeg: "outbound" as TripLeg,
    linkedBookingId: returnJobId(outboundBookingId),
    linkedDisplayId: returnJobDisplayId(outboundDisplayId),
    jobFareCents: outboundFareCents,
  };
}

/** The route, time, identity and fare of a return job, taken from the outbound's returnTrip. */
export function returnLegFields<L>(
  outboundBookingId: string,
  outboundDisplayId: string,
  returnTrip: ReturnTripShape<L>,
  returnFareCents: number,
) {
  return {
    pickup: returnTrip.pickup,
    destination: returnTrip.destination,
    stops: [] as L[],
    bookingType: "later" as const,
    scheduledAt: returnTrip.scheduledAt,
    isReturn: false,
    returnTrip: null,
    displayId: returnJobDisplayId(outboundDisplayId),
    tripLeg: "return" as TripLeg,
    linkedBookingId: outboundBookingId,
    linkedDisplayId: outboundDisplayId,
    jobFareCents: returnFareCents,
    fare: returnFareCents / 100,
    amountCents: returnFareCents,
    // The customer manages the trip through the outbound booking only.
    customerCancelToken: null,
    stripeCheckoutSessionId: null,
    stripePaymentIntentId: null,
  };
}
