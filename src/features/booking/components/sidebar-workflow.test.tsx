// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarWorkflow } from "./sidebar-workflow";
import { useBookingStore } from "../store/booking-store";
import { useBookingSubmissionStore } from "../store/booking-submission-store";

const mocks = vi.hoisted(() => ({ push: vi.fn(), preview: vi.fn(), create: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, prefetch: vi.fn() }) }));
vi.mock("../hooks/use-route-metrics", () => ({ useRouteMetrics: () => ({ isCalculating: false, routeError: null }) }));
vi.mock("../lib/booking-service", () => ({ previewBookingPayment: mocks.preview, createBookingCheckout: mocks.create }));
vi.mock("@/features/analytics/client", () => ({ getAnalyticsSessionIdForBooking: vi.fn(), trackTaxiCallClick: vi.fn(), trackTaxiFunnelStep: vi.fn(), trackTaxiFormStarted: vi.fn() }));
vi.mock("@/lib/google-ads", () => ({ trackBookingLeadConversion: vi.fn(), trackContactConversion: vi.fn() }));

describe("booking submission action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    act(() => {
      useBookingSubmissionStore.getState().clear();
      const store = useBookingStore.getState();
      store.resetBooking();
      store.setPickup({ id: "p", address: "Sydney CBD", label: "City", lat: -33.86, lng: 151.2 });
      store.setDestination({ id: "d", address: "Parramatta", label: "Parramatta", lat: -33.81, lng: 151 });
      store.setRouteMetrics(20000, 20, "30 mins");
      store.setContact({ name: "Jane", phone: "412345678" });
    });
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it.each(["pay_to_driver", "cabcharge"] as const)("immediately navigates for %s without awaiting any network request", (method) => {
    act(() => useBookingStore.getState().setPaymentMethod(method));
    render(<SidebarWorkflow />);
    fireEvent.click(screen.getByRole("button", { name: "Send booking request" }));
    expect(mocks.push).toHaveBeenCalledWith("/booking-thanks");
    expect(mocks.preview).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
    const first = useBookingSubmissionStore.getState().pending!;
    expect(first.payload.legalAccepted).toBe(true);
    expect(first.payload.fixedPrice).toBe(true);
    expect(first.payload.contact.name).toBe("Jane");
    fireEvent.click(screen.getByRole("button", { name: "View your pending request" }));
    expect(useBookingSubmissionStore.getState().pending?.payload.checkoutAttemptId).toBe(first.payload.checkoutAttemptId);
  });

  it("keeps invalid details on the form and opens contact errors", () => {
    act(() => useBookingStore.getState().setContact({ name: "", phone: "" }));
    render(<SidebarWorkflow />);
    fireEvent.click(screen.getByRole("button", { name: "Send booking request" }));
    expect(mocks.push).not.toHaveBeenCalled();
    expect(useBookingSubmissionStore.getState().pending).toBeNull();
    expect(screen.getByRole("button", { name: /Contact details/ }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Before sending")).toBeTruthy();
  });

  it("keeps online payment on the form while preparing checkout", async () => {
    act(() => useBookingStore.getState().setPaymentMethod("online"));
    mocks.preview.mockResolvedValue({ pricingFingerprint: "price", paymentTotalCents: 5000, onlinePaymentAvailable: true });
    mocks.create.mockReturnValue(new Promise(() => {}));
    render(<SidebarWorkflow />);
    await act(async () => { await vi.advanceTimersByTimeAsync(501); });
    fireEvent.click(screen.getByRole("button", { name: "Continue to payment" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(mocks.push).not.toHaveBeenCalled();
    expect(useBookingSubmissionStore.getState().pending).toBeNull();
  });
});

vi.mock("@/features/booking/components/ride-tracking", () => ({ RideTracking: () => null, useTrackingBookingId: () => null }));
