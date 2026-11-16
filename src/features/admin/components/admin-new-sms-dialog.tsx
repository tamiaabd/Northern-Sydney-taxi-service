"use client";

import { FormEvent, useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { Plus, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_SMS_MESSAGE_LENGTH } from "@/features/admin/lib/admin-sms-message";
import { parseManualSmsPhone } from "@/features/admin/lib/contact-phone";
import { getClientDb, getClientFunctions } from "@/lib/firebase";

export type SmsStatus = "pending" | "sending" | "sent" | "failed";

export const smsStatusStyles: Record<SmsStatus, string> = {
  pending: "border-amber-200 bg-amber-50 text-amber-800",
  sending: "border-blue-200 bg-blue-50 text-blue-800",
  sent: "border-emerald-200 bg-emerald-50 text-emerald-800",
  failed: "border-red-200 bg-red-50 text-red-800",
};

export const smsStatusText: Record<SmsStatus, string> = {
  pending: "Waiting for your connected phone. If it is offline, this SMS goes out when it reconnects.",
  sending: "Your connected phone is sending this SMS.",
  sent: "Your connected phone sent this SMS.",
  failed: "Your connected phone could not send this SMS. Use Retry in SMS history.",
};

interface CreateManualSmsRequest {
  phone: string;
  message: string;
}

interface CreateManualSmsResult {
  jobId: string;
  status: SmsStatus;
}

interface QueuedSms extends CreateManualSmsRequest {
  jobId: string;
}

interface SmsJobState {
  status: SmsStatus;
  lastError?: string | null;
}

function QueuedSmsStatus({
  sms,
  onSendAnother,
  onClose,
}: {
  sms: QueuedSms;
  onSendAnother: () => void;
  onClose: () => void;
}) {
  const [job, setJob] = useState<SmsJobState>({ status: "pending" });
  const [canWatch, setCanWatch] = useState(true);

  useEffect(() => {
    return onSnapshot(
      doc(getClientDb(), "smsJobs", sms.jobId),
      (snapshot) => {
        if (snapshot.exists()) setJob(snapshot.data() as SmsJobState);
      },
      () => setCanWatch(false),
    );
  }, [sms.jobId]);

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="break-all font-bold text-navy">{sms.phone}</p>
        <span className={`rounded-md border px-2.5 py-1 text-xs font-bold capitalize ${smsStatusStyles[job.status]}`}>
          {job.status}
        </span>
      </div>
      <p className="mt-3 whitespace-pre-wrap break-words rounded-md bg-slate-50 p-3 text-sm leading-6 text-slate-700">
        {sms.message}
      </p>
      <p role="status" className="mt-3 text-sm leading-6 text-slate-600">
        {canWatch
          ? smsStatusText[job.status]
          : "SMS queued. Check SMS history for its result."}
      </p>
      {job.lastError && <p className="mt-2 text-sm font-medium text-red-700">{job.lastError}</p>}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose}>Close</Button>
        <Button type="button" onClick={onSendAnother}>Send another</Button>
      </div>
    </div>
  );
}

function NewSmsForm({ onClose }: { onClose: () => void }) {
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [queuedSms, setQueuedSms] = useState<QueuedSms | null>(null);
  const trimmedMessage = message.trim();
  const messageTooLong = trimmedMessage.length > MAX_SMS_MESSAGE_LENGTH;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSending) return;
    setError(null);

    const normalizedPhone = parseManualSmsPhone(phone);
    if (!normalizedPhone) {
      setError("Enter a valid mobile number, for example 0412 345 678 or +61412345678.");
      return;
    }
    if (!trimmedMessage) {
      setError("Type a message to send.");
      return;
    }

    setIsSending(true);

    try {
      const createManualSms = httpsCallable<CreateManualSmsRequest, CreateManualSmsResult>(
        getClientFunctions(),
        "createManualSmsJob",
      );
      const result = await createManualSms({ phone: normalizedPhone, message: trimmedMessage });
      setQueuedSms({ jobId: result.data.jobId, phone: normalizedPhone, message: trimmedMessage });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to send the SMS.");
    } finally {
      setIsSending(false);
    }
  }

  function startAnother() {
    setPhone("");
    setMessage("");
    setQueuedSms(null);
  }

  if (queuedSms) {
    return <QueuedSmsStatus sms={queuedSms} onSendAnother={startAnother} onClose={onClose} />;
  }

  return (
    <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
      <div>
        <Label className="font-bold text-navy" htmlFor="new-sms-phone">Customer mobile number</Label>
        <Input
          id="new-sms-phone"
          className="mt-1"
          type="tel"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          placeholder="+61 4XX XXX XXX"
        />
      </div>
      <div>
        <Label className="font-bold text-navy" htmlFor="new-sms-message">Message</Label>
        <Textarea
          id="new-sms-message"
          className="mt-1 min-h-28"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Type your message here..."
        />
        <p className={`mt-1 text-right text-xs ${messageTooLong ? "font-bold text-red-600" : "text-slate-400"}`}>
          {trimmedMessage.length}/{MAX_SMS_MESSAGE_LENGTH}
        </p>
      </div>
      {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm font-medium text-red-800">{error}</p>}
      <div className="flex justify-end">
        <Button type="submit" disabled={isSending || messageTooLong}>
          <Send className="h-4 w-4" aria-hidden="true" />
          {isSending ? "Sending…" : "Send SMS"}
        </Button>
      </div>
    </form>
  );
}

/** A + button that opens a popup for typing and sending one SMS to any number. */
export function AdminNewSmsButton() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setIsOpen(true)}>
        <Plus className="h-4 w-4" aria-hidden="true" />
        New SMS
      </Button>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        {/* A stray click beside the popup must not lose a message being typed. */}
        <DialogContent onInteractOutside={(event) => event.preventDefault()}>
          <DialogTitle>SMS Messaging Centre</DialogTitle>
          <DialogDescription>Sent from your connected Android phone and its SIM card.</DialogDescription>
          <NewSmsForm onClose={() => setIsOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
