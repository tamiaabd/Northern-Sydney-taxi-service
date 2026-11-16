import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  PAID_WITH_OUTBOUND,
  outboundLegFields,
  returnJobDisplayId,
  returnJobId,
  returnLegFields,
  splitReturnFareCents,
} from "../../../functions/src/return-jobs";
import { splitReturnFareCents as splitInAdminForm } from "@/features/admin/lib/admin-sms-message";

const functionsSourceUrl = new URL("../../../functions/src/index.ts", import.meta.url);

function slice(source: string, start: string, end: string) {
  const from = source.indexOf(start);
  expect(from, `${start} not found`).toBeGreaterThan(-1);
  const to = source.indexOf(end, from + start.length);
  return source.slice(from, to === -1 ? undefined : to);
}

const home = { id: "home", address: "1 Home St, Sydney", label: "Home" };
const airport = { id: "syd", address: "Sydney Airport T1", label: "Airport" };

describe("return job helpers", () => {
  it("splits the total so both jobs add back up, outbound taking the odd cent", () => {
    expect(splitReturnFareCents(9000)).toEqual({ outboundCents: 4500, returnCents: 4500 });
    expect(splitReturnFareCents(9135)).toEqual({ outboundCents: 4568, returnCents: 4567 });
    expect(splitInAdminForm(9135)).toEqual(splitReturnFareCents(9135));
  });

  it("uses deterministic ids so a retried creation is a no-op", () => {
    expect(returnJobId("abc123")).toBe("abc123-return");
    expect(returnJobDisplayId("NST-1042")).toBe("NST-1042-R");
  });

  it("links the outbound booking to its return job", () => {
    expect(outboundLegFields("abc123", "NST-1042", 4568)).toEqual({
      tripLeg: "outbound",
      linkedBookingId: "abc123-return",
      linkedDisplayId: "NST-1042-R",
      jobFareCents: 4568,
    });
  });

  it("builds the return leg from the return trip with no payment or cancel access", () => {
    const leg = returnLegFields(
      "abc123",
      "NST-1042",
      { scheduledAt: "2026-09-14T17:30", pickup: airport, destination: home },
      4567,
    );

    expect(leg).toMatchObject({
      pickup: airport,
      destination: home,
      stops: [],
      bookingType: "later",
      scheduledAt: "2026-09-14T17:30",
      isReturn: false,
      returnTrip: null,
      displayId: "NST-1042-R",
      tripLeg: "return",
      linkedBookingId: "abc123",
      linkedDisplayId: "NST-1042",
      jobFareCents: 4567,
      fare: 45.67,
      amountCents: 4567,
      customerCancelToken: null,
      stripeCheckoutSessionId: null,
      stripePaymentIntentId: null,
    });
    expect(PAID_WITH_OUTBOUND).toBe("paid_with_outbound");
  });
});

describe("return job backend contract", () => {
  it("creates the return job with pay-to-driver website bookings, not card checkouts", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const checkout = slice(source, "export const createBookingCheckout", "export const retryBookingCheckout");

    const plan = slice(checkout, "const returnJob =", "if (returnJob)");
    expect(plan).toContain('payload.paymentMethod === "online"');
    expect(plan).toMatch(/\?\s*null\s*:\s*planReturnJob\(bookingRef\.id, bookingRecord, rideFareCents, status, paymentStatus\)/);
    expect(checkout).toContain("batch.set(getDb().collection(\"bookings\").doc(returnJob.returnJobId)");
  });

  it("creates a card booking's return job once payment is authorized, idempotently", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const webhook = slice(
      source,
      "async function handleCheckoutSessionCompleted",
      "async function handleCheckoutSessionExpired",
    );

    expect(webhook).toContain("PAID_WITH_OUTBOUND");
    expect(webhook).toContain("await transaction.get(returnJobRef)");
    expect(webhook).toContain("!existingReturnJob?.exists");
  });

  it("creates the return job with phone bookings that have a return time", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const callable = slice(source, "export const createCallBookingWithSms", "export const assignBookingRider");
    const reader = slice(source, "function readCallBookingRequest", "function buildCallBookingContact");

    expect(callable).toContain("returnTrip: payload.returnTrip");
    expect(callable).toMatch(
      /planReturnJob\(\s*bookingRef\.id,\s*bookingRecord,\s*payload\.fareCents,\s*"accepted",\s*"pay_to_driver",?\s*\)/,
    );
    expect(reader).toContain("readReturnTrip(input.returnTrip, bookingType, scheduledAt)");
  });

  it("cancels the return job with the trip and never charges it separately", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const customerCancel = slice(source, "export const cancelBooking", "export const updateBookingStatus");
    const statusUpdate = slice(source, "export const updateBookingStatus", "export const stripeWebhook");

    expect(customerCancel).toContain('cancelReturnJobInTransaction(transaction, returnJobRef, nextPaymentStatus, "customer")');
    expect(statusUpdate).toContain("isPayToDriver || isPaidWithOutbound");
    expect(statusUpdate).toContain("await cancelUnpaidReturnJob(booking)");
  });
});
