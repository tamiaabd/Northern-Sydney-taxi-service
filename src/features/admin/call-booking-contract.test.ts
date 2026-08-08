import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const functionsSourceUrl = new URL("../../../functions/src/index.ts", import.meta.url);
const smsPanelSourceUrl = new URL("./components/admin-sms-panel.tsx", import.meta.url);
const dashboardSourceUrl = new URL("./components/admin-dashboard.tsx", import.meta.url);

describe("call booking callable contract", () => {
  it("creates an authenticated accepted booking and linked SMS in one batch", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const callable = source.slice(
      source.indexOf("export const createCallBookingWithSms"),
      source.indexOf("export const retrySmsJob"),
    );

    expect(callable).toContain("await assertAdmin(request.auth?.uid)");
    expect(callable).toContain("await assertManualSmsRateLimit(uid)");
    expect(callable).toContain('bookingSource: "call_booking"');
    expect(callable).toContain('status: "accepted"');
    expect(callable).toContain('paymentMethod: "pay_to_driver"');
    expect(callable).toContain('"booking_status"');
    expect(callable).toContain("luggage: payload.luggage");
    expect(callable).toContain("callBookingPaymentType: payload.callBookingPaymentType");
    expect(callable).toContain('`booking-status-${bookingRef.id}-accepted`');
    expect(callable).toContain("batch.set(bookingRef");
    expect(callable).toContain("batch.set(smsRef");
    expect(callable).toContain("await batch.commit()");
    expect(callable).not.toContain("trySendAdminBookingEmail");
    expect(callable).not.toContain("addInitialOperationalEventsToBatch");
  });

  it("submits all trip data from the SMS form", async () => {
    const source = await readFile(smsPanelSourceUrl, "utf8");

    expect(source).toContain('"createCallBookingWithSms"');
    for (const field of [
      "pickup,",
      "destination,",
      "stops: routeWaypoints",
      "passengerCount,",
      "luggage,",
      "callBookingPaymentType,",
      "vehicle,",
      "isReturn,",
      "fareCents,",
      "routeDistanceKm: routeMetrics.distanceKm",
      "routeDurationText: routeMetrics.durationText",
    ]) {
      expect(source).toContain(field);
    }
  });

  it("validates call-booking luggage and informational payment type", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");

    expect(source).toContain("luggage: readLuggage(input.luggage)");
    expect(source).toContain(
      "callBookingPaymentType: readCallBookingPaymentType(input.callBookingPaymentType)",
    );
    expect(source).toContain('value === "cash" || value === "card" || value === "cabcharge"');
  });

  it("queues each status at most once and includes all customer templates", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");

    expect(source).toContain('`booking-status-${bookingId}-${status}`');
    for (const phrase of [
      "unable to accept your booking request",
      "has been cancelled as requested",
      "for tomorrow has been confirmed",
      "Your future booking",
      "Thank you for travelling with Northern Silver Taxi Sydney",
    ]) {
      expect(source).toContain(phrase);
    }
  });

  it("renders backward-compatible call-booking and unavailable-route labels", async () => {
    const source = await readFile(dashboardSourceUrl, "utf8");

    expect(source).toContain('booking.bookingSource === "call_booking"');
    expect(source).toContain('booking.routeMetricsStatus === "unavailable"');
    expect(source).toContain("Call booking");
    expect(source).toContain("Website booking");
    expect(source).toContain("Route unavailable — manual fare");
  });
});
