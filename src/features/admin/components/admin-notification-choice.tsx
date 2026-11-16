"use client";

import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { getCustomerSmsPhone } from "@/features/admin/lib/contact-phone";
import type { ContactDetails, EmailNotification } from "@/features/booking/types/booking";

export interface NotificationChoice {
  sendSms: boolean;
  sendEmail: boolean;
}

export interface NotificationRequest {
  /** The action being taken, for example "Mark this booking as Accepted?". */
  title: string;
  contact: Partial<Pick<ContactDetails, "countryCode" | "phone" | "phoneE164" | "email">>;
  note?: string;
}

interface OpenRequest {
  title: string;
  note?: string;
  phone: string | null;
  email: string | null;
}

const NO_MESSAGES: NotificationChoice = { sendSms: false, sendEmail: false };

/** Same shape as the server's check, so the popup never offers an address it would refuse. */
export function hasValidCustomerEmail(email: string | null | undefined): email is string {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/** The admin-facing result of an action's optional email; empty when none was requested. */
export function getEmailNotice(result: EmailNotification | undefined) {
  switch (result) {
    case "sent":
      return "Customer email sent.";
    case "failed":
      return "Customer email failed — use Retry email below.";
    case "no_email":
      return "No customer email on file.";
    default:
      return "";
  }
}

export function getSmsNotice(result: string | undefined) {
  switch (result) {
    case "queued":
      return "Customer SMS queued.";
    case "already_exists":
      return "Customer SMS was already queued.";
    case "skipped_invalid_phone":
      return "SMS skipped because the customer phone number is invalid.";
    default:
      return "";
  }
}

export function getNotificationNotice(
  smsResult: string | undefined,
  emailResult: EmailNotification | undefined,
) {
  return (
    [getSmsNotice(smsResult), getEmailNotice(emailResult)].filter(Boolean).join(" ") ||
    "No message was sent."
  );
}

/**
 * Asks what an admin action should send the customer. Nothing is ticked at first,
 * so a message only goes out when the admin deliberately chooses it.
 *
 * `askNotificationChoice` resolves to the choice, or null when cancelled: the
 * caller must then do nothing. With no usable phone or email there is nothing to
 * ask, so it resolves at once and the action carries on without a message.
 */
export function useNotificationChoice() {
  const [request, setRequest] = useState<OpenRequest | null>(null);
  const [sendSms, setSendSms] = useState(false);
  const [sendEmail, setSendEmail] = useState(false);
  const resolveRef = useRef<((choice: NotificationChoice | null) => void) | null>(null);

  const askNotificationChoice = useCallback(({ title, contact, note }: NotificationRequest) => {
    const phone = getCustomerSmsPhone(contact);
    const email = hasValidCustomerEmail(contact.email) ? contact.email.trim() : null;

    if (!phone && !email) {
      return Promise.resolve<NotificationChoice | null>(NO_MESSAGES);
    }

    return new Promise<NotificationChoice | null>((resolve) => {
      resolveRef.current = resolve;
      setSendSms(false);
      setSendEmail(false);
      setRequest({ title, note, phone, email });
    });
  }, []);

  function finish(choice: NotificationChoice | null) {
    resolveRef.current?.(choice);
    resolveRef.current = null;
    setRequest(null);
  }

  const notificationChoiceDialog = (
    <Dialog open={request !== null} onOpenChange={(open) => { if (!open) finish(null); }}>
      {request && (
        <DialogContent className="max-w-md" closeLabel="Cancel">
          <DialogTitle>{request.title}</DialogTitle>
          <DialogDescription>
            Choose what to send the customer. Leave both unticked to send nothing.
          </DialogDescription>
          <div className="mt-4 space-y-2">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-slate-200 px-3 py-2">
              <Checkbox
                aria-label="SMS"
                checked={sendSms}
                disabled={!request.phone}
                onCheckedChange={(checked) => setSendSms(checked === true)}
              />
              <span className="min-w-0 text-sm">
                <span className="block font-semibold text-navy">SMS</span>
                <span className="block break-all text-slate-500">
                  {request.phone ?? "No valid phone number"}
                </span>
              </span>
            </label>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-slate-200 px-3 py-2">
              <Checkbox
                aria-label="Email"
                checked={sendEmail}
                disabled={!request.email}
                onCheckedChange={(checked) => setSendEmail(checked === true)}
              />
              <span className="min-w-0 text-sm">
                <span className="block font-semibold text-navy">Email</span>
                <span className="block break-all text-slate-500">
                  {request.email ?? "No valid email address"}
                </span>
              </span>
            </label>
          </div>
          {request.note && <p className="mt-3 text-xs leading-5 text-slate-500">{request.note}</p>}
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => finish(null)}>Cancel</Button>
            <Button type="button" onClick={() => finish({ sendSms, sendEmail })}>Confirm</Button>
          </div>
        </DialogContent>
      )}
    </Dialog>
  );

  return { askNotificationChoice, notificationChoiceDialog };
}
