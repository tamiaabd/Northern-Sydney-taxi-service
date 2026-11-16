"use client";

import { RideTracking } from "./ride-tracking";

import { ArrowRight, CheckCircle2, RotateCcw, ShieldCheck, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  canCancelBooking,
  formatFareCents,
  formatStoredEstimate,
  getSubmittedPaymentLabel,
  isCheckoutActive,
  statusHeadings,
  statusLabels,
  statusMessages,
  statusStyles,
} from "@/features/booking/lib/booking-status-labels";
import { useBookingStore } from "@/features/booking/store/booking-store";
import { EditableCopy } from "@/features/company-content/components/editable-copy";
import { useCompanyContent } from "@/features/company-content/use-company-content";

/**
 * Live status card for the booking the customer just submitted.
 *
 * Reads the persisted `submittedBooking`; status and payment status stay current
 * through the public `bookingStatuses/{id}` subscription.
 */
export function BookingConfirmation() {
  const router = useRouter();
  const submittedBooking = useBookingStore((state) => state.submittedBooking);
  const setSubmittedBooking = useBookingStore((state) => state.setSubmittedBooking);
  const setSubmittedBookingSnapshot = useBookingStore(
    (state) => state.setSubmittedBookingSnapshot,
  );
  const resetBooking = useBookingStore((state) => state.resetBooking);
  const { content } = useCompanyContent();
  const driverBehaviour = content.pages.driverBehaviour;
  const [statusError, setStatusError] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [isRetryingCheckout, setIsRetryingCheckout] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const checkoutRetryRequestIdRef = useRef<string | null>(null);
  const bookingId = submittedBooking?.bookingId;

  useEffect(() => {
    if (!confirmCancelOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setConfirmCancelOpen(false);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmCancelOpen]);

  useEffect(() => {
    if (!bookingId) return;

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    import("@/features/booking/lib/booking-service")
      .then(({ subscribeToBookingStatus }) => {
        if (cancelled) return;
        unsubscribe = subscribeToBookingStatus(
          bookingId,
          ({ status, paymentStatus }) => setSubmittedBookingSnapshot(status, paymentStatus),
          (error) => setStatusError(error.message),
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
  }, [bookingId, setSubmittedBookingSnapshot]);

  if (!submittedBooking) return null;

  const status = submittedBooking.status;
  const paymentStatus = submittedBooking.paymentStatus;
  const paymentLabel = getSubmittedPaymentLabel(submittedBooking);
  const canCancel = canCancelBooking(submittedBooking);
  const checkoutActive = isCheckoutActive(submittedBooking);
  const checkoutUrl = submittedBooking.checkoutUrl;

  async function handleCancelBooking() {
    setConfirmCancelOpen(false);
    if (!submittedBooking?.bookingId || !submittedBooking.cancelToken || isCancelling) return;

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
    setStatusError(null);

    try {
      const { retryBookingCheckout } = await import("@/features/booking/lib/booking-service");
      const result = await retryBookingCheckout(
        submittedBooking.bookingId,
        submittedBooking.cancelToken,
        checkoutRetryRequestIdRef.current,
      );
      setSubmittedBooking(result);
      if (result.checkoutUrl) window.location.assign(result.checkoutUrl);
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : "Unable to restart secure payment.");
    } finally {
      setIsRetryingCheckout(false);
    }
  }

  function handleBookAnother() {
    resetBooking();
    router.push("/book");
  }

  return (
    <div className="space-y-5">
      <RideTracking bookingId={submittedBooking.bookingId} />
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
          <div className="viewport-dialog relative w-full max-w-sm rounded-lg border border-slate-200 bg-white p-5 shadow-panel">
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

      <div className={`rounded-xl border p-5 ${statusStyles[status]}`}>
        <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
        <h2 className="mt-3 text-xl font-bold">{statusHeadings[status]}</h2>
        <p className="mt-2 text-sm leading-6">{statusMessages[status]}</p>
        <dl className="mt-4 grid gap-2 rounded-md bg-white/70 p-3 text-sm">
          <Row label="Current status" value={statusLabels[status]} />
          <Row label="Payment" value={paymentLabel} />
          <Row
            label="Reference"
            value={submittedBooking.displayId ?? submittedBooking.bookingId}
            mono
          />
          <Row label="Estimated ride fare" value={formatStoredEstimate(submittedBooking)} />
          {checkoutActive && typeof submittedBooking.onlinePaymentSurchargeCents === "number" && (
            <Row
              label="Online card surcharge"
              value={`+$${formatFareCents(submittedBooking.onlinePaymentSurchargeCents)}`}
            />
          )}
          {submittedBooking.paymentMethod === "online" &&
            typeof submittedBooking.paymentTotalCents === "number" && (
              <Row
                label={checkoutActive ? "Amount authorized online" : "Online payment total"}
                value={`$${formatFareCents(submittedBooking.paymentTotalCents)}`}
              />
            )}
          <Row label="Distance" value={`${submittedBooking.routeDistanceKm.toFixed(1)} km`} />
        </dl>
      </div>

      {statusError && <ErrorBox message={statusError} />}
      {cancelError && <ErrorBox message={cancelError} />}

      {checkoutActive && checkoutUrl && (
        <Button type="button" className="w-full" onClick={() => window.location.assign(checkoutUrl)}>
          Continue to secure payment
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      )}

      {(paymentStatus === "expired" || paymentStatus === "payment_failed") &&
        submittedBooking.cancelToken && (
          <Button
            type="button"
            className="w-full"
            onClick={handleRetryCheckout}
            disabled={isRetryingCheckout}
          >
            {isRetryingCheckout ? "Preparing payment..." : "Retry secure payment"}
          </Button>
        )}

      {canCancel && (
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

      {status === "completed" && (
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

      <Button type="button" variant="outline" className="w-full" onClick={handleBookAnother}>
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
        Book another ride
      </Button>
    </div>
  );
}

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="font-semibold">{label}</dt>
      <dd className={mono ? "font-mono" : undefined}>{value}</dd>
    </div>
  );
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-900">
      {message}
    </div>
  );
}
