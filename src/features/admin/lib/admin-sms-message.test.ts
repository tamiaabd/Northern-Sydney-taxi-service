import { describe, expect, it } from "vitest";
import {
  buildAdminBookingSmsMessage,
  formatSmsFare,
  MAX_SMS_MESSAGE_LENGTH,
  toggleReturnFareCents,
} from "@/features/admin/lib/admin-sms-message";

const baseInput = {
  name: "Asad",
  pickup: "Mascot NSW 2020, Australia",
  destinations: ["Cronulla NSW 2230, Australia"],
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
    expect(message).toContain("Luggage: 3");
    expect(message).toContain("Payment: Card");
    expect(message).toContain("📍 Pickup: Mascot NSW 2020, Australia");
    expect(message).toContain("👥 Passengers: 2");
    expect(message).toContain("🚕 Vehicle: Sedan");
    expect(message).toContain("🔁 Trip: One way");
    expect(message).toContain("💲 Fare: $45.67 AUD");
    expect(message).toContain("🚖 A taxi has been assigned. Driver will contact you.");
    expect(message).not.toContain("Instructions:");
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
      name: "N".repeat(100),
      pickup: "P".repeat(100),
      destinations: Array.from({ length: 5 }, (_, index) => `${index + 1}${"D".repeat(99)}`),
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
});

describe("admin SMS fare helpers", () => {
  it("formats cents as AUD", () => {
    expect(formatSmsFare(4567)).toBe("$45.67 AUD");
    expect(formatSmsFare(null)).toBe("$0.00 AUD");
  });

  it("doubles and halves the current fare for Return", () => {
    expect(toggleReturnFareCents(4567, true)).toBe(9134);
    expect(toggleReturnFareCents(9134, false)).toBe(4567);
    expect(toggleReturnFareCents(4567, false)).toBe(2284);
    expect(toggleReturnFareCents(null, true)).toBeNull();
  });
});
