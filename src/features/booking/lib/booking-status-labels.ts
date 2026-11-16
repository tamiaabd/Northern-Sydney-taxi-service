import { businessInfo } from "@/features/company-content/business-info";
import { CABCHARGE_TTSS_PAYMENT_LABEL } from "@/features/booking/lib/payment-labels";
import type {
  BookingCheckoutResult,
  BookingPaymentStatus,
  BookingStatus,
} from "@/features/booking/types/booking";

export function formatFareCents(cents: number) {
  return (cents / 100).toFixed(2);
}

export function formatStoredEstimate(booking: BookingCheckoutResult) {
  const lower = booking.estimateLowerCents ?? booking.fareBreakdown?.estimateLowerCents;
  const upper = booking.estimateUpperCents ?? booking.fareBreakdown?.estimateUpperCents;
  if (typeof lower !== "number" || typeof upper !== "number") {
    return `Fare recorded at $${booking.fare.toFixed(2)} ${booking.currency}`;
  }
  return `Est. $${(lower / 100).toFixed(0)}–$${(upper / 100).toFixed(0)}`;
}

export const statusLabels: Record<BookingStatus, string> = {
  payment_pending: "Payment pending",
  pending: "Pending",
  accepted: "Accepted",
  rejected: "Rejected",
  completed: "Completed",
  cancelled: "Canceled",
  tomorrow: "Tomorrow",
  future: "Future",
};

export const paymentStatusLabels: Record<BookingPaymentStatus, string> = {
  checkout_created: "Checkout started",
  authorized: "Payment authorized",
  expired: "Checkout expired",
  authorization_cancelled: "Authorization released",
  capturing: "Capturing payment",
  captured: "Payment captured",
  capture_failed: "Capture failed",
  payment_failed: "Payment failed",
  pay_to_driver: "Pay to driver",
  paid_with_outbound: "Paid with your outbound booking",
};

export const statusHeadings: Record<BookingStatus, string> = {
  payment_pending: "Payment authorization",
  pending: "Booking requested",
  accepted: "Booking accepted",
  rejected: "Booking rejected",
  completed: "Booking completed",
  cancelled: "Booking canceled",
  tomorrow: "Booking set for tomorrow",
  future: "Booking set for future",
};

export const statusMessages: Record<BookingStatus, string> = {
  payment_pending: "Complete the secure Stripe checkout to send this request to dispatch.",
  pending: `Your ${businessInfo.name} request has been sent to dispatch.`,
  accepted: `Dispatch accepted your ${businessInfo.name} request.`,
  rejected: "Dispatch rejected this booking request.",
  completed: "This booking has been marked completed.",
  cancelled: "This booking has been canceled.",
  tomorrow: "Dispatch has marked this booking for tomorrow.",
  future: "Dispatch has marked this booking for a future pickup.",
};

export const statusStyles: Record<BookingStatus, string> = {
  payment_pending: "border-blue-200 bg-blue-50 text-blue-950",
  pending: "border-amber-200 bg-amber-50 text-amber-900",
  accepted: "border-emerald-200 bg-emerald-50 text-emerald-900",
  rejected: "border-red-200 bg-red-50 text-red-900",
  completed: "border-navy/20 bg-navy/5 text-navy",
  cancelled: "border-slate-200 bg-slate-100 text-slate-700",
  tomorrow: "border-sky-200 bg-sky-50 text-sky-950",
  future: "border-violet-200 bg-violet-50 text-violet-950",
};

export function getSubmittedPaymentLabel(booking: BookingCheckoutResult) {
  if (booking.paymentMethod === "cabcharge") return CABCHARGE_TTSS_PAYMENT_LABEL;
  return paymentStatusLabels[booking.paymentStatus ?? "checkout_created"];
}

export function canCancelBooking(booking: BookingCheckoutResult) {
  const status = booking.status;
  const paymentStatus = booking.paymentStatus;
  return (
    Boolean(booking.cancelToken) &&
    paymentStatus !== "capturing" &&
    paymentStatus !== "captured" &&
    (status === "payment_pending" ||
      status === "pending" ||
      status === "accepted" ||
      status === "tomorrow" ||
      status === "future")
  );
}

/** An online booking whose Stripe checkout can still be completed. */
export function isCheckoutActive(booking: BookingCheckoutResult) {
  return (
    booking.status === "payment_pending" &&
    booking.paymentStatus !== "expired" &&
    booking.paymentStatus !== "payment_failed" &&
    booking.paymentStatus !== "authorization_cancelled"
  );
}
