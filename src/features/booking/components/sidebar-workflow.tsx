"use client";

import { ArrowRight, Loader2, Phone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/button";
import {
  getStepIssues,
  getStepValidity,
  useBookingStore,
} from "@/features/booking/store/booking-store";
import type {
  BookingPricingPreview,
  BookingRequestPayload,
  Location,
} from "@/features/booking/types/booking";
import { BookingConsentNotice, BookingDetailsStep } from "@/features/booking/components/steps";
import { useBookingSubmissionStore } from "@/features/booking/store/booking-submission-store";
import { useRouteMetrics } from "@/features/booking/hooks/use-route-metrics";
import { normalizeContactPhone } from "@/features/booking/lib/phone-number";
import { businessInfo } from "@/features/company-content/business-info";
import { CURRENT_WEBSITE_ID } from "@/features/websites/current-website";
import { trackBookingLeadConversion, trackContactConversion } from "@/lib/google-ads";
import {
  getAnalyticsSessionIdForBooking,
  trackTaxiCallClick,
  trackTaxiFunnelStep,
} from "@/features/analytics/client";

// The server price check runs as the customer edits; wait for a pause in typing
// rather than calling the callable on every keystroke.
const PREVIEW_DEBOUNCE_MS = 500;

interface SidebarWorkflowProps {
  onRequestGoogleMapsLoad?: () => void;
}

/**
 * Single-step booking form.
 *
 * Submitting stores the result and moves the customer to /booking-thanks
 * (or to Stripe for online card), which owns the live status view.
 */
export function SidebarWorkflow({ onRequestGoogleMapsLoad }: SidebarWorkflowProps) {
  const router = useRouter();
  useEffect(() => {
    router.prefetch("/booking-thanks");
  }, [router]);
  const { isCalculating: isRouteCalculating, routeError } = useRouteMetrics();
  const bookingState = useBookingStore(
    useShallow((state) => ({
      airportMode: state.airportMode,
      airportDirection: state.airportDirection,
      airportTerminalId: state.airportTerminalId,
      babySeat: state.babySeat,
      bookingType: state.bookingType,
      bookFullVehicle: state.bookFullVehicle,
      bumpStepAdvanceAttempt: state.bumpStepAdvanceAttempt,
      contact: state.contact,
      destination: state.destination,
      fare: state.fare,
      fixedPrice: state.fixedPrice,
      flightNumber: state.flightNumber,
      legalAccepted: state.legalAccepted,
      luggage: state.luggage,
      notes: state.notes,
      passengerCount: state.passengerCount,
      paymentMethod: state.paymentMethod,
      pickup: state.pickup,
      routeDistanceKm: state.routeDistanceKm,
      routeDistanceMeters: state.routeDistanceMeters,
      scheduledAt: state.scheduledAt,
      isReturn: state.isReturn,
      returnScheduledAt: state.returnScheduledAt,
      returnPickup: state.returnPickup,
      returnDestination: state.returnDestination,
      setSubmittedBooking: state.setSubmittedBooking,
      step: state.step,
      stops: state.stops,
      submittedBooking: state.submittedBooking,
      stepAdvanceAttempt: state.stepAdvanceAttempt,
      vehicle: state.vehicle,
    })),
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const pendingSubmission = useBookingSubmissionStore((state) => state.pending);
  const submitLock = useRef(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pricingPreview, setPricingPreview] = useState<BookingPricingPreview | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [previewRevision, setPreviewRevision] = useState(0);
  const checkoutAttemptIdRef = useRef<string | null>(null);
  const funnelTrackedRef = useRef(false);
  const validationState = { ...bookingState, legalAccepted: true };
  const isBookingValid = getStepValidity(validationState);
  const stepIssues = getStepIssues(validationState);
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
      websiteId: CURRENT_WEBSITE_ID,
      analyticsSessionId: getAnalyticsSessionIdForBooking(),
      pickup: bookingState.pickup,
      destination: bookingState.destination,
      stops: bookingState.stops
        .map((slot) => slot.location)
        .filter((location): location is Location => location !== null),
      bookingType: bookingState.bookingType,
      scheduledAt: bookingState.bookingType === "later" ? bookingState.scheduledAt : null,
      isReturn: bookingState.isReturn,
      returnTrip:
        bookingState.isReturn && bookingState.returnPickup && bookingState.returnDestination
          ? {
              scheduledAt: bookingState.returnScheduledAt,
              pickup: bookingState.returnPickup,
              destination: bookingState.returnDestination,
            }
          : null,
      fixedPrice: true,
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
      notes: bookingState.airportMode && bookingState.airportDirection === "pickup" && bookingState.flightNumber.trim()
          ? `Flight: ${bookingState.flightNumber.trim()}`
          : "",
      legalAccepted: true,
    };
  }, [bookingState]);

  // Server price check: required before submitting, but never shown in the form.
  useEffect(() => {
    let cancelled = false;
    checkoutAttemptIdRef.current = null;

    if (!isBookingValid || bookingState.paymentMethod !== "online" || pendingSubmission) {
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

    queueMicrotask(() => {
      if (!cancelled) {
        setPricingPreview(null);
        setIsPreviewing(true);
      }
    });

    const timer = window.setTimeout(() => {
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
            setSubmitError(
              error instanceof Error ? error.message : "Unable to verify the fare estimate.",
            );
          }
        })
        .finally(() => {
          if (!cancelled) setIsPreviewing(false);
        });
    }, PREVIEW_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [buildBookingPayload, isBookingValid, previewRevision, bookingState.paymentMethod, pendingSubmission]);

  // With one step, "reached review" means the form first became complete.
  useEffect(() => {
    if (!isBookingValid || funnelTrackedRef.current) return;
    funnelTrackedRef.current = true;
    trackTaxiFunnelStep("contact_details");
    trackTaxiFunnelStep("review_payment");
  }, [isBookingValid]);

  async function handlePrimaryAction() {
    if (pendingSubmission || useBookingSubmissionStore.getState().pending) {
      router.push("/booking-thanks");
      return;
    }
    if (submitLock.current) return;
    setSubmitError(null);

    if (!isBookingValid || !bookingState.pickup || !bookingState.destination) {
      // Reveals the field-level errors and opens the contact panel if needed.
      bookingState.bumpStepAdvanceAttempt();
      return;
    }

    const payload = buildBookingPayload();
    if (!payload) return;
    checkoutAttemptIdRef.current ??=
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `checkout-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    if (payload.paymentMethod !== "online") {
      const started = useBookingSubmissionStore.getState().begin({
        ...payload,
        checkoutAttemptId: checkoutAttemptIdRef.current,
      });
      if (started) useBookingStore.getState().clearSubmittedBooking();
      router.push("/booking-thanks");
      return;
    }
    if (!pricingPreview || !previewAllowsCheckout) return;

    submitLock.current = true;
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
      trackBookingLeadConversion();
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      router.push("/booking-thanks");
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Unable to send booking request.");
      checkoutAttemptIdRef.current = null;
      setPreviewRevision((current) => current + 1);
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  }

  const isCheckingFare = bookingState.paymentMethod === "online" && isBookingValid && !previewAllowsCheckout && !submitError;
  const buttonLabel = isSubmitting
    ? "Preparing..."
    : isCheckingFare && isPreviewing
      ? "Checking route..."
      : primaryActionLabel;

  return (
    <div className="flex flex-col scroll-mt-24">
      {(bookingState.submittedBooking || pendingSubmission) && (
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 sm:px-6">
          You have a booking request in progress.{" "}
          <Link
            href="/booking-thanks"
            className="font-semibold text-navy underline underline-offset-4 hover:text-[#073B70]"
          >
            View its status
          </Link>
        </div>
      )}

      <div className="px-4 py-5 sm:px-6 sm:py-6">
        <div className="space-y-3">
          <BookingDetailsStep onRequestGoogleMapsLoad={onRequestGoogleMapsLoad ?? noop} />
          <RouteStatusNotice
            hasPickup={Boolean(bookingState.pickup)}
            hasDestination={Boolean(bookingState.destination)}
            hasRoute={bookingState.routeDistanceKm !== null}
            isCalculating={isRouteCalculating}
            routeError={routeError}
          />
          {bookingState.stepAdvanceAttempt > 0 && !isBookingValid && stepIssues.length > 0 && (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-semibold">Before sending</p>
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
      </div>

      <div className="border-t border-slate-200 px-4 py-4 sm:px-6">
        <Button
          type="button"
          className="w-full"
          onClick={handlePrimaryAction}
          disabled={isSubmitting || (isCheckingFare && !pendingSubmission)}
        >
          {pendingSubmission ? "View your pending request" : buttonLabel}
          {!isSubmitting && bookingState.paymentMethod === "online" && (
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          )}
        </Button>
        <BookingConsentNotice />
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
    return null;
  }

  if (isCalculating || !hasRoute) {
    return (
      <p className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-navy">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Calculating route...
      </p>
    );
  }

  return null;
}
