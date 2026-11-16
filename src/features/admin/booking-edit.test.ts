import { describe, expect, it } from "vitest";
import {
  isEditableBookingStatus,
  isFareLocked,
  isRouteChanged,
  planFareEdit,
  summarizeBookingChanges,
  type BookingEditSnapshot,
} from "../../../functions/src/booking-edit";

const city = { address: "Sydney CBD", lat: -33.86, lng: 151.2 };
const airport = { address: "Sydney Airport", lat: -33.94, lng: 151.17 };
const before: BookingEditSnapshot = {
  name: "Jane",
  phone: "+61412345678",
  email: "jane@example.test",
  pickup: city,
  destination: airport,
  stops: [],
  bookingType: "now",
  scheduledAt: null,
  vehicle: "Sedan",
  passengerCount: 1,
  luggage: 0,
  babySeat: false,
  notes: "",
  callBookingPaymentType: null,
  fareCents: 4000,
};

describe("booking edit rules", () => {
  it.each(["pending", "accepted", "tomorrow", "future"])("allows editing a %s booking", (status) => {
    expect(isEditableBookingStatus(status)).toBe(true);
  });

  it.each(["payment_pending", "completed", "cancelled", "rejected", undefined])(
    "refuses to edit a %s booking",
    (status) => {
      expect(isEditableBookingStatus(status)).toBe(false);
    },
  );

  it("locks the fare only when a card holds the money", () => {
    expect(isFareLocked({ paymentMethod: "online", paymentStatus: "authorized" })).toBe(true);
    expect(isFareLocked({ paymentMethod: "online", paymentStatus: "paid_with_outbound" })).toBe(true);
    expect(isFareLocked({ paymentMethod: "pay_to_driver", paymentStatus: "pay_to_driver" })).toBe(false);
    expect(isFareLocked({ paymentMethod: "cabcharge", paymentStatus: "pay_to_driver" })).toBe(false);
  });

  it("finds no changes in an identical booking", () => {
    expect(summarizeBookingChanges(before, { ...before })).toEqual([]);
  });

  it("ignores stored location details that do not move the pickup", () => {
    const sameRoute = { ...before, pickup: { ...city, id: "other", label: "Other" } as typeof city };
    expect(isRouteChanged(before, sameRoute)).toBe(false);
  });

  it("names each changed field", () => {
    expect(
      summarizeBookingChanges(before, {
        ...before,
        phone: "+61498765432",
        destination: city,
        scheduledAt: "2026-11-01T09:00",
        fareCents: 5000,
      }),
    ).toEqual(["Phone", "Route", "Pickup time", "Fare"]);
  });

  it("treats adding, removing, or changing a stop as a route change", () => {
    expect(isRouteChanged(before, { ...before, stops: [city] })).toBe(true);
    expect(isRouteChanged({ ...before, stops: [city] }, before)).toBe(true);
    expect(isRouteChanged({ ...before, stops: [city] }, { ...before, stops: [airport] })).toBe(true);
  });
});

describe("fare edits", () => {
  it("updates only the fields a one-way booking has", () => {
    expect(planFareEdit({ fare: 40 }, 5500, null)).toEqual({
      bookingFields: { fare: 55, amountCents: 5500 },
      linkedFields: null,
    });
    expect(planFareEdit({ fare: 40, rideFareCents: 4000, paymentTotalCents: 4000 }, 5500, null).bookingFields).toEqual({
      fare: 55,
      amountCents: 5500,
      rideFareCents: 5500,
      paymentTotalCents: 5500,
    });
  });

  it("keeps the customer total on the outbound when its own leg changes", () => {
    const plan = planFareEdit(
      { tripLeg: "outbound", fare: 80, jobFareCents: 4000, rideFareCents: 8000 },
      5000,
      { fare: 40, jobFareCents: 4000 },
    );
    expect(plan).toEqual({
      bookingFields: { fare: 90, amountCents: 9000, rideFareCents: 9000, jobFareCents: 5000 },
      linkedFields: null,
    });
  });

  it("raises the outbound total when the return leg changes", () => {
    const plan = planFareEdit(
      { tripLeg: "return", fare: 40, jobFareCents: 4000 },
      6000,
      { fare: 80, jobFareCents: 4000, rideFareCents: 8000 },
    );
    expect(plan).toEqual({
      bookingFields: { fare: 60, amountCents: 6000, jobFareCents: 6000 },
      linkedFields: { fare: 100, amountCents: 10000, rideFareCents: 10000 },
    });
  });

  it("falls back to the stored fare and survives a missing linked job", () => {
    expect(planFareEdit({ tripLeg: "return", fare: 40 }, 6000, { fare: 80 }).linkedFields).toEqual({
      fare: 140,
      amountCents: 14000,
    });
    expect(planFareEdit({ tripLeg: "outbound", fare: 80 }, 5000, null)).toEqual({
      bookingFields: { fare: 50, amountCents: 5000, jobFareCents: 5000 },
      linkedFields: null,
    });
  });
});
