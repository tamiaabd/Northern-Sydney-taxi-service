// Central website (tenant) configuration for the shared backend.
//
// One Firebase project (`silver-texi`) is the authoritative backend for fare
// settings, bookings, and messages across all public websites. This file is the
// single source of truth for which websites exist, what they are called, and
// which per-website Firestore documents they own.
//
// SECURITY: a websiteId is a tenant TAG, never an authorization decision. Nothing
// here grants privilege. Admin authorization is always `assertAdmin(uid)` against
// the `admins/{uid}` allowlist, and it never consults a websiteId, a
// client-supplied label, or an Origin header.
//
// This file mirrors `functions/src/websites.ts`, which is the authoritative
// copy. The functions package is a separate npm workspace and cannot import from
// the Next.js `src/` tree, so the values are duplicated here — keep the two in
// sync, exactly like `business-info.ts`. `websites.test.ts` locks them together.

export const WEBSITE_IDS = ["northern_silver_taxi", "silver_cab", "airport_taxi", "velora"] as const;

export type WebsiteId = (typeof WEBSITE_IDS)[number];

// Default for legacy client operations, never for classifying stored records.
export const DEFAULT_WEBSITE_ID: WebsiteId = "northern_silver_taxi";

// Shown instead of a website name when a record's origin is genuinely unknown.
// Never collapse this into "Northern Silver Taxi" — that would silently attribute
// records to a website they may not have come from.
export const UNSPECIFIED_WEBSITE_LABEL = "Unspecified";

export interface WebsiteConfig {
  id: WebsiteId;
  /** Full name used in admin UI, badges, copied summaries, and emails. */
  label: string;
  /**
   * Document id under the `settings` collection holding this website's fares.
   *
   * Northern keeps the original "fare" id so its live pricing document is never
   * migrated, renamed, or rewritten by this integration.
   */
  fareDocumentId: string;
  /** Public brand domain, for customer-facing copy. */
  domain: string;
  /** Public customer support and booking email. */
  email: string;
}

export const WEBSITES: Record<WebsiteId, WebsiteConfig> = {
  northern_silver_taxi: {
    id: "northern_silver_taxi",
    label: "Northern Silver Taxi",
    fareDocumentId: "fare",
    domain: "northernsilvertaxisydney.com.au",
    email: "book@northernsilvertaxisydney.com.au",
  },
  silver_cab: {
    id: "silver_cab",
    label: "Silver Cab Sydney",
    fareDocumentId: "fare_silver_cab",
    domain: "silver-cab-sydney-2026.web.app",
    email: "book@silvercabsydney.com.au",
  },
  airport_taxi: {
    id: "airport_taxi",
    label: "Airport Taxi",
    fareDocumentId: "fare_airport_taxi",
    domain: "airporttaxisydney.com",
    email: "book@airporttaxisydney.com",
  },
  velora: {
    id: "velora",
    label: "Velora Hire Cars",
    fareDocumentId: "fare_velora",
    domain: "velorachauffeurhirecars.com.au",
    email: "book@velorachauffeurhirecars.com.au",
  },
};

export const FARE_CONFIG_COLLECTION = "settings";

export function isWebsiteId(value: unknown): value is WebsiteId {
  return typeof value === "string" && (WEBSITE_IDS as readonly string[]).includes(value);
}

export function getWebsiteConfig(websiteId: WebsiteId): WebsiteConfig {
  return WEBSITES[websiteId];
}

/**
 * Fare settings document id for a website.
 *
 * Northern resolves to the legacy "fare" document; Silver Cab resolves to a
 * separate sibling document. Because they are distinct documents, saving one
 * website's fares cannot alter the other's.
 */
export function getFareDocumentId(websiteId: WebsiteId): string {
  return WEBSITES[websiteId].fareDocumentId;
}

/**
 * Display label for a possibly-untrusted value.
 *
 * Always renders a known constant, so a hostile or malformed stored value can
 * never be echoed into the admin UI.
 */
export function getWebsiteLabel(value: unknown): string {
  return isWebsiteId(value) ? WEBSITES[value].label : UNSPECIFIED_WEBSITE_LABEL;
}

// ---------------------------------------------------------------------------
// Legacy records without a websiteId
// ---------------------------------------------------------------------------

// Origin is determined only by a valid stored tag. Historical timestamps never
// establish a website. The empty legacy cutoff also disables the backfill tool.
export const WEBSITE_CLASSIFICATION_MODE = "explicit_tags_only" as const;
export const WEBSITE_TAGGING_CUTOFF_ISO: string = "";

export const WEBSITE_TAGGING_CUTOFF_MS = Date.parse(WEBSITE_TAGGING_CUTOFF_ISO);

/**
 * Resolves the website a record belongs to.
 *
 * Returns null when the origin is genuinely unknown, so callers must decide how
 * to present that rather than silently defaulting to a website.
 *
 * @param websiteId  the stored tag, which may be missing or malformed
 * @param createdAtMs  creation time in epoch ms, or null when unavailable
 */
export function resolveWebsiteId(
  websiteId: unknown,
  createdAtMs: number | null,
  cutoffMs: number = WEBSITE_TAGGING_CUTOFF_MS,
): WebsiteId | null {
  if (isWebsiteId(websiteId)) {
    return websiteId;
  }

  // Retain timestamp arguments for existing callers; they do not classify origin.
  void createdAtMs;
  void cutoffMs;

  return null;
}

/** Display label for a record, including the Unspecified case. */
export function resolveWebsiteLabel(
  websiteId: unknown,
  createdAtMs: number | null,
): string {
  const resolved = resolveWebsiteId(websiteId, createdAtMs);

  return resolved ? WEBSITES[resolved].label : UNSPECIFIED_WEBSITE_LABEL;
}
