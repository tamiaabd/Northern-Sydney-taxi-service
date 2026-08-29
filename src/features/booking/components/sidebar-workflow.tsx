"use client";

import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Phone,
  ShieldCheck,
  XCircle,
  RotateCcw,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/button";
import {
  getStepIssues,
  getStepValidity,
  useBookingStore,
} from "@/features/booking/store/booking-store";
import type {
  BookingCheckoutResult,
  BookingPaymentStatus,
  BookingPricingPreview,
  BookingRequestPayload,
  BookingStatus,
  Location,
} from "@/features/booking/types/booking";
import {
  BookingDetailsStep,
  ContactDetailsStep,
  PaymentReviewStep,
} from "@/features/booking/components/steps";
import { StepIndicator } from "@/features/booking/components/step-indicator";
import { useRouteMetrics } from "@/features/booking/hooks/use-route-metrics";
import { CABCHARGE_TTSS_PAYMENT_LABEL } from "@/features/booking/lib/payment-labels";
import { normalizeContactPhone } from "@/features/booking/lib/phone-number";
import { businessInfo } from "@/features/company-content/business-info";
import { EditableCopy } from "@/features/company-content/components/editable-copy";
import { useCompanyContent } from "@/features/company-content/use-company-content";
import { trackContactConversion } from "@/lib/google-ads";
import {
  getAnalyticsSessionIdForBooking,
  trackTaxiCallClick,
  trackTaxiFunnelStep,
} from "@/features/analytics/client";

const FINAL_STEP = 3;

function formatFareCents(cents: number) {
  return (cents / 100).toFixed(2);
}

function formatStoredEstimate(booking: BookingCheckoutResult) {
  const lower = booking.estimateLowerCents ?? booking.fareBreakdown?.estimateLowerCents;
  const upper = booking.estimateUpperCents ?? booking.fareBreakdown?.estimateUpperCents;
  if (typeof lower !== "number" || typeof upper !== "number") {
    return `Fare recorded at $${booking.fare.toFixed(2)} ${booking.currency}`;
  }
  return `Est. $${(lower / 100).toFixed(0)}–$${(upper / 100).toFixed(0)}`;
}

const statusLabels: Record<BookingStatus, string> = {
  payment_pending: "Payment pending",
  pending: "Pending",
  accepted: "Accepted",
  rejected: "Rejected",
  completed: "Completed",
  cancelled: "Canceled",
  tomorrow: "Tomorrow",
  future: "Future",
};

const paymentStatusLabels: Record<BookingPaymentStatus, string> = {
  checkout_created: "Checkout started",
  authorized: "Payment authorized",
  expired: "Checkout expired",
  authorization_cancelled: "Authorization released",
  capturing: "Capturing payment",
  captured: "Payment captured",
  capture_failed: "Capture failed",
  payment_failed: "Payment failed",
  pay_to_driver: "Pay to driver",
};

const statusHeadings: Record<BookingStatus, string> = {
  payment_pending: "Payment authorization",
  pending: "Booking requested",
  accepted: "Booking accepted",
  rejected: "Booking rejected",
  completed: "Booking completed",
  cancelled: "Booking canceled",
  tomorrow: "Booking set for tomorrow",
  future: "Booking set for future",
};

const statusMessages: Record<BookingStatus, string> = {
  payment_pending: "Complete the secure Stripe checkout to send this request to dispatch.",
  pending: `Your ${businessInfo.name} request has been sent to dispatch.`,
  accepted: `Dispatch accepted your ${businessInfo.name} request.`,
  rejected: "Dispatch rejected this booking request.",
  completed: "This booking has been marked completed.",
  cancelled: "This booking has been canceled.",
  tomorrow: "Dispatch has marked this booking for tomorrow.",
  future: "Dispatch has marked this booking for a future pickup.",
};

const statusStyles: Record<BookingStatus, string> = {
  payment_pending: "border-blue-200 bg-blue-50 text-blue-950",
  pending: "border-amber-200 bg-amber-50 text-amber-900",
  accepted: "border-emerald-200 bg-emerald-50 text-emerald-900",
  rejected: "border-red-200 bg-red-50 text-red-900",
  completed: "border-navy/20 bg-navy/5 text-navy",
  cancelled: "border-slate-200 bg-slate-100 text-slate-700",
  tomorrow: "border-sky-200 bg-sky-50 text-sky-950",
  future: "border-violet-200 bg-violet-50 text-violet-950",
};

interface SidebarWorkflowProps {
  onRequestGoogleMapsLoad?: () => void;
}

