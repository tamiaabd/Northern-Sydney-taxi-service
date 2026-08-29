// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingDetailsStep, PaymentReviewStep } from "./steps";
import { StepIndicator } from "./step-indicator";
import { calculateFareBreakdown, getStepIssues, useBookingStore } from "../store/booking-store";

vi.mock("@/features/analytics/client", () => ({
  trackTaxiFormStarted: vi.fn(),
}));

describe("future booking date and time", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-18T02:30:15.000Z"));
    act(() => useBookingStore.getState().resetBooking());
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("prefills an empty future booking five minutes ahead and preserves an existing selection", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Book for Later" }));

    const scheduledAt = screen.getByLabelText("Pickup Date & Time (Sydney time)");
    expect((scheduledAt as HTMLInputElement).value).toBe("2026-08-18T12:35");

    fireEvent.click(screen.getByRole("button", { name: "Book for Now" }));
    fireEvent.click(screen.getByRole("button", { name: "Book for Later" }));

    expect((scheduledAt as HTMLInputElement).value).toBe("2026-08-18T12:35");
  });

  it("opens the native date and time picker from the pencil button", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Book for Later" }));

    const scheduledAt = screen.getByLabelText("Pickup Date & Time (Sydney time)");
    const showPicker = vi.fn();
    Object.defineProperty(scheduledAt, "showPicker", { value: showPicker });

    fireEvent.click(screen.getByRole("button", { name: "Edit pickup date and time" }));

    expect(showPicker).toHaveBeenCalledOnce();
  });

  it("uses the reassurance for an empty time and keeps the past-time error", () => {
    act(() => useBookingStore.getState().setBookingType("later"));
    act(() => useBookingStore.getState().setScheduledAt(""));
    expect(getStepIssues(useBookingStore.getState(), 1)).toContain(
      "You can change your pickup time at any time.",
    );

    act(() => useBookingStore.getState().setScheduledAt("2026-08-18T12:29"));
    expect(getStepIssues(useBookingStore.getState(), 1)).toContain(
      "Pickup time can't be in the past.",
    );
  });
});

describe("compact booking detail controls", () => {
  beforeEach(() => {
    act(() => useBookingStore.getState().resetBooking());
  });

  afterEach(cleanup);

  it("starts each trip option collapsed with accessible disclosure relationships", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    const passengerButton = screen.getByRole("button", { name: "Passengers — 1" });
    const luggageButton = screen.getByRole("button", { name: "Luggage — 0" });
    const vehicleButton = screen.getByRole("button", { name: "Vehicle — Sedan" });

    expect(passengerButton.getAttribute("aria-expanded")).toBe("false");
    expect(passengerButton.getAttribute("aria-controls")).toBe("passengers-selector-panel");
    expect(luggageButton.getAttribute("aria-expanded")).toBe("false");
    expect(luggageButton.getAttribute("aria-controls")).toBe("luggage-selector-panel");
    expect(vehicleButton.getAttribute("aria-expanded")).toBe("false");
    expect(vehicleButton.getAttribute("aria-controls")).toBe("vehicle-selector-panel");
    expect(document.getElementById("passengers-selector-panel")?.hidden).toBe(true);
    expect(document.getElementById("luggage-selector-panel")?.hidden).toBe(true);
    expect(document.getElementById("vehicle-selector-panel")?.hidden).toBe(true);
    expect(document.getElementById("passengers-selector-panel")?.classList.contains("hidden"))
      .toBe(true);
    expect(document.getElementById("luggage-selector-panel")?.classList.contains("hidden"))
      .toBe(true);
    expect(document.getElementById("vehicle-selector-panel")?.classList.contains("hidden"))
      .toBe(true);
  });

  it("keeps only one trip option open and updates compact summaries", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Passengers — 1" }));
    const passengerPanel = document.getElementById("passengers-selector-panel")!;
    fireEvent.click(within(passengerPanel).getByRole("button", { name: "8" }));

    expect(screen.getByRole("button", { name: "Passengers — 8" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Vehicle — 11 seater" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Luggage — 0" }));
    const luggagePanel = document.getElementById("luggage-selector-panel")!;
    expect(passengerPanel.hidden).toBe(true);
    expect(luggagePanel.hidden).toBe(false);
    expect(passengerPanel.classList.contains("hidden")).toBe(true);
    expect(luggagePanel.classList.contains("hidden")).toBe(false);
    fireEvent.click(within(luggagePanel).getByRole("button", { name: "2" }));
    expect(screen.getByRole("button", { name: "Luggage — 2" })).toBeTruthy();
  });

  it("keeps driver notes optional and requires legal acceptance in step one", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    const notesButton = screen.getByRole("button", { name: /Add driver notes/ });
    expect(notesButton.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(notesButton);
    fireEvent.change(screen.getByLabelText("Notes for driver"), {
      target: { value: "Please wait near the side entrance." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Driver notes added/ }));

    expect(useBookingStore.getState().notes).toBe("Please wait near the side entrance.");
    expect(screen.getByRole("button", { name: /Driver notes added/ }).getAttribute("aria-expanded"))
      .toBe("false");
    expect(getStepIssues(useBookingStore.getState(), 1)).toContain(
      "Accept the collection statement, privacy notice, fare policy, and terms.",
    );

    fireEvent.click(screen.getByRole("checkbox", { name: "Accept legal terms" }));
    expect(getStepIssues(useBookingStore.getState(), 1)).not.toContain(
      "Accept the collection statement, privacy notice, fare policy, and terms.",
    );
  });

  it("exposes the selected booking time through aria-pressed", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    const nowButton = screen.getByRole("button", { name: "Book for Now" });
    const laterButton = screen.getByRole("button", { name: "Book for Later" });
    expect(nowButton.getAttribute("aria-pressed")).toBe("true");
    expect(laterButton.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(laterButton);
    expect(nowButton.getAttribute("aria-pressed")).toBe("false");
    expect(laterButton.getAttribute("aria-pressed")).toBe("true");
  });
});

