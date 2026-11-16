"use client";

import { doc, onSnapshot } from "firebase/firestore";
import type { Unsubscribe } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { getClientDb, getClientFunctions } from "@/lib/firebase";
import type {
  AssignBookingRiderPayload,
  AssignBookingRiderResult,
  BookingCheckoutResult,
  BookingCancelResult,
  BookingPaymentStatus,
  BookingPricingPreview,
  BookingRequestPayload,
  BookingStatus,
  BookingStatusSnapshot,
  BookingStatusUpdateResult,
  DispatchBookingStatus,
  EmailNotification,
  PaymentMethod,
  RefundBookingPaymentResult,
  UpdateBookingDetailsPayload,
  UpdateBookingDetailsResult,
  UpdateBookingTaxiPayload,
  UpdateBookingTaxiResult,
} from "@/features/booking/types/booking";

const bookingStatusValues: BookingStatus[] = [
  "payment_pending",
  "pending",
  "accepted",
  "rejected",
  "completed",
  "cancelled",
  "tomorrow",
  "future",
];

const bookingPaymentStatusValues: BookingPaymentStatus[] = [
  "checkout_created",
  "authorized",
  "expired",
  "authorization_cancelled",
  "capturing",
  "captured",
  "capture_failed",
  "payment_failed",
  "pay_to_driver",
];

const paymentMethodValues: PaymentMethod[] = ["online", "pay_to_driver", "pay_card_to_driver", "cabcharge"];

function isBookingStatus(value: unknown): value is BookingStatus {
  return bookingStatusValues.includes(value as BookingStatus);
}

export async function previewBookingPayment(
  payload: BookingRequestPayload,
): Promise<BookingPricingPreview> {
  const preview = httpsCallable<BookingRequestPayload, BookingPricingPreview>(
    getClientFunctions(),
    "previewBookingPayment",
  );
  const result = await preview(payload);
  if (
    !result.data ||
    typeof result.data.pricingFingerprint !== "string" ||
    typeof result.data.paymentTotalCents !== "number" ||
    typeof result.data.estimateLowerCents !== "number" ||
    typeof result.data.estimateUpperCents !== "number"
  ) {
    throw new Error("The server returned an incomplete fare preview.");
  }
  return result.data;
}

function isBookingPaymentStatus(value: unknown): value is BookingPaymentStatus {
  return bookingPaymentStatusValues.includes(value as BookingPaymentStatus);
}

function isPaymentMethod(value: unknown): value is PaymentMethod {
  return paymentMethodValues.includes(value as PaymentMethod);
}

function isStripeCheckoutUrl(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("https://checkout.stripe.com/");
}

function asBookingCheckoutResult(value: unknown): BookingCheckoutResult {
  const data = value as Partial<BookingCheckoutResult> | undefined;

  if (!data) {
    throw new Error("Booking response was empty. Try again or redeploy Firebase Functions.");
  }

  if (
    typeof data.bookingId !== "string" ||
    !isBookingStatus(data.status) ||
    !isBookingPaymentStatus(data.paymentStatus) ||
    !isPaymentMethod(data.paymentMethod) ||
    typeof data.fare !== "number" ||
    data.currency !== "AUD" ||
    typeof data.routeDistanceKm !== "number"
  ) {
    throw new Error("Booking response was incomplete. Try again or redeploy Firebase Functions.");
  }

  if (data.paymentMethod === "online" && !isStripeCheckoutUrl(data.checkoutUrl)) {
    throw new Error(
      "Payment checkout URL was not returned. Rebuild and redeploy the Firebase Functions so createBookingCheckout returns checkoutUrl.",
    );
  }

  return {
    bookingId: data.bookingId,
    ...(data.submissionFlow === "quick" ? { submissionFlow: "quick" as const, contactDetailsSaved: data.contactDetailsSaved === true } : {}),
    displayId: typeof data.displayId === "string" ? data.displayId : undefined,
    checkoutUrl: isStripeCheckoutUrl(data.checkoutUrl) ? data.checkoutUrl : undefined,
    cancelToken: typeof data.cancelToken === "string" ? data.cancelToken : undefined,
    status: data.status,
    paymentStatus: data.paymentStatus,
    paymentMethod: data.paymentMethod,
    fare: data.fare,
    currency: data.currency,
    routeDistanceKm: data.routeDistanceKm,
    routeDurationText:
      typeof data.routeDurationText === "string" ? data.routeDurationText : null,
    fareBreakdown:
      data.fareBreakdown && typeof data.fareBreakdown === "object"
        ? data.fareBreakdown
        : undefined,
    rideFareCents: typeof data.rideFareCents === "number" ? data.rideFareCents : undefined,
    estimateLowerCents:
      typeof data.estimateLowerCents === "number" ? data.estimateLowerCents : undefined,
    estimateUpperCents:
      typeof data.estimateUpperCents === "number" ? data.estimateUpperCents : undefined,
    onlinePaymentSurchargePercent:
      typeof data.onlinePaymentSurchargePercent === "number"
        ? data.onlinePaymentSurchargePercent
        : undefined,
    onlinePaymentSurchargeCents:
      typeof data.onlinePaymentSurchargeCents === "number"
        ? data.onlinePaymentSurchargeCents
        : undefined,
    paymentTotalCents:
      typeof data.paymentTotalCents === "number" ? data.paymentTotalCents : undefined,
  };
}

