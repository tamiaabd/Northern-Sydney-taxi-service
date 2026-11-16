import { createHash } from "node:crypto";

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [key, canonicalize(item)]));
  }
  return value;
}

/** Bind an attempt to the request, including contact details and website.
 * Ignore the preview and analytics metadata, which can change on recovery.
 */
export function bookingRequestFingerprint(data: Record<string, unknown>): string {
  const core = { ...data };
  for (const key of ["checkoutAttemptId", "acknowledgedPricingFingerprint", "acknowledgedPaymentTotalCents", "analyticsSessionId", "clientEstimatedFareCents"]) {
    delete core[key];
  }
  return createHash("sha256").update(JSON.stringify(canonicalize(core))).digest("hex");
}

export function checkoutAttemptKey(attemptId: string): string {
  return createHash("sha256").update(attemptId).digest("hex");
}
