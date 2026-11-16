"use client";

import { useBookingSubmissionStore } from "../store/booking-submission-store";
import { useBookingStore } from "../store/booking-store";
import { trackBookingLeadConversion } from "@/lib/google-ads";

const activeAttempts = new Map<string, Promise<void>>();

/** A module-owned promise survives form unmounting and React Strict Mode. */
export function resumeBookingSubmission(): Promise<void> {
  const pending = useBookingSubmissionStore.getState().pending;
  const attemptId = pending?.payload.checkoutAttemptId;
  if (!pending || pending.status !== "sending" || !attemptId) return Promise.resolve();
  const active = activeAttempts.get(attemptId);
  if (active) return active;

  const operation = (async () => {
    let payload = pending.payload;
    let sentToServer = Boolean(payload.acknowledgedPricingFingerprint);
    const isCurrent = () =>
      useBookingSubmissionStore.getState().pending?.payload.checkoutAttemptId === attemptId;
    try {
      const { previewBookingPayment, createBookingCheckout } = await import("./booking-service");
      if (!payload.acknowledgedPricingFingerprint) {
        const preview = await previewBookingPayment(payload);
        payload = {
          ...payload,
          acknowledgedPricingFingerprint: preview.pricingFingerprint,
          acknowledgedPaymentTotalCents: preview.paymentTotalCents,
        };
        if (!isCurrent()) return;
        // Persist the acknowledgement before making the request. A lost response
        // must replay the exact same request, rather than obtaining a new price.
        useBookingSubmissionStore.setState({ pending: { ...pending, payload } });
      }
      if (!isCurrent()) return;
      sentToServer = true;
      const result = await createBookingCheckout(payload);
      if (!isCurrent()) return;
      useBookingStore.getState().setSubmittedBooking(result);
      useBookingStore.getState().clearBookingForm();
      useBookingSubmissionStore.getState().clear();
      trackBookingLeadConversion();
    } catch (error) {
      if (!isCurrent()) return;
      const details = error && typeof error === "object" && "details" in error
        ? error.details as { bookingNotCreated?: boolean } | undefined
        : undefined;
      useBookingSubmissionStore.setState({
        pending: {
          ...pending,
          payload,
          status: "failed",
          error: error instanceof Error ? error.message : "Unable to send your booking request.",
          canReview: !sentToServer || details?.bookingNotCreated === true,
        },
      });
    }
  })().finally(() => activeAttempts.delete(attemptId));
  activeAttempts.set(attemptId, operation);
  return operation;
}
