"use client";

import { useState, type FormEvent } from "react";
import { httpsCallable } from "firebase/functions";
import { getClientFunctions } from "@/lib/firebase";
import { useNotificationChoice } from "./admin-notification-choice";
import { isWebsiteId } from "@/features/websites/websites";
import type { BookingRecord, TrackingUpdateResult } from "@/features/booking/types/booking";

interface ArrivalRequest {
  requestId: string;
  etaMinutes: number;
  sendSms: boolean;
  sendEmail: boolean;
}

interface AdminArrivalFormProps {
  booking: BookingRecord;
  /** For a parent that already titles this section and needs the screen kept short. */
  compact?: boolean;
}

export function AdminArrivalForm({ booking, compact = false }: AdminArrivalFormProps) {
  const [minutes, setMinutes] = useState(String(booking.etaMinutes ?? ""));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryRequest, setRetryRequest] = useState<ArrivalRequest | null>(
    booking.etaEmailStatus === "pending" && booking.etaUpdateRequestId && booking.etaMinutes
      ? { requestId: booking.etaUpdateRequestId, etaMinutes: booking.etaMinutes, sendSms: false, sendEmail: true } : null,
  );
  const [uncertainRequest, setUncertainRequest] = useState<ArrivalRequest | null>(null);
  const { askNotificationChoice, notificationChoiceDialog } = useNotificationChoice();
  const active = ["pending", "accepted", "tomorrow", "future"].includes(booking.status);
  const knownWebsite = isWebsiteId(booking.websiteId);
  const sentAt = booking.etaUpdatedAt as { toDate?: () => Date } | undefined;

  async function send(event: FormEvent, retryNotifications = false) {
    event.preventDefault();
    if (busy || !active || !knownWebsite) return;
    const etaMinutes = retryNotifications ? retryRequest?.etaMinutes : Number(minutes);
    if (typeof etaMinutes !== "number" || !Number.isInteger(etaMinutes) || etaMinutes < 1 || etaMinutes > 1440) {
      setError("Enter a whole number from 1 to 1440 minutes."); return;
    }
    let attempt = retryNotifications && retryRequest ? retryRequest : uncertainRequest;
    if (!attempt) {
      const choice = await askNotificationChoice({
        title: `Start a ${etaMinutes} minute arrival countdown?`,
        contact: booking.contact,
      });
      if (choice === null) return;
      attempt = { requestId: crypto.randomUUID(), etaMinutes, ...choice };
    }
    setUncertainRequest(attempt);
    setBusy(true); setError(null); setNotice(null);
    try {
      const result = (await httpsCallable<{ bookingId: string } & ArrivalRequest, TrackingUpdateResult>(
        getClientFunctions(), "updateBookingEta",
      )({ bookingId: booking.id, ...attempt })).data;
      setUncertainRequest(null);
      setRetryRequest(result.emailStatus === "pending" ? attempt : null);
      setNotice(result.emailStatus === "pending"
        ? `Arrival estimate saved. ${result.smsStatus === "queued" ? "SMS queued; e" : "E"}mail is pending. Retry notifications without restarting the countdown.`
        : result.emailStatus !== "sent" && result.smsStatus !== "queued"
          ? "Arrival estimate saved. The countdown is live; no message was sent."
          : `Arrival estimate saved. ${result.emailStatus === "sent" ? "Email sent. " : ""}${result.smsStatus === "queued" ? "SMS queued." : ""}`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to save the arrival estimate. Retry the same request.");
    } finally { setBusy(false); }
  }
  return <div className={compact ? "" : "mt-5 border-t border-slate-200 pt-5"}>
    {notificationChoiceDialog}
    {!compact && <h4 className="text-sm font-bold text-navy">Driver arrival</h4>}
    {booking.etaMinutes != null && <p className="mt-1 text-xs text-slate-600">Last estimate: {booking.etaMinutes} minutes{sentAt?.toDate ? ` — ${new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", dateStyle: "medium", timeStyle: "short" }).format(sentAt.toDate())} (Sydney time)` : ""}.</p>}
    {!knownWebsite ? <p className="mt-2 text-xs text-slate-500">Arrival updates require a booking with a specified website.</p>
      : !active ? <p className="mt-2 text-xs text-slate-500">Arrival estimates are read-only for closed bookings.</p>
      : <form onSubmit={(event) => void send(event)} noValidate className="mt-3 space-y-3">
        <label htmlFor="driver-arrival-minutes" className="block text-sm font-bold text-navy">Driver arrival (minutes)
          <input id="driver-arrival-minutes" type="number" inputMode="numeric" min={1} max={1440} step={1} required
            value={minutes} disabled={busy || Boolean(uncertainRequest)} onChange={(event) => { setMinutes(event.target.value); setError(null); }}
            className="mt-1 min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-base" aria-describedby="driver-arrival-help" />
        </label>
        <p id="driver-arrival-help" className={compact ? "sr-only" : "text-xs leading-5 text-slate-500"}>This starts the countdown now. You choose whether to tell the customer. A new submission replaces the estimate.</p>
        <button type="submit" disabled={busy} className="min-h-11 w-full rounded-md bg-navy px-3 py-2 text-sm font-bold text-white">{busy ? "Sending…" : uncertainRequest ? "Retry arrival update" : "Send arrival update"}</button>
        {retryRequest && <button type="button" disabled={busy} onClick={(event) => void send(event, true)} className="min-h-11 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold">Retry notifications</button>}
      </form>}
    {notice && <p role="status" className="mt-2 text-xs text-emerald-800">{notice}</p>}
    {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
  </div>;
}
