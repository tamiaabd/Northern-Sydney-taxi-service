"use client";

import { doc, onSnapshot } from "firebase/firestore";
import { getClientDb } from "@/lib/firebase";
import { CURRENT_WEBSITE_ID } from "@/features/websites/current-website";
import type { BookingStatus } from "../types/booking";

export interface PublicRideTracking {
  bookingId: string;
  displayId: string;
  status: BookingStatus;
  estimatedArrivalAtMs: number | null;
  cached: boolean;
}

export function timestampMillis(value: unknown): number | null {
  const timestamp = value as { toMillis?: () => number } | null;
  const millis = typeof timestamp?.toMillis === "function" ? timestamp.toMillis() : null;
  return typeof millis === "number" && Number.isFinite(millis) ? millis : null;
}

export function countdown(arrivalAtMs: number, nowMs: number) {
  const seconds = Math.max(0, Math.ceil((arrivalAtMs - nowMs) / 1000));
  return { minutes: Math.ceil(seconds / 60), text: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` };
}

/** An explicit malformed link stays explicit; never fall back to a different receipt. */
export function trackingBookingId(hash: string): string | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (!params.has("booking")) return null;
  const id = params.get("booking") ?? "";
  return /^[A-Za-z0-9_-]{1,200}$/.test(id) ? id : "";
}

export function subscribeToRideTracking(
  bookingId: string,
  onRide: (ride: PublicRideTracking) => void,
  onError: (message: string) => void,
) {
  return onSnapshot(doc(getClientDb(), "bookingStatuses", bookingId), { includeMetadataChanges: true }, (snapshot) => {
    if (!snapshot.exists()) {
      onError(snapshot.metadata.fromCache
        ? "Unable to load live tracking. Check your connection and try again."
        : "No booking was found for this tracking link.");
      return;
    }
    const data = snapshot.data();
    if (data.websiteId !== CURRENT_WEBSITE_ID) {
      onError("Use the tracking link from the website where you booked this ride.");
      return;
    }
    const statuses: BookingStatus[] = ["pending", "accepted", "payment_pending", "tomorrow", "future", "completed", "cancelled", "rejected"];
    if (!statuses.includes(data.status)) {
      onError("Tracking is temporarily unavailable. Please contact dispatch.");
      return;
    }
    onRide({
      bookingId, displayId: typeof data.displayId === "string" ? data.displayId : bookingId,
      status: data.status, estimatedArrivalAtMs: timestampMillis(data.estimatedArrivalAt),
      cached: snapshot.metadata.fromCache,
    });
  }, () => onError("Unable to load live tracking. Check your connection and try again."));
}
