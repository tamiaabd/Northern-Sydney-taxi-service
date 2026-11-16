"use client";

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Loader2, Send } from "lucide-react";
import { httpsCallable } from "firebase/functions";
import { Input } from "@/components/ui/input";
import { trackContactFormConversion } from "@/lib/google-ads";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { businessInfo } from "@/features/company-content/business-info";
import { CURRENT_WEBSITE_ID } from "@/features/websites/current-website";
import {
  getClientFunctions,
  initializeClientAppCheck,
  isFirebaseConfigured,
} from "@/lib/firebase";

const MAX_SUBJECT_LENGTH = 120;
const MAX_BODY_LENGTH = 2_000;

// Kept deliberately close to the server's check so a submission the form accepts
// is not then rejected for a different reason.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface SubmitContactMessageRequest {
  websiteId: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  body: string;
  sourcePage: string;
}

type SubmitState = "idle" | "sending" | "sent";

export function ContactForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [state, setState] = useState<SubmitState>("idle");
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);

  function validate(): string | null {
    if (!name.trim()) return "Enter your name.";
    if (!body.trim()) return "Enter your message.";
    if (!email.trim() && !phone.trim()) {
      return "Enter an email address or a phone number so we can reply.";
    }
    if (email.trim() && !EMAIL_PATTERN.test(email.trim())) {
      return "Enter a valid email address.";
    }
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    // Guards against a double submit creating two enquiries.
    if (state === "sending") return;
    if (submitting.current) return;

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    if (!isFirebaseConfigured) {
      setError(
        `Messages are unavailable right now. Please call ${businessInfo.phoneDisplay} or email ${businessInfo.email}.`,
      );
      return;
    }

    submitting.current = true;
    setState("sending");
    setError(null);

    try {
      // Initialize the shared app's protection before creating its callable.
      // Errors stay inside the form's retry flow, independent of consent.
      initializeClientAppCheck();
      const submitContactMessage = httpsCallable<SubmitContactMessageRequest, { messageId: string }>(
        getClientFunctions(),
        "submitContactMessage",
      );

      await submitContactMessage({
        websiteId: CURRENT_WEBSITE_ID,
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        subject: subject.trim(),
        body: body.trim(),
        sourcePage: "/contact-us",
      });

      // Only now is the enquiry actually stored. Success is never shown ahead of
      // the backend confirming the write.
      trackContactFormConversion();
      setState("sent");
      setName("");
      setEmail("");
      setPhone("");
      setSubject("");
      setBody("");
    } catch (submitError) {
      // The typed values are deliberately left in place so the customer can
      // retry without losing what they wrote.
      setState("idle");
      const code = typeof submitError === "object" && submitError !== null && "code" in submitError
        ? submitError.code : null;
      const message = code === "functions/resource-exhausted"
        ? "Too many messages have been sent from this connection. Please try again later."
        : code === "functions/unauthenticated" || code === "functions/permission-denied" ||
          (typeof code === "string" && code.startsWith("appCheck/"))
          ? "We could not verify this request. Please refresh the page and try again."
          : code === "functions/invalid-argument"
            ? "Please check your name, contact details and message, then try again."
            : "Your message could not be sent. Please try again.";
      setError(`${message} You can also call ${businessInfo.phoneDisplay} or email ${businessInfo.email}.`);
    } finally {
      submitting.current = false;
    }
  }

  if (state === "sent") {
    return (
      <div
        role="status"
        className="border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
      >
        <p className="font-semibold">Thanks — we have your message.</p>
        <p className="mt-1">
          The {businessInfo.name} team will get back to you. For anything urgent, call{" "}
          {businessInfo.phoneDisplay}.
        </p>
        <button
          type="button"
          onClick={() => setState("idle")}
          className="mt-3 text-sm font-semibold underline"
        >
          Send another message
        </button>
      </div>
    );
  }

  const isSending = state === "sending";

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="contact-name">Your name</Label>
          <Input
            id="contact-name"
            className="mt-1"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            maxLength={80}
            required
          />
        </div>
        <div>
          <Label htmlFor="contact-phone">Phone</Label>
          <Input
            id="contact-phone"
            className="mt-1"
            type="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            autoComplete="tel"
            maxLength={40}
            placeholder="04xx xxx xxx"
          />
        </div>
      </div>

      <div>
        <Label htmlFor="contact-email">Email</Label>
        <Input
          id="contact-email"
          className="mt-1"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          maxLength={120}
        />
        <p className="mt-1 text-xs text-slate-500">
          Give us an email address or a phone number so we can reply.
        </p>
      </div>

      <div>
        <Label htmlFor="contact-subject">Subject</Label>
        <Input
          id="contact-subject"
          className="mt-1"
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          maxLength={MAX_SUBJECT_LENGTH}
          placeholder="Booking, feedback, privacy question..."
        />
      </div>

      <div>
        <Label htmlFor="contact-body">Message</Label>
        <Textarea
          id="contact-body"
          className="mt-1"
          rows={6}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={MAX_BODY_LENGTH}
          required
        />
        <p className="mt-1 text-xs text-slate-500">
          {body.length}/{MAX_BODY_LENGTH} characters
        </p>
      </div>

      {error && (
        <p role="alert" className="border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-900">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={isSending}
        className="inline-flex h-11 items-center justify-center gap-2 rounded-none bg-navy px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#073B70] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 disabled:opacity-70"
      >
        {isSending ? (
          <Loader2 className="h-4 w-4 animate-spin text-white" aria-hidden="true" />
        ) : (
          <Send className="h-4 w-4 text-white" aria-hidden="true" />
        )}
        <span className="text-white">{isSending ? "Sending..." : "Send message"}</span>
      </button>
    </form>
  );
}
