"use client";

import { type ReactNode, useEffect, useState } from "react";
import { collection, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  smsStatusStyles,
  smsStatusText,
  type SmsStatus,
} from "@/features/admin/components/admin-new-sms-dialog";
import { getClientDb, getClientFunctions } from "@/lib/firebase";
import { cn } from "@/lib/utils";

const SMS_HISTORY_SIZE = 80;

interface SmsJob {
  id: string;
  phone: string;
  message: string;
  status: SmsStatus;
  type:
    | "manual"
    | "booking_confirmation"
    | "booking_completion"
    | "booking_status"
    | "booking_refund"
    | "booking_recipient_notification";
  bookingDisplayId?: string;
  bookingStatus?: string;
  refundId?: string;
  purpose?:
    | "rider_assignment"
    | "taxi_update"
    | "booking_recipient_notification"
    | "arrival_update"
    | "contact_attachment"
    | "booking_update"
    | "booking_update_rider";
  recipientId?: string;
  attempts?: number;
  lastError?: string | null;
  createdAt?: { toDate?: () => Date } | null;
}

function formatDate(value: SmsJob["createdAt"]) {
  const date = value?.toDate?.();
  return date ? date.toLocaleString("en-AU") : "Just now";
}

function formatSmsJobLabel(job: SmsJob) {
  const bookingId = job.bookingDisplayId ?? "";
  if (job.type === "manual") {
    if (job.purpose === "arrival_update") return `Arrival update ${bookingId}`.trim();
    if (job.purpose === "contact_attachment") return `Booking updates ${bookingId}`.trim();
    if (job.purpose === "rider_assignment") {
      return `Rider assignment ${bookingId}`.trim();
    }
    if (job.purpose === "taxi_update") {
      return `Taxi update ${bookingId}`.trim();
    }
    if (job.purpose === "booking_update") return `Booking update ${bookingId}`.trim();
    if (job.purpose === "booking_update_rider") return `Rider booking update ${bookingId}`.trim();
    return "Manual message";
  }
  if (job.type === "booking_refund") return `Refund ${bookingId}`.trim();
  if (job.type === "booking_recipient_notification") {
    return `Recipient notification ${bookingId}`.trim();
  }
  if (job.type === "booking_status") {
    const status = job.bookingStatus
      ? `${job.bookingStatus.charAt(0).toUpperCase()}${job.bookingStatus.slice(1)}`
      : "Status update";
    return `Booking ${bookingId} · ${status}`.trim();
  }
  if (job.type === "booking_completion") return `Completion ${bookingId}`.trim();
  return `Booking ${bookingId || "confirmation"}`;
}

/** Every recent SMS, live, whatever its status: queued ones show as soon as they are created. */
export function AdminSmsHistory({ action, className }: { action?: ReactNode; className?: string }) {
  const [jobs, setJobs] = useState<SmsJob[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  useEffect(() => {
    return onSnapshot(
      query(collection(getClientDb(), "smsJobs"), orderBy("createdAt", "desc"), limit(SMS_HISTORY_SIZE)),
      (snapshot) => {
        setJobs(snapshot.docs.map((item) => ({ id: item.id, ...(item.data() as Omit<SmsJob, "id">) })));
      },
      (snapshotError) => setError(snapshotError.message),
    );
  }, []);

  async function retry(jobId: string) {
    setError(null);
    setNotice(null);
    setRetryingId(jobId);
    try {
      const retryJob = httpsCallable<{ jobId: string }, unknown>(getClientFunctions(), "retrySmsJob");
      await retryJob({ jobId });
      setNotice("SMS moved back to the queue.");
    } catch (retryError) {
      setError(retryError instanceof Error ? retryError.message : "Unable to retry SMS.");
    } finally {
      setRetryingId(null);
    }
  }

  return (
    <section className={cn("rounded-md border border-slate-200 bg-white", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="font-bold text-navy">SMS history</h2>
          <p className="mt-1 text-sm text-slate-500">
            Booking confirmations, recipient alerts, and manual messages. Shows the latest {SMS_HISTORY_SIZE}, including those still waiting to send.
          </p>
        </div>
        {action}
      </div>
      {notice && <p className="mx-4 mt-4 rounded-md bg-emerald-50 p-3 text-sm font-medium text-emerald-800">{notice}</p>}
      {error && <p className="mx-4 mt-4 rounded-md bg-red-50 p-3 text-sm font-medium text-red-800">{error}</p>}
      <div className="divide-y divide-slate-100">
        {jobs === null || jobs.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">{jobs === null ? "Loading SMS..." : "No SMS jobs yet."}</p>
        ) : jobs.map((job) => (
          <article key={job.id} className="p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-bold text-navy">{job.phone}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {formatSmsJobLabel(job)} · {formatDate(job.createdAt)}
                </p>
              </div>
              <span className={`rounded-md border px-2.5 py-1 text-xs font-bold capitalize ${smsStatusStyles[job.status]}`}>{job.status}</span>
            </div>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{job.message}</p>
            {job.status === "pending" && <p className="mt-2 text-xs text-slate-500">{smsStatusText.pending}</p>}
            {job.lastError && <p className="mt-3 text-sm font-medium text-red-700">{job.lastError}</p>}
            {job.status !== "sent" && (
              <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => retry(job.id)} disabled={retryingId === job.id}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                {retryingId === job.id ? "Retrying…" : "Retry"}
              </Button>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