describe("three-step progress", () => {
  afterEach(cleanup);

  it("shows payment and review as the third and final step", () => {
    render(<StepIndicator step={3} />);

    expect(screen.getByText("Step 3 of 3")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Payment and review" })).toBeTruthy();
  });
});

describe("fare estimate and online authorization disclosure", () => {
  beforeEach(() => {
    act(() => useBookingStore.getState().resetBooking());
    act(() => {
      const state = useBookingStore.getState();
      state.setPickup({
        id: "pickup",
        label: "Sydney CBD",
        address: "Sydney NSW",
        lat: -33.8688,
        lng: 151.2093,
      });
      state.setDestination({
        id: "destination",
        label: "North Sydney",
        address: "North Sydney NSW",
        lat: -33.839,
        lng: 151.207,
      });
      state.setRouteMetrics(30_000, 30, "35 mins");
      state.setPaymentMethod("online");
    });
  });

  afterEach(cleanup);

  it("shows a range separately from the exact online authorization", () => {
    const state = useBookingStore.getState();
    const fareBreakdown = calculateFareBreakdown({
      pickup: state.pickup,
      destination: state.destination,
      fixedPrice: state.fixedPrice,
      routeDistanceMeters: state.routeDistanceMeters,
      routeDistanceKm: state.routeDistanceKm,
      vehicle: state.vehicle,
      passengerCount: state.passengerCount,
      luggage: state.luggage,
      babySeat: state.babySeat,
      fareConfig: state.fareConfig,
      bookingType: state.bookingType,
      scheduledAt: state.scheduledAt,
      airportTerminalId: state.airportTerminalId,
    })!;

    render(
      <PaymentReviewStep
        pricingPreview={{
          estimateLowerCents: 9_000,
          estimateUpperCents: 10_500,
          estimateVersion: "fare_estimate_v1",
          rideFareCents: 10_372,
          onlinePaymentSurchargePercent: 5,
          onlinePaymentSurchargeCents: 519,
          paymentTotalCents: 10_891,
          routeDistanceMeters: 30_000,
          routeDistanceKm: 30,
          routeDurationText: "35 mins",
          pricingVersion: "v4",
          pricingFingerprint: "test-fingerprint",
          onlinePaymentAvailable: true,
          fareBreakdown,
        }}
      />,
    );

    expect(screen.getAllByText("Est. $90–$105").length).toBeGreaterThan(0);
    expect(screen.getByText("Online card surcharge (5%)")).toBeTruthy();
    expect(screen.getByText("$5.19")).toBeTruthy();
    expect(screen.getByText("Amount authorized online")).toBeTruthy();
    expect(screen.getByText("$108.91")).toBeTruthy();
  });
});
