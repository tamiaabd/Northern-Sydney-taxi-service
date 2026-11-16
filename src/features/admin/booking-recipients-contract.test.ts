import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const functionsSourceUrl = new URL("../../../functions/src/index.ts", import.meta.url);
const dashboardSourceUrl = new URL("./components/admin-dashboard.tsx", import.meta.url);
const recipientsSourceUrl = new URL("./components/admin-booking-recipients.tsx", import.meta.url);
const typesSourceUrl = new URL("../booking/types/booking.ts", import.meta.url);
const rulesSourceUrl = new URL("../../../firestore.rules", import.meta.url);

describe("booking recipient contract", () => {
  it("exposes authenticated callable-only recipient management", async () => {
    const [functionsSource, rules] = await Promise.all([
      readFile(functionsSourceUrl, "utf8"),
      readFile(rulesSourceUrl, "utf8"),
    ]);

    for (const callable of [
      "createBookingRecipient",
      "updateBookingRecipient",
      "deleteBookingRecipient",
    ]) {
      const section = functionsSource.slice(
        functionsSource.indexOf(`export const ${callable}`),
        functionsSource.indexOf("});", functionsSource.indexOf(`export const ${callable}`)) + 3,
      );
      expect(section).toContain("await assertAdmin(request.auth?.uid)");
    }

    expect(rules).toContain("match /bookingRecipients/{recipientId}");
    expect(rules).toContain("allow read: if isAdmin()");
    expect(rules).toContain("allow create, update, delete: if false");
  });

  it("validates channels, websites, duplicates, and the active limit", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const validation = source.slice(
      source.indexOf("function readBookingRecipientInput"),
      source.indexOf("export const createManualSmsJob"),
    );

    expect(source).toContain("const MAX_ACTIVE_BOOKING_RECIPIENTS = 25");
    expect(validation).toContain("Select email, SMS, or both.");
    expect(validation).toContain("Select at least one recognised website.");
    expect(validation).toContain("normalizeSmsPhone(rawPhone)");
    expect(validation).toContain("rawEmail.toLowerCase()");
    expect(validation).toContain("recipientWebsitesOverlap");
    expect(validation).toContain('"already-exists"');
    expect(validation).toContain("otherActiveRecipients.length >= MAX_ACTIVE_BOOKING_RECIPIENTS");
  });

  it("fans website bookings out privately and keeps channel-specific fallback", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const notifications = source.slice(
      source.indexOf("function getLegacyAdminBookingEmail"),
      source.indexOf("function buildCustomerBookingEmail"),
    );
    const websiteBooking = source.slice(
      source.indexOf("export const createBookingCheckout"),
      source.indexOf("export const retryBookingCheckout"),
    );
    const callBooking = source.slice(
      source.indexOf("export const createCallBookingWithSms"),
      source.indexOf("export const assignBookingRider"),
    );

    expect(notifications).toContain("recipient.websiteIds.includes(websiteId)");
    expect(notifications).toContain("recipient.channels.email");
    expect(notifications).toContain("recipient.channels.sms");
    expect(notifications).toContain("emailRecipients.length === 0");
    expect(notifications).toContain("trySendLegacyAdminBookingEmail");
    expect(notifications).toContain("Promise.allSettled");
    expect(notifications).toContain("admin-booking-${bookingId}-${recipientId}");
    expect(websiteBooking).toContain("tryNotifyBookingRecipients");
    expect(callBooking).not.toContain("tryNotifyBookingRecipients");
  });

  it("queues concise idempotent SMS jobs within the gateway limit", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const sms = source.slice(
      source.indexOf("function buildBookingRecipientSmsMessage"),
      source.indexOf("async function trySendLegacyAdminBookingEmail"),
    );

    for (const field of ["Reference:", "Pickup time:", "Pickup:", "Destination:", "Fare:"]) {
      expect(sms).toContain(field);
    }
    expect(sms).toContain("ADMIN_BOOKINGS_URL");
    expect(sms).toContain("640");
    expect(sms).toContain("booking-recipient-${bookingId}-${recipient.id}");
    expect(sms).toContain('purpose: "booking_recipient_notification"');
    expect(sms).toContain("jobRef.create");
  });

  it("places the Recipients tab after Call and exposes all management actions", async () => {
    const [dashboard, component, types] = await Promise.all([
      readFile(dashboardSourceUrl, "utf8"),
      readFile(recipientsSourceUrl, "utf8"),
      readFile(typesSourceUrl, "utf8"),
    ]);

    expect(dashboard).toContain('{ value: "call", label: "Call" }, { value: "recipients", label: "Recipients" }');
    expect(dashboard).toContain("<AdminBookingRecipients />");
    for (const callable of [
      "createBookingRecipient",
      "updateBookingRecipient",
      "deleteBookingRecipient",
    ]) {
      expect(component).toContain(`"${callable}"`);
    }
    for (const label of ["Edit", "Pause", "Resume", "Delete"]) {
      expect(component).toContain(label);
    }
    expect(component).toContain("window.confirm");
    expect(types).toContain("export interface BookingRecipient");
    expect(types).toContain("export interface BookingRecipientInput");
  });
});