export async function createBookingCheckout(
  payload: BookingRequestPayload,
): Promise<BookingCheckoutResult> {
  const createCheckout = httpsCallable<BookingRequestPayload, BookingCheckoutResult>(
    getClientFunctions(),
    "createBookingCheckout",
  );
  const result = await createCheckout(payload);

  return asBookingCheckoutResult(result.data);
}

export async function retryBookingCheckout(
  bookingId: string,
  cancelToken: string,
  requestId: string,
): Promise<BookingCheckoutResult> {
  const retryCheckout = httpsCallable<
    { bookingId: string; cancelToken: string; requestId: string },
    BookingCheckoutResult
  >(getClientFunctions(), "retryBookingCheckout");
  const result = await retryCheckout({ bookingId, cancelToken, requestId });
  return asBookingCheckoutResult(result.data);
}

export async function updateBookingStatus(
  bookingId: string,
  status: DispatchBookingStatus,
  notification: { sendSms: boolean; sendEmail: boolean; requestId: string },
): Promise<BookingStatusUpdateResult> {
  const updateStatus = httpsCallable<
    {
      bookingId: string;
      status: DispatchBookingStatus;
      sendSms: boolean;
      sendEmail: boolean;
      requestId: string;
    },
    BookingStatusUpdateResult
  >(getClientFunctions(), "updateBookingStatus");
  const result = await updateStatus({
    bookingId,
    status,
    ...notification,
  });

  return result.data;
}

export async function assignBookingRider(
  payload: AssignBookingRiderPayload,
): Promise<AssignBookingRiderResult> {
  const assignRider = httpsCallable<AssignBookingRiderPayload, AssignBookingRiderResult>(
    getClientFunctions(),
    "assignBookingRider",
  );
  const result = await assignRider({
    bookingId: payload.bookingId,
    riderPhone: payload.riderPhone,
    requestId: payload.requestId,
  });

  return result.data;
}

export async function updateBookingTaxi(
  payload: UpdateBookingTaxiPayload,
): Promise<UpdateBookingTaxiResult> {
  const updateTaxi = httpsCallable<UpdateBookingTaxiPayload, UpdateBookingTaxiResult>(
    getClientFunctions(),
    "updateBookingTaxi",
  );
  const result = await updateTaxi({
    bookingId: payload.bookingId,
    taxiNumber: payload.taxiNumber,
    requestId: payload.requestId,
    sendSms: payload.sendSms,
    sendEmail: payload.sendEmail,
  });

  return result.data;
}

export async function updateBookingDetails(
  payload: UpdateBookingDetailsPayload,
): Promise<UpdateBookingDetailsResult> {
  const updateDetails = httpsCallable<UpdateBookingDetailsPayload, UpdateBookingDetailsResult>(
    getClientFunctions(),
    "updateBookingDetails",
  );
  return (await updateDetails(payload)).data;
}

export async function resendBookingEmail(
  bookingId: string,
): Promise<{ bookingId: string; emailNotification: EmailNotification }> {
  const resend = httpsCallable<
    { bookingId: string },
    { bookingId: string; emailNotification: EmailNotification }
  >(getClientFunctions(), "resendBookingEmail");
  return (await resend({ bookingId })).data;
}

export async function cancelBooking(
  bookingId: string,
  cancelToken: string,
): Promise<BookingCancelResult> {
  const cancelBookingRequest = httpsCallable<
    { bookingId: string; cancelToken: string },
    BookingCancelResult
  >(getClientFunctions(), "cancelBooking");
  const result = await cancelBookingRequest({ bookingId, cancelToken });

  return result.data;
}

export async function refundBookingPayment(payload: {
  bookingId: string;
  rideFareRefundCents: number;
  fullRefund: boolean;
  requestId: string;
  sendSms: boolean;
  sendEmail: boolean;
}): Promise<RefundBookingPaymentResult> {
  const refund = httpsCallable<typeof payload, RefundBookingPaymentResult>(
    getClientFunctions(),
    "refundBookingPayment",
  );
  return (await refund(payload)).data;
}

export function subscribeToBookingStatus(
  bookingId: string,
  onStatusChange: (status: BookingStatusSnapshot) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const statusRef = doc(getClientDb(), "bookingStatuses", bookingId);

  return onSnapshot(
    statusRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        return;
      }

      const data = snapshot.data();

      if (isBookingStatus(data.status)) {
        onStatusChange({
          bookingId,
          status: data.status,
          paymentStatus: isBookingPaymentStatus(data.paymentStatus)
            ? data.paymentStatus
            : undefined,
          displayId: typeof data.displayId === "string" ? data.displayId : undefined,
          websiteId: data.websiteId,
          etaMinutes: data.etaMinutes,
          etaUpdatedAt: data.etaUpdatedAt,
          estimatedArrivalAt: data.estimatedArrivalAt,
          updatedAt: data.updatedAt,
        });
      }
    },
    (error) => {
      onError?.(error);
    },
  );
}
