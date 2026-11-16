"use client";

import type { BookingStatus } from "../types/booking";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { countdown, subscribeToRideTracking, trackingBookingId, type PublicRideTracking } from "../lib/ride-tracking";

/** Keep the explicit ride selected when an accessibility anchor changes the hash. */
function createTrackingHashStore() {
    let selected: string | null = null;
    return {
      subscribe(change: () => void) {
        window.addEventListener("hashchange", change);
        return () => window.removeEventListener("hashchange", change);
      },
      snapshot() {
        const linked = trackingBookingId(window.location.hash);
        if (linked !== null) selected = linked;
        return selected;
      },
    };
}

export function useTrackingBookingId() {
  const store = useMemo(() => createTrackingHashStore(), []);
  return useSyncExternalStore(store.subscribe, store.snapshot, () => null);
}

const statusLabels = {
  pending: "Pending dispatch confirmation", accepted: "Accepted", payment_pending: "Payment pending",
  tomorrow: "Scheduled for tomorrow", future: "Scheduled for a future pickup",
  completed: "Booking completed", cancelled: "Booking cancelled", rejected: "Booking rejected",
};

export function RideTracking({ bookingId, onStatusChange }: { bookingId: string; onStatusChange?: (status: BookingStatus) => void }) {
  const [result, setResult] = useState<{ id: string; ride?: PublicRideTracking; error?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);
  useEffect(() => {
    if (!bookingId) return;
    let active = true;
    const timeout = window.setTimeout(() => {
      if (active) setResult({ id: bookingId, error: "Unable to load live tracking. Check your connection and try again." });
    }, 15_000);
    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = subscribeToRideTracking(bookingId, (ride) => {
        window.clearTimeout(timeout);
        if (active) { setResult({ id: bookingId, ride }); onStatusChange?.(ride.status); }
      }, (error) => {
        window.clearTimeout(timeout);
        if (active) setResult({ id: bookingId, error });
      });
    } catch {
      window.clearTimeout(timeout);
      // Keep the same user-facing failure for initialization and network errors.
      queueMicrotask(() => { if (active) setResult({ id: bookingId, error: "Tracking is temporarily unavailable. Please try again." }); });
    }
    return () => { active = false; window.clearTimeout(timeout); unsubscribe?.(); };
  }, [bookingId, retry, onStatusChange]);
  const current = result?.id === bookingId ? result : null;
  const ride = current?.ride;
  const error = bookingId ? current?.error : "This tracking link is invalid.";
  const closed = ride && ["completed", "cancelled", "rejected"].includes(ride.status);
  const remaining = ride?.estimatedArrivalAtMs != null ? countdown(ride.estimatedArrivalAtMs, now) : null;
  return <section className="rounded-xl border border-slate-200 bg-white p-5 text-slate-900 shadow-sm" aria-label="Ride tracking">
    <h2 className="text-xl font-bold">Track your ride</h2>
    {error ? <><p role="alert" className="mt-3 text-sm text-red-700">{error}</p>{bookingId && <button type="button" className="mt-4 rounded-md bg-blue-600 px-4 py-2 font-semibold text-white" onClick={() => { setResult(null); setRetry((value) => value + 1); }}>Retry tracking</button>}</>
      : !ride ? <p role="status" className="mt-3 text-sm">Loading live booking status…</p>
      : <>
        <p className="mt-3 text-sm">Request reference: <strong>{ride.displayId}</strong></p>
        <p className="mt-2 font-semibold" role="status">{statusLabels[ride.status]}</p>
        {!closed && <div className="mt-4 border-t border-slate-200 pt-4">
          {!remaining ? <p>Waiting for an arrival estimate.</p> : remaining.minutes > 0 ? <>
            <p aria-live="polite">Your driver is approximately {remaining.minutes} {remaining.minutes === 1 ? "minute" : "minutes"} away.</p>
            <p className="mt-2 text-4xl font-bold tabular-nums" aria-label="Arrival countdown">{remaining.text}</p>
            <p className="mt-2 text-sm text-slate-600">Estimated arrival: {new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(ride.estimatedArrivalAtMs!))} (Sydney time)</p>
          </> : <p>The estimated arrival time has been reached. Contact dispatch if your taxi hasn’t arrived.</p>}
        </div>}
        {ride.cached && <p className="mt-3 text-sm text-amber-800">Reconnecting to dispatch. Showing the last saved update.</p>}
      </>}
  </section>;
}
