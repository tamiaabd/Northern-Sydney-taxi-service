import { describe, expect, it } from "vitest";
import {
  buildAdminBookingSmsMessage,
  formatSmsFare,
  getAdminReturnScheduleError,
  getAdminSmsScheduleBounds,
  getAdminSmsScheduleError,
  MAX_SMS_MESSAGE_LENGTH,
  toggleReturnFareCents,
} from "@/features/admin/lib/admin-sms-message";

const baseInput = {
  websiteId: "northern_silver_taxi" as const,
  name: "Asad",
  pickup: "Mascot NSW 2020, Australia",
  destinations: ["Cronulla NSW 2230, Australia"],
  bookingType: "now" as const,
  scheduledAt: "",
  passengerCount: 2,
  luggage: 3,
  paymentType: "card" as const,
  vehicle: "Sedan",
  isReturn: false,
  fareCents: 4567,
  taxiNumber: "",
  instructions: "",
};

describe("buildAdminBookingSmsMessage", () => {
  it("builds a one-way message and omits optional instructions", () => {
    const message = buildAdminBookingSmsMessage(baseInput);

    expect(message).toContain("Dear Asad,");
    expect(message).toContain("Pickup time: Book for now");
    expect(message).toContain("Luggage: 3");
    expect(message).toContain("Payment: Card");
    expect(message).toContain("📍 Pickup: Mascot NSW 2020, Australia");
    expect(message).toContain("👥 Passengers: 2");
    expect(message).toContain("🚕 Vehicle: Sedan");
    expect(message).toContain("🔁 Trip: One way");
    expect(message).toContain("💲 Fare: $45.67 AUD");
    expect(message).toContain("🚖 Your taxi details will follow. Driver will contact you.");
    expect(message).not.toContain("Instructions:");
  });

  it("includes a scheduled Sydney pickup date and time", () => {
    const message = buildAdminBookingSmsMessage({
      ...baseInput,
      bookingType: "later",
      scheduledAt: "2026-08-20T14:30",
    });

    expect(message).toContain("Pickup time: 2026-08-20 14:30 (Sydney time)");
  });

  it("includes return, instructions, and an assigned taxi number", () => {
    const message = buildAdminBookingSmsMessage({
      ...baseInput,
      isReturn: true,
      fareCents: 9134,
      taxiNumber: "T4796",
      instructions: "Call on arrival",
    });

    expect(message).toContain("🔁 Trip: Return");
    expect(message).toContain("💲 Fare: $91.34 AUD");
    expect(message).toContain("📝 Instructions: Call on arrival");
    expect(message).toContain("🚖 Taxi: T4796. Driver will contact you.");
  });

  it("tells the customer when the return pickup is", () => {
    const northern = buildAdminBookingSmsMessage({
      ...baseInput,
      isReturn: true,
      returnScheduledAt: "2026-08-21T17:45",
    });
    const silverCab = buildAdminBookingSmsMessage({
      ...baseInput,
      websiteId: "silver_cab",
      isReturn: true,
      returnScheduledAt: "2026-08-21T17:45",
    });

    expect(northern).toContain("🔁 Trip: Return, back 2026-08-21 17:45");
    expect(silverCab).toContain("trip: Return, back 2026-08-21 17:45");
  });

  it("keeps a maximal return message within the gateway limit", () => {
    const message = buildAdminBookingSmsMessage({
      websiteId: "northern_silver_taxi",
      name: "N".repeat(100),
      pickup: "P".repeat(100),
      destinations: Array.from({ length: 5 }, (_, index) => `${index + 1}${"D".repeat(99)}`),
      bookingType: "later",
      scheduledAt: "2026-08-20T14:30",
      passengerCount: 11,
      luggage: 7,
      paymentType: "cabcharge",
      vehicle: "V".repeat(100),
      isReturn: true,
      returnScheduledAt: "2026-08-21T17:45",
      fareCents: 999_999,
      taxiNumber: "T".repeat(100),
      instructions: "I".repeat(100),
    });

    expect(message.length).toBeLessThanOrEqual(MAX_SMS_MESSAGE_LENGTH);
  });

  it("includes added destinations in route order", () => {
    const message = buildAdminBookingSmsMessage({
      ...baseInput,
      destinations: [
        "Mascot, NSW 2020, Australia",
        "Cronulla, NSW 2230, Australia",
        "Parramatta, NSW 2150, Australia",
      ],
    });

    expect(message).toContain("📍 Destinations: Mascot → Cronulla → Parramatta");
    expect(message.length).toBeLessThanOrEqual(MAX_SMS_MESSAGE_LENGTH);
  });

  it("truncates long dynamic values and stays within the gateway limit", () => {
    const message = buildAdminBookingSmsMessage({
      websiteId: "northern_silver_taxi",
      name: "N".repeat(100),
      pickup: "P".repeat(100),
      destinations: Array.from({ length: 5 }, (_, index) => `${index + 1}${"D".repeat(99)}`),
      bookingType: "later",
      scheduledAt: "2026-08-20T14:30",
      passengerCount: 11,
      luggage: 7,
      paymentType: "cabcharge",
      vehicle: "V".repeat(100),
      isReturn: true,
      fareCents: 999_999,
      taxiNumber: "T".repeat(100),
      instructions: "I".repeat(100),
    });

    expect(message).toContain(`${"N".repeat(29)}…`);
    expect(message).toContain(`${"P".repeat(44)}…`);
    expect(message).toContain(`${"I".repeat(19)}…`);
    expect(message.length).toBeLessThanOrEqual(MAX_SMS_MESSAGE_LENGTH);
  });

  it("uses concise Silver Cab Sydney copy only for Silver call bookings", () => {
    const message = buildAdminBookingSmsMessage({
      ...baseInput,
      websiteId: "silver_cab",
      taxiNumber: "T4796",
    });

    expect(message).toContain("Silver Cab Sydney");
    expect(message).toContain("Fare: $45.67 AUD");
    expect(message).toContain("Taxi: T4796");
    expect(message).not.toContain("Northern Silver Taxi Sydney");
    expect(message.length).toBeLessThanOrEqual(MAX_SMS_MESSAGE_LENGTH);
  });

  it("uses Airport Taxi branding for Airport Taxi call bookings", () => {
    const message = buildAdminBookingSmsMessage({ ...baseInput, websiteId: "airport_taxi" });
    expect(message).toContain("Your Airport Taxi booking is confirmed.");
    expect(message).not.toContain("Silver Cab Sydney");
    expect(message.length).toBeLessThanOrEqual(MAX_SMS_MESSAGE_LENGTH);
  });

  it("keeps Northern call-booking copy unchanged", () => {
    const message = buildAdminBookingSmsMessage(baseInput);
    expect(message).toContain("Thank you for choosing Northern Silver Taxi Sydney.");
    expect(message).not.toContain("Silver Cab Sydney booking");
  });
});

