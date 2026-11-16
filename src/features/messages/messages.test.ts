import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  CONTACT_MESSAGES_PER_IP_PER_HOUR,
  buildContactRateLimitKey,
  hasUsableReplyChannel,
  isValidContactEmail,
  normalizeSourcePage,
} from "../../../functions/src/messages";

const functionsSourceUrl = new URL("../../../functions/src/index.ts", import.meta.url);
const rulesSourceUrl = new URL("../../../firestore.rules", import.meta.url);

function getCallable(source: string, name: string) {
  const start = source.indexOf(`export const ${name}`);
  expect(start).toBeGreaterThan(-1);

  return source.slice(start, start + 3_000);
}

describe("contact message validation", () => {
  it("accepts ordinary addresses and rejects malformed ones", () => {
    expect(isValidContactEmail("rider@example.com.au")).toBe(true);
    expect(isValidContactEmail("rider@example")).toBe(false);
    expect(isValidContactEmail("rider example.com")).toBe(false);
    expect(isValidContactEmail("")).toBe(false);
  });

  it("requires a way to reply", () => {
    expect(hasUsableReplyChannel("rider@example.com", null)).toBe(true);
    expect(hasUsableReplyChannel(null, "0412 345 678")).toBe(true);
    expect(hasUsableReplyChannel("rider@example.com", "0412 345 678")).toBe(true);
    expect(hasUsableReplyChannel(null, null)).toBe(false);
  });
});

describe("source page normalization", () => {
  it("keeps a bare path", () => {
    expect(normalizeSourcePage("/contact-us")).toBe("/contact-us");
    expect(normalizeSourcePage("/")).toBe("/");
  });

  it("drops anything carrying free-form URL data, per the analytics privacy rule", () => {
    expect(normalizeSourcePage("/contact-us?utm_source=google&gclid=abc")).toBeNull();
    expect(normalizeSourcePage("/contact-us#section")).toBeNull();
    expect(normalizeSourcePage("https://example.com/contact-us")).toBeNull();
    expect(normalizeSourcePage("/Contact-Us")).toBeNull();
  });

  it("degrades to null rather than rejecting the enquiry", () => {
    // This is diagnostic context. A customer's message must not be lost over it.
    expect(normalizeSourcePage(undefined)).toBeNull();
    expect(normalizeSourcePage(12345)).toBeNull();
    expect(normalizeSourcePage("/" + "a".repeat(200))).toBeNull();
  });
});

describe("contact rate limiting", () => {
  it("buckets the same address into one key per hour", () => {
    const first = new Date("2026-09-08T04:05:00Z");
    const later = new Date("2026-09-08T04:55:00Z");
    const nextHour = new Date("2026-09-08T05:01:00Z");

    expect(buildContactRateLimitKey("203.0.113.9", first)).toBe(
      buildContactRateLimitKey("203.0.113.9", later),
    );
    expect(buildContactRateLimitKey("203.0.113.9", first)).not.toBe(
      buildContactRateLimitKey("203.0.113.9", nextHour),
    );
  });

  it("separates different addresses", () => {
    const now = new Date("2026-09-08T04:05:00Z");

    expect(buildContactRateLimitKey("203.0.113.9", now)).not.toBe(
      buildContactRateLimitKey("203.0.113.10", now),
    );
  });

  it("never puts a raw address in the document id", () => {
    const key = buildContactRateLimitKey("203.0.113.9", new Date("2026-09-08T04:05:00Z"));

    expect(key).not.toContain("203.0.113.9");
    expect(key).toMatch(/^[0-9a-f]{32}_\d{10}$/);
  });

  it("caps submissions per address per hour", () => {
    expect(CONTACT_MESSAGES_PER_IP_PER_HOUR).toBeGreaterThan(0);
    expect(CONTACT_MESSAGES_PER_IP_PER_HOUR).toBeLessThanOrEqual(20);
  });
});

describe("message callable contract", () => {
  it("sets handling state on the server and never from the request", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const callable = getCallable(source, "submitContactMessage");

    expect(callable).toContain("read: false");
    expect(callable).toContain("resolved: false");
    expect(callable).toContain("createdAt: FieldValue.serverTimestamp()");
    // The request object is only consulted through the validator, so a caller
    // cannot smuggle in its own read/resolved/createdAt values.
    expect(callable).toContain("readContactMessage(request.data)");
    expect(callable).not.toContain("request.data.read");
    expect(callable).not.toContain("request.data.createdAt");
  });

  it("rate limits and restricts origins on the public endpoint", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const callable = getCallable(source, "submitContactMessage");

    expect(callable).toContain("assertContactMessageRateLimit");
    expect(callable).toContain("cors: CONTACT_MESSAGE_ORIGINS");
    expect(callable).toContain("enforceAppCheck: messagesRequireAppCheck");
  });

  it("requires an admin before any message state can change", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const callable = getCallable(source, "updateMessageState");

    expect(callable).toContain("await assertAdmin(request.auth?.uid)");
  });
});

describe("firestore rules for the shared inbox", () => {
  it("keeps enquiries admin-read and client-unwritable", async () => {
    const rules = await readFile(rulesSourceUrl, "utf8");
    const block = rules.slice(
      rules.indexOf("match /messages/{messageId}"),
      rules.indexOf("match /contactRateLimits"),
    );

    expect(block).toContain("allow read: if isAdmin();");
    expect(block).toContain("allow create, update, delete: if false;");
  });

  it("hides the rate limit counters from every client", async () => {
    const rules = await readFile(rulesSourceUrl, "utf8");
    const block = rules.slice(rules.indexOf("match /contactRateLimits"));

    expect(block.slice(0, 200)).toContain("allow read, write: if false;");
  });
});
