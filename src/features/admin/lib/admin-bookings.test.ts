import { describe, expect, it } from "vitest";
import type { BookingRecord } from "@/features/booking/types/booking";
import {
  buildBookingDirectionsUrl,
  formatBookingPickupAt,
  getPlaceText,
  matchesBookingSearch,
} from "./admin-bookings";

function booking(overrides: Partial<BookingRecord> = {}): BookingRecord {
  return {
    id: "abc123",
    displayId: "NST-1042",
    contact: { name: "Sam Lee", countryCode: "+61", phone: "412345678", email: "" },
    pickup: { label: "Chatswood", address: "1 Victoria Ave, Chatswood NSW" },
    destination: { label: "Sydney Airport", address: "Sydney Airport T1, Mascot NSW" },
    ...overrides,
  } as BookingRecord;
}

describe("matchesBookingSearch", () => {
  it("matches everything for an empty search", () => {
    expect(matchesBookingSearch(booking(), "")).toBe(true);
    expect(matchesBookingSearch(booking(), "   ")).toBe(true);
  });

  it.each(["sam", "LEE", "nst-1042", "abc123", "chatswood", "mascot"])("finds %s", (term) => {
    expect(matchesBookingSearch(booking(), term)).toBe(true);
  });

  it.each(["0412 345 678", "412345678", "+61 412 345 678", "(04) 1234 5678", "345 678"])(
    "finds the phone number from %s",
    (term) => {
      expect(matchesBookingSearch(booking(), term)).toBe(true);
    },
  );

  it("also searches the verified number", () => {
    const verified = booking({
      contact: { name: "Sam", countryCode: "", phone: "", phoneE164: "+61499888777", email: "" },
    });

    expect(matchesBookingSearch(verified, "0499 888 777")).toBe(true);
  });

  it("does not treat a reference or a short number as a phone search", () => {
    expect(matchesBookingSearch(booking(), "T412345678")).toBe(false);
    expect(matchesBookingSearch(booking(), "41")).toBe(false);
  });

  it("rejects what does not match", () => {
    expect(matchesBookingSearch(booking(), "parramatta")).toBe(false);
    expect(matchesBookingSearch(booking(), "0499 000 111")).toBe(false);
  });

  it("copes with a call booking that has no contact number", () => {
    const noPhone = booking({
      contact: { name: "", countryCode: "", phone: "", email: "" },
    });

    expect(matchesBookingSearch(noPhone, "0412")).toBe(false);
  });
});

describe("formatBookingPickupAt", () => {
  const now = new Date("2026-09-10T02:00:00Z");

  it("shows the Sydney wall-clock time as booked, without seconds", () => {
    const text = formatBookingPickupAt(booking({ bookingType: "later", scheduledAt: "2026-11-01T09:30" }), now);

    expect(text).toMatch(/Sun/);
    expect(text).toMatch(/1 Nov/);
    expect(text).toMatch(/9:30/);
    expect(text).not.toMatch(/2026|:00/);
  });

  it("adds the year only for another year", () => {
    expect(formatBookingPickupAt(booking({ bookingType: "later", scheduledAt: "2027-01-05T09:30" }), now)).toMatch(/2027/);
  });

  it("names book-now jobs and missing times", () => {
    expect(formatBookingPickupAt(booking({ bookingType: "now", scheduledAt: null }), now)).toBe("Book for now");
    expect(formatBookingPickupAt(booking({ bookingType: "later", scheduledAt: null }), now)).toBe("Not set");
  });
});

describe("getPlaceText", () => {
  it("does not repeat a label the address already contains", () => {
    expect(getPlaceText({ label: "83 Woodville Rd", address: "83 Woodville Rd, Granville NSW 2142" })).toBe(
      "83 Woodville Rd, Granville NSW 2142",
    );
  });

  it("keeps both when they differ, and copes with either missing", () => {
    expect(getPlaceText({ label: "The Star", address: "80 Pyrmont St, Pyrmont" })).toBe(
      "The Star · 80 Pyrmont St, Pyrmont",
    );
    expect(getPlaceText({ label: "The Star", address: "" })).toBe("The Star");
    expect(getPlaceText({ label: "", address: "80 Pyrmont St" })).toBe("80 Pyrmont St");
  });
});

describe("buildBookingDirectionsUrl", () => {
  it("goes from pickup to destination", () => {
    const url = new URL(buildBookingDirectionsUrl(booking()));

    expect(url.origin + url.pathname).toBe("https://www.google.com/maps/dir/");
    expect(url.searchParams.get("api")).toBe("1");
    expect(url.searchParams.get("origin")).toBe("1 Victoria Ave, Chatswood NSW");
    expect(url.searchParams.get("destination")).toBe("Sydney Airport T1, Mascot NSW");
    expect(url.searchParams.has("waypoints")).toBe(false);
  });

  it("keeps every stop in order", () => {
    const withStops = booking({
      stops: [
        { id: "1", label: "Ryde", address: "Ryde NSW" },
        { id: "2", label: "Burwood", address: "Burwood NSW" },
      ],
    } as Partial<BookingRecord>);

    expect(new URL(buildBookingDirectionsUrl(withStops)).searchParams.get("waypoints")).toBe(
      "Ryde NSW|Burwood NSW",
    );
  });
});