describe("admin SMS scheduling helpers", () => {
  const now = new Date("2026-08-13T05:00:00.000Z");

  it("builds Sydney datetime-local bounds for the next 90 days", () => {
    expect(getAdminSmsScheduleBounds(now)).toEqual({
      minScheduledAt: "2026-08-13T15:00",
      maxScheduledAt: "2026-11-11T16:00",
    });
  });

  it("requires a valid future Sydney time for Later bookings", () => {
    expect(getAdminSmsScheduleError("now", "", now)).toBeNull();
    expect(getAdminSmsScheduleError("later", "", now)).toBe(
      "Choose a pickup date and time.",
    );
    expect(getAdminSmsScheduleError("later", "2026-08-13T14:59", now)).toBe(
      "Pickup time can't be in the past.",
    );
    expect(getAdminSmsScheduleError("later", "2026-08-20T14:30", now)).toBeNull();
    expect(getAdminSmsScheduleError("later", "2026-11-11T16:01", now)).toBe(
      "Pickup time must be within 90 days.",
    );
  });

  it("rejects a Sydney wall-clock time skipped by daylight saving", () => {
    expect(getAdminSmsScheduleError("later", "2026-10-04T02:30", now)).toBe(
      "Enter a valid pickup date and time.",
    );
  });
});

describe("admin SMS fare helpers", () => {
  it("formats cents as AUD", () => {
    expect(formatSmsFare(4567)).toBe("$45.67 AUD");
    expect(formatSmsFare(null)).toBe("$0.00 AUD");
  });

  it("requires a return time after the outbound pickup and within 90 days", () => {
    const now = new Date("2026-08-20T00:00:00Z"); // 10:00 in Sydney

    expect(getAdminReturnScheduleError("now", "", "", now)).toBe("Choose the return date and time.");
    expect(getAdminReturnScheduleError("now", "", "2026-13-01T10:00", now)).toBe(
      "Enter a valid return date and time.",
    );
    expect(getAdminReturnScheduleError("later", "2026-08-21T12:00", "2026-08-21T11:00", now)).toBe(
      "Return time must be after the outbound pickup.",
    );
    expect(getAdminReturnScheduleError("now", "", "2026-08-20T09:00", now)).toBe(
      "Return time must be after the outbound pickup.",
    );
    expect(getAdminReturnScheduleError("now", "", "2026-12-30T10:00", now)).toBe(
      "Return time must be within 90 days.",
    );
    expect(getAdminReturnScheduleError("later", "2026-08-21T12:00", "2026-08-21T18:00", now)).toBeNull();
  });

  it("doubles and halves the current fare for Return", () => {
    expect(toggleReturnFareCents(4567, true)).toBe(9134);
    expect(toggleReturnFareCents(9134, false)).toBe(4567);
    expect(toggleReturnFareCents(4567, false)).toBe(2284);
    expect(toggleReturnFareCents(null, true)).toBeNull();
  });
});