export function SidebarWorkflow({ onRequestGoogleMapsLoad }: SidebarWorkflowProps) {
  const { isCalculating: isRouteCalculating, routeError } = useRouteMetrics();
  const { content } = useCompanyContent();
  const driverBehaviour = content.pages.driverBehaviour;
  const bookingState = useBookingStore(
    useShallow((state) => ({
      airportMode: state.airportMode,
      airportDirection: state.airportDirection,
      airportTerminalId: state.airportTerminalId,
      babySeat: state.babySeat,
      bookingType: state.bookingType,
      bookFullVehicle: state.bookFullVehicle,
      contact: state.contact,
      destination: state.destination,
      fare: state.fare,
      fixedPrice: state.fixedPrice,
      flightNumber: state.flightNumber,
      legalAccepted: state.legalAccepted,
      luggage: state.luggage,
      nextStep: state.nextStep,
      notes: state.notes,
      passengerCount: state.passengerCount,
      paymentMethod: state.paymentMethod,
      pickup: state.pickup,
      previousStep: state.previousStep,
      resetBooking: state.resetBooking,
      routeDistanceKm: state.routeDistanceKm,
      routeDistanceMeters: state.routeDistanceMeters,
      scheduledAt: state.scheduledAt,
      setSubmittedBooking: state.setSubmittedBooking,
      step: state.step,
      stops: state.stops,
      submittedBooking: state.submittedBooking,
      vehicle: state.vehicle,
    })),
  );
  const panelRef = useRef<HTMLDivElement>(null);
  const hasMountedRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [isRetryingCheckout, setIsRetryingCheckout] = useState(false);
  const [checkoutCompleted, setCheckoutCompleted] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [pricingPreview, setPricingPreview] = useState<BookingPricingPreview | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [previewRevision, setPreviewRevision] = useState(0);
  const checkoutAttemptIdRef = useRef<string | null>(null);
  const checkoutRetryRequestIdRef = useRef<string | null>(null);
  const submittedBooking = bookingState.submittedBooking;
  const submittedCheckoutUrl = submittedBooking?.checkoutUrl;
  const setSubmittedBookingSnapshot = useBookingStore((state) => state.setSubmittedBookingSnapshot);
  const requestSent = Boolean(submittedBooking);
  const submittedStatus = submittedBooking?.status ?? "pending";
  const submittedPaymentStatus = submittedBooking?.paymentStatus ?? "checkout_created";
  const submittedPaymentLabel =
    submittedBooking?.paymentMethod === "cabcharge"
      ? CABCHARGE_TTSS_PAYMENT_LABEL
      : paymentStatusLabels[submittedPaymentStatus];
  const isCheckoutActive =
    requestSent &&
    submittedStatus === "payment_pending" &&
    submittedPaymentStatus !== "expired" &&
    submittedPaymentStatus !== "payment_failed" &&
    submittedPaymentStatus !== "authorization_cancelled";
  const isCurrentStepValid = getStepValidity(bookingState);
  const canCancelSubmittedBooking =
    Boolean(submittedBooking?.cancelToken) &&
    submittedPaymentStatus !== "capturing" &&
    submittedPaymentStatus !== "captured" &&
    (submittedStatus === "payment_pending" ||
      submittedStatus === "pending" ||
      submittedStatus === "accepted" ||
      submittedStatus === "tomorrow" ||
      submittedStatus === "future");
  const isBookingValid = getStepValidity(bookingState, FINAL_STEP);
  const stepIssues = getStepIssues(bookingState);
  const primaryActionLabel =
    bookingState.paymentMethod === "online" ? "Continue to payment" : "Send booking request";
  const previewAllowsCheckout =
    Boolean(pricingPreview) &&
    !isPreviewing &&
    (bookingState.paymentMethod !== "online" || pricingPreview?.onlinePaymentAvailable === true);

  const buildBookingPayload = useCallback((): BookingRequestPayload | null => {
    if (!bookingState.pickup || !bookingState.destination) return null;
    const normalizedPhone = normalizeContactPhone(bookingState.contact);
    const submittedContact =
      normalizedPhone.status === "valid"
        ? {
            ...bookingState.contact,
            countryIso: normalizedPhone.countryIso,
            countryCode: normalizedPhone.countryCode,
            phone: normalizedPhone.phone,
            phoneE164: normalizedPhone.e164,
          }
        : {
            name: bookingState.contact.name,
            countryCode: bookingState.contact.countryCode,
            phone: bookingState.contact.phone.trim(),
            email: bookingState.contact.email,
            ...(bookingState.contact.countryIso
              ? { countryIso: bookingState.contact.countryIso }
              : {}),
          };

    return {
      analyticsSessionId: getAnalyticsSessionIdForBooking(),
      pickup: bookingState.pickup,
      destination: bookingState.destination,
      stops: bookingState.stops
        .map((slot) => slot.location)
        .filter((location): location is Location => location !== null),
      bookingType: bookingState.bookingType,
      scheduledAt: bookingState.bookingType === "later" ? bookingState.scheduledAt : null,
      fixedPrice: bookingState.fixedPrice,
      paymentMethod: bookingState.paymentMethod,
      onlinePaymentType: bookingState.paymentMethod === "online" ? "stripe_card" : null,
      vehicle: bookingState.vehicle,
      passengerCount: bookingState.passengerCount,
      luggage: bookingState.luggage,
      bookFullVehicle: bookingState.bookFullVehicle,
      babySeat: bookingState.babySeat,
      airportDirection:
        bookingState.airportMode && bookingState.airportTerminalId
          ? bookingState.airportDirection
          : null,
      airportTerminalId:
        bookingState.airportMode && bookingState.airportTerminalId
          ? bookingState.airportTerminalId
          : null,
      clientEstimatedFareCents: Math.round(bookingState.fare * 100),
      contact: submittedContact,
      notes: [
        bookingState.airportDirection === "pickup" && bookingState.flightNumber.trim()
          ? `Flight: ${bookingState.flightNumber.trim()}`
          : "",
        bookingState.notes,
      ]
        .filter(Boolean)
        .join("\n"),
      legalAccepted: bookingState.legalAccepted,
    };
  }, [bookingState]);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    panelRef.current?.scrollIntoView({
      behavior: prefersReduced ? "auto" : "smooth",
      block: "start",
    });
  }, [bookingState.step]);

  useEffect(() => {
    let cancelled = false;
    if (bookingState.step !== FINAL_STEP || !isBookingValid) {
      checkoutAttemptIdRef.current = null;
      queueMicrotask(() => {
        if (!cancelled) {
          setPricingPreview(null);
          setIsPreviewing(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    const payload = buildBookingPayload();
    if (!payload) return;
    checkoutAttemptIdRef.current = null;
    queueMicrotask(() => {
      if (!cancelled) {
        setPricingPreview(null);
        setIsPreviewing(true);
      }
    });

    import("@/features/booking/lib/booking-service")
      .then(({ previewBookingPayment }) => previewBookingPayment(payload))
      .then((preview) => {
        if (!cancelled) {
          setPricingPreview(preview);
          setSubmitError(preview.onlinePaymentUnavailableReason ?? null);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setSubmitError(error instanceof Error ? error.message : "Unable to verify the fare estimate.");
        }
      })
      .finally(() => {
        if (!cancelled) setIsPreviewing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bookingState.step, buildBookingPayload, isBookingValid, previewRevision]);

  useEffect(() => {
    if (bookingState.step === 2) trackTaxiFunnelStep("contact_details");
    if (bookingState.step === 3) trackTaxiFunnelStep("review_payment");
  }, [bookingState.step]);

  useEffect(() => {
    if (!confirmCancelOpen) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setConfirmCancelOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmCancelOpen]);

  useEffect(() => {
    if (!submittedBooking?.bookingId) {
      return;
    }

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    import("@/features/booking/lib/booking-service")
      .then(({ subscribeToBookingStatus }) => {
        if (cancelled || !submittedBooking?.bookingId) {
          return;
        }

        unsubscribe = subscribeToBookingStatus(
          submittedBooking.bookingId,
          ({ status, paymentStatus }) => {
            setSubmittedBookingSnapshot(status, paymentStatus);
          },
          (error) => {
            setStatusError(error.message);
          },
        );
      })
      .catch((error) => {
        if (!cancelled) {
          setStatusError(error instanceof Error ? error.message : "Unable to watch booking status.");
        }
      });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [setSubmittedBookingSnapshot, submittedBooking?.bookingId]);

  async function handlePrimaryAction() {
    setSubmitError(null);

    if (bookingState.step < FINAL_STEP) {
      bookingState.nextStep();
      return;
    }

    if (!isBookingValid || !bookingState.pickup || !bookingState.destination) {
      return;
    }

    const payload = buildBookingPayload();
    if (!payload || !pricingPreview || !previewAllowsCheckout) return;
    checkoutAttemptIdRef.current ??=
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `checkout-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    setIsSubmitting(true);

    try {
      const { createBookingCheckout } = await import("@/features/booking/lib/booking-service");
      const result = await createBookingCheckout({
        ...payload,
        acknowledgedPricingFingerprint: pricingPreview.pricingFingerprint,
        acknowledgedPaymentTotalCents: pricingPreview.paymentTotalCents,
        checkoutAttemptId: checkoutAttemptIdRef.current,
      });

      bookingState.setSubmittedBooking(result);
      setCancelError(null);
      setCheckoutCompleted(false);
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
      }
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Unable to send booking request.");
      checkoutAttemptIdRef.current = null;
      setPreviewRevision((current) => current + 1);
    } finally {
      setIsSubmitting(false);
    }
  }

  function resetFlow() {
    bookingState.resetBooking();
    setSubmitError(null);
    setStatusError(null);
    setCancelError(null);
    setCheckoutCompleted(false);
  }

  async function handleCancelBooking() {
    setConfirmCancelOpen(false);

    if (!submittedBooking?.bookingId || !submittedBooking.cancelToken || isCancelling) {
      return;
    }

    setIsCancelling(true);
    setCancelError(null);

    try {
      const { cancelBooking } = await import("@/features/booking/lib/booking-service");
      const result = await cancelBooking(submittedBooking.bookingId, submittedBooking.cancelToken);

      setSubmittedBookingSnapshot(result.status, result.paymentStatus);
    } catch (error) {
      setCancelError(error instanceof Error ? error.message : "Unable to cancel this booking.");
    } finally {
      setIsCancelling(false);
    }
  }

  async function handleRetryCheckout() {
    if (!submittedBooking?.bookingId || !submittedBooking.cancelToken || isRetryingCheckout) return;
    checkoutRetryRequestIdRef.current ??=
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `retry-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setIsRetryingCheckout(true);
    setSubmitError(null);
    try {
      const { retryBookingCheckout } = await import("@/features/booking/lib/booking-service");
      const result = await retryBookingCheckout(
        submittedBooking.bookingId,
        submittedBooking.cancelToken,
        checkoutRetryRequestIdRef.current,
      );
      bookingState.setSubmittedBooking(result);
      if (result.checkoutUrl) window.location.assign(result.checkoutUrl);
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : "Unable to restart secure payment.");
    } finally {
      setIsRetryingCheckout(false);
    }
  }

  return (
    <div ref={panelRef} className="flex flex-col scroll-mt-24">
      {confirmCancelOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-booking-title"
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
        >
          <div
            className="absolute inset-0 bg-navy/40"
            aria-hidden="true"
            onClick={() => setConfirmCancelOpen(false)}
          />
          <div className="relative w-full max-w-sm rounded-lg border border-slate-200 bg-white p-5 shadow-panel">
            <h2 id="cancel-booking-title" className="text-lg font-bold text-navy">
              Cancel this booking?
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              This releases your booking request and can&apos;t be undone.
            </p>
            <div className="mt-5 flex gap-3">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                autoFocus
                onClick={() => setConfirmCancelOpen(false)}
              >
                Keep booking
              </Button>
              <Button
                type="button"
                className="flex-1 bg-red-600 text-white hover:bg-red-700"
                onClick={handleCancelBooking}
                disabled={isCancelling}
              >
                Cancel booking
              </Button>
            </div>
          </div>
        </div>
      )}
      <div>
        <StepIndicator step={bookingState.step} />

        <div className="px-4 py-5 sm:px-6 sm:py-6">
          {requestSent ? (
            isCheckoutActive ? (
              <div className="space-y-5">
                <div className={`rounded-md border p-4 ${statusStyles.payment_pending}`}>
                  <h2 className="font-bold">{statusHeadings.payment_pending}</h2>
                  <p className="mt-2 text-sm leading-6">{statusMessages.payment_pending}</p>
                  {submittedBooking && (
                    <div className="mt-3 grid gap-2 rounded-md bg-white/70 p-3 text-sm">
                      <div className="flex justify-between gap-3">
                        <span className="font-semibold">Estimated ride fare</span>
                        <span>{formatStoredEstimate(submittedBooking)}</span>
                      </div>
                      {typeof submittedBooking.onlinePaymentSurchargeCents === "number" && (
                        <div className="flex justify-between gap-3">
                          <span className="font-semibold">Online card surcharge</span>
                          <span>+${formatFareCents(submittedBooking.onlinePaymentSurchargeCents)}</span>
                        </div>
                      )}
                      {typeof submittedBooking.paymentTotalCents === "number" && (
                        <div className="flex justify-between gap-3 font-bold">
                          <span>Amount authorized online</span>
                          <span>${formatFareCents(submittedBooking.paymentTotalCents)}</span>
                        </div>
                      )}
                      <div className="flex justify-between gap-3">
                        <span className="font-semibold">Payment</span>
                        <span>{submittedPaymentLabel}</span>
                      </div>
                    </div>
                  )}
                </div>
                {submittedCheckoutUrl && (
                  <Button
                    type="button"
                    className="w-full"
                    onClick={() => {
                      window.location.assign(submittedCheckoutUrl);
                    }}
                  >
                    Continue to secure payment
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                )}
                {canCancelSubmittedBooking && (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full border-red-200 text-red-900 hover:bg-red-50"
                    onClick={() => setConfirmCancelOpen(true)}
                    disabled={isCancelling}
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    {isCancelling ? "Cancelling..." : "Cancel booking"}
                  </Button>
                )}
                {checkoutCompleted && (
                  <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-900">
                    Confirming payment authorization with dispatch...
                  </div>
                )}
                {statusError && (
                  <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-900">
                    {statusError}
                  </div>
                )}
                {cancelError && (
                  <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-900">
                    {cancelError}
                  </div>
                )}
                <Button type="button" variant="outline" className="w-full" onClick={resetFlow}>
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  New booking
                </Button>
              </div>
            ) : (
              <div className="space-y-5">
                <div className={`rounded-md border p-5 ${statusStyles[submittedStatus]}`}>
                  <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
                  <h2 className="mt-3 text-xl font-bold">{statusHeadings[submittedStatus]}</h2>
                  <p className="mt-2 text-sm leading-6">{statusMessages[submittedStatus]}</p>
                  {submittedBooking && (
                    <div className="mt-4 grid gap-2 rounded-md bg-white/70 p-3 text-sm">
                      <div className="flex justify-between gap-3">
                        <span className="font-semibold">Current status</span>
                        <span>{statusLabels[submittedStatus]}</span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="font-semibold">Payment</span>
                        <span>{submittedPaymentLabel}</span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="font-semibold">Reference</span>
                        <span className="font-mono">
                          {submittedBooking.displayId ?? submittedBooking.bookingId}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="font-semibold">Estimated ride fare</span>
                        <span>{formatStoredEstimate(submittedBooking)}</span>
                      </div>
                      {submittedBooking.paymentMethod === "online" &&
                        typeof submittedBooking.paymentTotalCents === "number" && (
                          <div className="flex justify-between gap-3">
                            <span className="font-semibold">Online payment total</span>
                            <span>${formatFareCents(submittedBooking.paymentTotalCents)}</span>
                          </div>
                        )}
                      <div className="flex justify-between gap-3">
                        <span className="font-semibold">Distance</span>
                        <span>{submittedBooking.routeDistanceKm.toFixed(1)} km</span>
                      </div>
                    </div>
                  )}
                </div>
                {statusError && (
                  <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-900">
                    {statusError}
                  </div>
                )}
                {cancelError && (
                  <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-900">
                    {cancelError}
                  </div>
                )}
                {canCancelSubmittedBooking && (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full border-red-200 text-red-900 hover:bg-red-50"
                    onClick={() => setConfirmCancelOpen(true)}
                    disabled={isCancelling}
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    {isCancelling ? "Cancelling..." : "Cancel booking"}
                  </Button>
                )}
                {(submittedPaymentStatus === "expired" ||
                  submittedPaymentStatus === "payment_failed") &&
                  submittedBooking?.cancelToken && (
                    <Button
                      type="button"
                      className="w-full"
                      onClick={handleRetryCheckout}
                      disabled={isRetryingCheckout}
                    >
                      {isRetryingCheckout ? "Preparing payment..." : "Retry secure payment"}
                    </Button>
                  )}
                {submittedStatus === "completed" && (
                  <div className="rounded-md border border-navy/15 bg-navy/5 p-4">
                    <div className="flex items-center gap-2 text-navy">
                      <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                      <h3 className="text-base font-bold">{driverBehaviour.title}</h3>
                    </div>
                    <div className="mt-3 space-y-3 text-sm leading-6 text-slate-600">
                      {driverBehaviour.sections.map((section) => (
                        <div key={section.id}>
                          <p className="font-semibold text-navy">{section.heading}</p>
                          <EditableCopy
                            body={section.body}
                            paragraphClassName="mt-1 text-sm leading-6 text-slate-600"
                            listClassName="mt-1 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-600"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <Button type="button" variant="outline" className="w-full" onClick={resetFlow}>
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  New booking
                </Button>
              </div>
            )
          ) : (
            <div className="space-y-4 min-h-[460px]">
              {bookingState.step === 1 ? (
                <BookingDetailsStep onRequestGoogleMapsLoad={onRequestGoogleMapsLoad ?? noop} />
              ) : (
                bookingState.step === FINAL_STEP ? (
                  <PaymentReviewStep
                    pricingPreview={pricingPreview}
                    isPreviewing={isPreviewing}
                  />
                ) : (
                  <ContactDetailsStep />
                )
              )}
              {bookingState.step === 1 && (
                <RouteStatusNotice
                  hasPickup={Boolean(bookingState.pickup)}
                  hasDestination={Boolean(bookingState.destination)}
                  hasRoute={bookingState.routeDistanceKm !== null}
                  isCalculating={isRouteCalculating}
                  routeError={routeError}
                />
              )}
              {!isCurrentStepValid && stepIssues.length > 0 && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  <p className="font-semibold">Before continuing</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    {stepIssues.map((issue) => (
                      <li key={issue}>{issue}</li>
                    ))}
                  </ul>
                </div>
              )}
              {submitError && (
                <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-900">
                  {submitError}
                </div>
              )}
            </div>
          )}
        </div>

        {!requestSent && (
          <div className="border-t border-slate-200 px-4 py-4 sm:px-6">
            <BookingActionsFooter
              isSubmitting={isSubmitting}
              isBookingValid={isBookingValid && previewAllowsCheckout}
              isCurrentStepValid={isCurrentStepValid}
              onPreviousStep={bookingState.previousStep}
              onPrimaryAction={handlePrimaryAction}
              primaryActionLabel={primaryActionLabel}
              step={bookingState.step}
            />
          </div>
        )}
      </div>
    </div>
  );
}

const noop = () => {};

interface RouteStatusNoticeProps {
  hasPickup: boolean;
  hasDestination: boolean;
  hasRoute: boolean;
  isCalculating: boolean;
  routeError: string | null;
}

function RouteStatusNotice({
  hasPickup,
  hasDestination,
  hasRoute,
  isCalculating,
  routeError,
}: RouteStatusNoticeProps) {
  function handleTaxiCall() {
    trackContactConversion();
    trackTaxiCallClick();
  }

  const hasBothLocations = hasPickup && hasDestination;

  if (hasBothLocations && routeError) {
    return (
      <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">{routeError}</p>
        <a
          href={`tel:${businessInfo.phone}`}
          onClick={handleTaxiCall}
          className="mt-3 inline-flex h-9 items-center justify-center gap-2 rounded-md bg-navy px-3 text-sm font-semibold text-white transition-colors hover:bg-[#073B70]"
        >
          <Phone className="h-4 w-4" aria-hidden="true" />
          Call {businessInfo.phoneDisplay}
        </a>
      </div>
    );
  }

  if (!hasBothLocations) {
    return (
      <p className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
        Enter pickup and destination to calculate your route.
      </p>
    );
  }

  if (isCalculating || !hasRoute) {
    return (
      <p className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-navy">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Calculating route...
      </p>
    );
  }

  return (
    <p className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-600">
      Fare estimate shown at final review.
    </p>
  );
}

interface BookingActionsFooterProps {
  isBookingValid: boolean;
  isCurrentStepValid: boolean;
  isSubmitting: boolean;
  onPreviousStep: () => void;
  onPrimaryAction: () => void;
  primaryActionLabel: string;
  step: number;
}

function BookingActionsFooter({
  isBookingValid,
  isCurrentStepValid,
  isSubmitting,
  onPreviousStep,
  onPrimaryAction,
  primaryActionLabel,
  step,
}: BookingActionsFooterProps) {
  return (
    <div className="flex gap-3">
      <Button
        type="button"
        variant="outline"
        className="flex-1"
        onClick={onPreviousStep}
        disabled={step === 1 || isSubmitting}
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back
      </Button>
      <Button
        type="button"
        className="flex-1"
        onClick={onPrimaryAction}
        disabled={isSubmitting || (step === FINAL_STEP ? !isBookingValid : !isCurrentStepValid)}
      >
        {isSubmitting ? "Preparing..." : step === FINAL_STEP ? primaryActionLabel : "Next"}
        {step < FINAL_STEP && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
      </Button>
    </div>
  );
}
