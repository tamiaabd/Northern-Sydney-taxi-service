import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const functionsSourceUrl = new URL("../../../functions/src/index.ts", import.meta.url);
const smsPanelSourceUrl = new URL("./components/admin-sms-panel.tsx", import.meta.url);
const dashboardSourceUrl = new URL("./components/admin-dashboard.tsx", import.meta.url);
const bookingServiceSourceUrl = new URL("../booking/lib/booking-service.ts", import.meta.url);
const bookingTypesSourceUrl = new URL("../booking/types/booking.ts", import.meta.url);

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
    expect(callable).toContain("bookingType: payload.bookingType");
    expect(callable).toContain("scheduledAt: payload.scheduledAt");
    expect(callable).toContain('"booking_status"');
    expect(callable).toContain("luggage: payload.luggage");
    expect(callable).toContain("callBookingPaymentType: payload.callBookingPaymentType");
    expect(callable).toContain('`booking-status-${bookingRef.id}-accepted`');
    expect(callable).toContain("batch.set(bookingRef");
    expect(callable).toContain("batch.set(smsRef");
    expect(callable).toContain("await batch.commit()");
    expect(callable).toContain("payload.sendEmail");
    expect(callable).not.toContain("tryNotifyBookingRecipients");
    expect(callable).not.toContain("addInitialOperationalEventsToBatch");
  });

  it("submits all trip data from the SMS form", async () => {
    const source = await readFile(smsPanelSourceUrl, "utf8");

    expect(source).toContain('"createCallBookingWithSms"');
    for (const field of [
      "pickup,",
      "destination,",
      "stops: routeWaypoints",
      "bookingType,",
      'scheduledAt: bookingType === "later" ? scheduledAt : null',
      "passengerCount,",
      "luggage,",
      "callBookingPaymentType,",
      "vehicle,",
      "isReturn,",
      "returnTrip:",
      "fareCents,",
      "routeDistanceKm: routeMetrics.distanceKm",
      "routeDurationText: routeMetrics.durationText",
    ]) {
      expect(source).toContain(field);
    }
  });

  it("submits the current fare field value and rebuilds the SMS from that same fare", async () => {
    const source = await readFile(smsPanelSourceUrl, "utf8");

    expect(source).toContain('name="fare"');
    expect(source).toContain('new FormData(event.currentTarget).get("fare")');
    expect(source).toContain("fareCents: submittedFareCents");
    expect(source).toContain("message: submittedMessage");
    expect(source).not.toContain("const [fareCents, setFareCents]");
  });

  it("offers Now/Later scheduling with Sydney bounds and validation", async () => {
    const source = await readFile(smsPanelSourceUrl, "utf8");

    expect(source).toContain('useState<BookingType>("now")');
    expect(source).toContain('type="datetime-local"');
    expect(source).toContain("min={minScheduledAt}");
    expect(source).toContain("max={maxScheduledAt}");
    expect(source).toContain("getAdminSmsScheduleError(bookingType, scheduledAt)");
    expect(source).toContain('bookingType === "later" ? scheduledAt : ""');
  });

  it("validates call-booking luggage and informational payment type", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");

    expect(source).toContain("luggage: readLuggage(input.luggage)");
    expect(source).toContain(
      "callBookingPaymentType: readCallBookingPaymentType(input.callBookingPaymentType)",
    );
    expect(source).toContain("readBookingType(input.bookingType)");
    expect(source).toContain("scheduledAt");
    expect(source).toContain("parseSydneyDateTimeLocal(scheduledAt)");
    expect(source).toContain("90 * 24 * 60 * 60 * 1000");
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

  it("keeps rider assignment and taxi replacement as separate idempotent callables", async () => {
    const [functionsSource, serviceSource, typesSource, dashboardSource] = await Promise.all([
      readFile(functionsSourceUrl, "utf8"),
      readFile(bookingServiceSourceUrl, "utf8"),
      readFile(bookingTypesSourceUrl, "utf8"),
      readFile(dashboardSourceUrl, "utf8"),
    ]);

    for (const callableName of ["assignBookingRider", "updateBookingTaxi"]) {
      expect(functionsSource).toContain(`export const ${callableName}`);
      expect(serviceSource).toContain(`"${callableName}"`);
      expect(dashboardSource).toContain(callableName);
    }

    for (const payloadField of ["bookingId", "requestId", "riderPhone", "taxiNumber"]) {
      expect(serviceSource).toContain(payloadField);
    }

    for (const metadataField of [
      "riderAssignedAt",
      "riderAssignedByUid",
      "riderAssignmentRequestId",
      "taxiNumberUpdatedAt",
      "taxiNumberUpdatedByUid",
      "taxiUpdateRequestId",
    ]) {
      expect(functionsSource).toContain(metadataField);
      expect(typesSource).toContain(metadataField);
    }

    expect(functionsSource).toContain('purpose: "rider_assignment"');
    expect(functionsSource).toContain('purpose: "taxi_update"');
    expect(typesSource).toContain('smsNotification: "queued" | "already_exists" | "unchanged"');
    for (const delivery of ["sms_queued", "email_sent", "no_recipient", "unchanged"]) {
      expect(typesSource).toContain(`"${delivery}"`);
    }
  });

  it("limits rider dispatch content to the approved fields", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const riderMessage = source.slice(
      source.indexOf("function buildRiderAssignmentMessage"),
      source.indexOf("function buildTaxiNumberUpdateMessage"),
    );

    for (const field of [
      "Name:",
      "Pickup time:",
      "Pickup:",
      "Stop ${index + 1}:",
      "Drop-off:",
      "Instructions:",
    ]) {
      expect(riderMessage).toContain(field);
    }
    for (const forbiddenField of ["Fare:", "Payment:", "Phone:", "Passengers:"]) {
      expect(riderMessage).not.toContain(forbiddenField);
    }
    expect(riderMessage).toContain('|| "None"');
    expect(riderMessage).toContain("readSmsMessage(");
    expect(riderMessage).toContain("640");
  });

  it("uses the exact taxi-only message and website email fallback", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const taxiMessage = source.slice(
      source.indexOf("function buildTaxiNumberUpdateMessage"),
      source.indexOf("function buildBookingReceivedMessage"),
    );
    const taxiCallable = source.slice(
      source.indexOf("export const updateBookingTaxi"),
      source.indexOf("export const retrySmsJob"),
    );

    expect(taxiMessage).toContain("Your Taxi no is ${taxiNumber}.");
    expect(taxiCallable).toContain("getBookingSmsPhone(booking)");
    expect(taxiCallable).toContain("getValidBookingEmail(booking)");
    expect(taxiCallable).toContain("payload.sendEmail ? customerEmail : null");
    expect(taxiCallable).toContain('"no_recipient"');
    expect(taxiCallable).toContain('delivery: "email_pending"');
    expect(taxiCallable).toContain('delivery: "email_sent"');
    expect(taxiCallable).toContain("taxiUpdateRequestId");
    expect(taxiCallable).toContain("requestId: payload.requestId");
  });

  it("offers Edit beside both Copy buttons, only for bookings that can change", async () => {
    const source = await readFile(dashboardSourceUrl, "utf8");

    expect(source.match(/canEditBooking\(/g)).toHaveLength(2);
    expect(source.match(/handleEditClick\(/g)).toHaveLength(3);
    expect(source.indexOf("canEditBooking(booking)")).toBeGreaterThan(source.indexOf("handleCopyClick(booking)"));
    expect(source.indexOf("canEditBooking(selectedBooking)")).toBeGreaterThan(
      source.indexOf("handleCopyClick(selectedBooking)"),
    );
  });

  it("asks what to send on every customer-facing admin action", async () => {
    const [dashboard, smsPanel, arrivalForm] = await Promise.all([
      readFile(dashboardSourceUrl, "utf8"),
      readFile(smsPanelSourceUrl, "utf8"),
      readFile(new URL("./components/admin-arrival-form.tsx", import.meta.url), "utf8"),
    ]);

    expect(dashboard.match(/await askNotificationChoice\(/g)).toHaveLength(3);
    for (const handler of ["handleStatusUpdate", "handleTaxiUpdate", "handleRefundPayment"]) {
      const start = dashboard.indexOf(`async function ${handler}`);
      expect(dashboard.slice(start, dashboard.indexOf("\n  }\n", start))).toContain("askNotificationChoice");
    }
    expect(smsPanel).toContain("await askNotificationChoice(");
    expect(arrivalForm).toContain("await askNotificationChoice(");

    const riderHandler = dashboard.slice(
      dashboard.indexOf("async function handleAssignRider"),
      dashboard.indexOf("async function handleTaxiUpdate"),
    );
    expect(riderHandler).not.toContain("askNotificationChoice");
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
