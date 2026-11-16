// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resumeBookingSubmission } from "./background-submission";
import { useBookingSubmissionStore } from "../store/booking-submission-store";
import { useBookingStore } from "../store/booking-store";
import type { BookingCheckoutResult, BookingPricingPreview, BookingRequestPayload } from "../types/booking";

const mocks = vi.hoisted(() => ({ preview: vi.fn(), create: vi.fn(), conversion: vi.fn() }));
vi.mock("./booking-service", () => ({ previewBookingPayment: mocks.preview, createBookingCheckout: mocks.create }));
vi.mock("@/lib/google-ads", () => ({ trackBookingLeadConversion: mocks.conversion }));

const payload: BookingRequestPayload = {
  websiteId: "northern_silver_taxi",
  pickup: { id: "p", address: "Sydney CBD", label: "City", lat: -33.86, lng: 151.2 },
  destination: { id: "d", address: "Parramatta", label: "Parramatta", lat: -33.81, lng: 151 },
  stops: [], bookingType: "now", scheduledAt: null, isReturn: false, returnTrip: null,
  fixedPrice: true, paymentMethod: "pay_to_driver", vehicle: "Sedan", passengerCount: 1,
  luggage: 0, bookFullVehicle: false, babySeat: false, airportDirection: null, airportTerminalId: null,
  contact: { name: "Jane", countryCode: "+61", countryIso: "AU", phone: "412345678", email: "" },
  notes: "", legalAccepted: true, checkoutAttemptId: "attempt-1",
};
const preview = { pricingFingerprint: "price-1", paymentTotalCents: 5000 } as BookingPricingPreview;
const result: BookingCheckoutResult = {
  bookingId: "booking-1", displayId: "reference-1", status: "pending", paymentStatus: "pay_to_driver",
  paymentMethod: "pay_to_driver", fare: 50, currency: "AUD", routeDistanceKm: 10, routeDurationText: "20 mins",
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

describe("background booking submission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useBookingSubmissionStore.getState().clear();
    useBookingStore.getState().resetBooking();
    mocks.preview.mockResolvedValue(preview);
    mocks.create.mockResolvedValue(result);
  });

  it("keeps a sending request until the server resolves and owns one promise per attempt", async () => {
    const response = deferred<BookingCheckoutResult>();
    mocks.create.mockReturnValue(response.promise);
    useBookingSubmissionStore.getState().begin(payload);
    const first = resumeBookingSubmission();
    expect(resumeBookingSubmission()).toBe(first);
    expect(useBookingSubmissionStore.getState().pending?.status).toBe("sending");
    expect(useBookingStore.getState().submittedBooking).toBeNull();
    await vi.waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
    expect(useBookingSubmissionStore.getState().pending?.payload.acknowledgedPricingFingerprint).toBe("price-1");
    response.resolve(result);
    await first;
    expect(useBookingStore.getState().submittedBooking?.displayId).toBe("reference-1");
    expect(useBookingSubmissionStore.getState().pending).toBeNull();
    expect(mocks.conversion).toHaveBeenCalledOnce();
  });

  it("rehydrates and replays the same acknowledged request after a lost response", async () => {
    mocks.create.mockRejectedValueOnce(new Error("Network interrupted"));
    useBookingSubmissionStore.getState().begin(payload);
    await resumeBookingSubmission();
    expect(useBookingSubmissionStore.getState().pending?.canReview).toBe(false);
    expect(mocks.conversion).not.toHaveBeenCalled();
    const stored = localStorage.getItem("northern-taxi-pending-submission")!;
    useBookingSubmissionStore.getState().clear();
    localStorage.setItem("northern-taxi-pending-submission", stored);
    await useBookingSubmissionStore.persist.rehydrate();
    useBookingSubmissionStore.getState().retry();
    await resumeBookingSubmission();
    expect(mocks.preview).toHaveBeenCalledOnce();
    expect(mocks.create.mock.calls[1][0]).toEqual(mocks.create.mock.calls[0][0]);
    expect(mocks.conversion).toHaveBeenCalledOnce();
  });

  it("preserves the form on failure and allows review when preview fails before creation", async () => {
    useBookingStore.getState().setPickup(payload.pickup);
    mocks.preview.mockRejectedValueOnce(new Error("Route unavailable"));
    useBookingSubmissionStore.getState().begin(payload);
    await resumeBookingSubmission();
    expect(useBookingSubmissionStore.getState().pending?.canReview).toBe(true);
    expect(useBookingStore.getState().pickup).toEqual(payload.pickup);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("allows review only when the server confirms a terminal rejection did not create a booking", async () => {
    mocks.create.mockRejectedValueOnce(Object.assign(new Error("Pricing changed"), { details: { bookingNotCreated: true } }));
    useBookingSubmissionStore.getState().begin(payload);
    await resumeBookingSubmission();
    expect(useBookingSubmissionStore.getState().pending?.canReview).toBe(true);
    expect(useBookingSubmissionStore.getState().pending?.status).toBe("failed");
  });
});
