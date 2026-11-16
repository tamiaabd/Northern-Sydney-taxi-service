// Customer contact enquiries ("Messages") for the shared admin inbox.
//
// Both public websites submit enquiries through the `submitContactMessage`
// callable in index.ts; this module holds the pure, unit-testable pieces of that
// contract so the validation rules can be asserted without Firestore.
//
// Enquiries live in one collection across both websites and are separated by the
// `websiteId` tag, exactly like bookings.

import { createHash } from "crypto";

import type { WebsiteId } from "./websites.js";

export const MESSAGES_COLLECTION = "messages";
export const CONTACT_RATE_LIMIT_COLLECTION = "contactRateLimits";

export const MAX_MESSAGE_NAME_LENGTH = 80;
export const MAX_MESSAGE_EMAIL_LENGTH = 120;
export const MAX_MESSAGE_PHONE_LENGTH = 40;
export const MAX_MESSAGE_SUBJECT_LENGTH = 120;
export const MAX_MESSAGE_BODY_LENGTH = 2_000;
export const MAX_MESSAGE_SOURCE_PAGE_LENGTH = 60;

/**
 * Enquiries accepted from one IP per hour.
 *
 * Deliberately generous for a household or office behind one address, but low
 * enough that a scripted flood is capped.
 */
export const CONTACT_MESSAGES_PER_IP_PER_HOUR = 8;

export type MessageStateField = "read" | "resolved";

export interface ContactMessageInput {
  websiteId: WebsiteId;
  name: string;
  email: string | null;
  phone: string | null;
  phoneE164: string | null;
  subject: string;
  body: string;
  sourcePage: string | null;
}

/**
 * Same shape as the browser's email check, so a submission the form accepts is
 * not then rejected by the server for a different reason.
 */
export function isValidContactEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * An enquiry must be answerable. Either channel will do, but not neither.
 */
export function hasUsableReplyChannel(email: string | null, phone: string | null): boolean {
  return Boolean(email) || Boolean(phone);
}

/**
 * Normalizes the page an enquiry came from to a bare path.
 *
 * Query strings, fragments, and absolute URLs are rejected rather than trimmed,
 * matching the project's analytics privacy rule that no free-form URL data is
 * stored. Anything unrecognised becomes null instead of failing the submission —
 * this is diagnostic context, not something worth losing a customer message for.
 */
export function normalizeSourcePage(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  if (!trimmed || trimmed.length > MAX_MESSAGE_SOURCE_PAGE_LENGTH) {
    return null;
  }

  return /^\/[a-z0-9\-/]*$/.test(trimmed) ? trimmed : null;
}

/**
 * Per-IP hourly bucket. The address is hashed so the raw IP is never stored.
 */
export function buildContactRateLimitKey(ip: string, now: Date = new Date()): string {
  const hourKey = now.toISOString().slice(0, 13).replace(/[-T:]/g, "");
  const hashedIp = createHash("sha256").update(ip || "unknown").digest("hex").slice(0, 32);

  return `${hashedIp}_${hourKey}`;
}
