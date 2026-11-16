// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultCompanyContent } from "@/features/company-content/content";
import type { BookingCheckoutResult } from "@/features/booking/types/booking";
import { useBookingStore } from "../store/booking-store";
import { BookingConfirmation } from "./booking-confirmation";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/features/company-content/use-company-content", () => ({
  useCompanyContent: () => ({ content: defaultCompanyContent }),
}));

vi.mock("@/features/booking/lib/booking-service", () => ({
  subscribeToBookingStatus: () => () => {},
}));

const baseBooking: BookingCheckoutResult = {
  bookingId: "booking-123",
  displayId: "NST-1042",
  cancelToken: "token",
  status: "pending",
  paymentStatus: "pay_to_driver",
  paymentMethod: "pay_to_driver",
  fare: 104,
  currency: "AUD",
  routeDistanceKm: 30,
  routeDurationText: "35 mins",
  estimateLowerCents: 9_000,
  estimateUpperCents: 10_500,
};

describe("booking confirmation", () => {
  beforeEach(() => {
    localStorage.clear();
    act(() => useBookingStore.getState().resetBooking());
  });

  afterEach(cleanup);

  it("shows the reference, status and estimated fare of the submitted booking", () => {
    act(() => useBookingStore.getState().setSubmittedBooking(baseBooking));
    render(<BookingConfirmation />);

    expect(screen.getByRole("heading", { name: "Booking requested" })).toBeTruthy();
    expect(screen.getByText("NST-1042")).toBeTruthy();
    expect(screen.getByText("Est. $90–$105")).toBeTruthy();
    expect(screen.getByText("Pay to driver")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel booking" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Book another ride" })).toBeTruthy();
  });

  it("hides the cancel button once a booking can no longer be cancelled", () => {
    act(() =>
      useBookingStore.getState().setSubmittedBooking({ ...baseBooking, status: "completed" }),
    );
    render(<BookingConfirmation />);

    expect(screen.queryByRole("button", { name: "Cancel booking" })).toBeNull();
  });

  it("renders nothing without a submitted booking", () => {
    const { container } = render(<BookingConfirmation />);
    expect(container.textContent).toBe("");
  });
});

vi.mock("@/features/booking/components/ride-tracking", () => ({ RideTracking: () => null, useTrackingBookingId: () => null }));
