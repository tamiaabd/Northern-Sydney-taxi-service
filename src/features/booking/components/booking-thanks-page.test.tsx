// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingThanksPage } from "./booking-thanks-page";
import { useBookingStore } from "../store/booking-store";
import { useBookingSubmissionStore } from "../store/booking-submission-store";
import type { BookingRequestPayload } from "../types/booking";

vi.mock("./header", () => ({ Header: () => null }));
vi.mock("./booking-confirmation", () => ({ BookingConfirmation: () => <div>Live booking confirmation</div> }));
vi.mock("@/components/marketing/site-image", () => ({ SiteImage: () => null }));
vi.mock("@/features/company-content/components/company-website", () => ({ CompanyFooter: () => null }));
vi.mock("@/features/company-content/components/contact-conversion-link", () => ({ ContactConversionLink: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));

const request = { checkoutAttemptId: "pending-attempt", paymentMethod: "pay_to_driver" } as BookingRequestPayload;

describe("thank-you page submission states", () => {
  beforeEach(async () => {
    act(() => {
      useBookingStore.getState().resetBooking();
      useBookingSubmissionStore.getState().clear();
    });
    await useBookingStore.persist.rehydrate();
    await useBookingSubmissionStore.persist.rehydrate();
  });
  afterEach(cleanup);

  it("shows an immediate thank-you and sending status without claiming dispatch has received it", () => {
    act(() => useBookingSubmissionStore.getState().begin(request));
    render(<BookingThanksPage />);
    expect(screen.getByRole("heading", { name: "Thank you for your booking request." })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Still sending your request");
    expect(screen.queryByText("Live booking confirmation")).toBeNull();
    expect(screen.queryByText("What happens next")).toBeNull();
  });

  it("keeps an ambiguous failure on the same request when retrying", () => {
    act(() => {
      useBookingSubmissionStore.getState().begin(request);
      useBookingSubmissionStore.setState({ pending: { ...useBookingSubmissionStore.getState().pending!, status: "failed", error: "Network interrupted", canReview: false } });
    });
    render(<BookingThanksPage />);
    expect(screen.queryByRole("link", { name: "Review booking" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry sending" }));
    expect(useBookingSubmissionStore.getState().pending?.status).toBe("sending");
    expect(useBookingSubmissionStore.getState().pending?.payload.checkoutAttemptId).toBe("pending-attempt");
  });

  it("allows editing only after a confirmed rejection", () => {
    act(() => {
      useBookingSubmissionStore.getState().begin({ ...request, acknowledgedPricingFingerprint: "old-price" });
      useBookingSubmissionStore.setState({ pending: { ...useBookingSubmissionStore.getState().pending!, status: "failed", error: "Pickup time must be in the future", canReview: true } });
    });
    render(<BookingThanksPage />);
    expect(screen.queryByRole("button", { name: "Retry sending" })).toBeNull();
    const review = screen.getByRole("link", { name: "Review booking" });
    expect(review.getAttribute("href")).toBe("/book");
    review.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(review);
    expect(useBookingSubmissionStore.getState().pending).toBeNull();
  });
});

vi.mock("@/features/booking/components/ride-tracking", () => ({ RideTracking: () => null, useTrackingBookingId: () => null }));
