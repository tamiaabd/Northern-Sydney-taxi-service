"use client";

const GOOGLE_ADS_ID = "AW-18168503671";
const CONTACT_CONVERSION_ID = "AW-18168503671/DbDuCLT8_bAcEPe6tddD";
// Second Google Ads property used for purchase-conversion tracking. gtag.js is
// fetched once and supports multiple `config` calls, so this account runs
// alongside the primary one instead of replacing it.
const GOOGLE_ADS_PURCHASE_ID = "AW-18318314053";
const PURCHASE_CONVERSION_ID = "AW-18318314053/a4N8CMzO_9scEMWU7Z5E";
const PURCHASE_CONVERSION_FIRED_KEY = "nst-purchase-conversion-fired";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    nstGoogleConsentDefaultSet?: boolean;
    nstGoogleTagConfigured?: string[];
  }
}

const LEGACY_CONSENT_STORAGE_KEY = "nst-ad-consent";
const CONSENT_STORAGE_KEY = "nst-measurement-consent-v2";
const ANALYTICS_SESSION_STORAGE_KEY = "nst-analytics-session-v2";
const ANALYTICS_QUEUE_STORAGE_KEY = "nst-analytics-queue-v2";
export const MEASUREMENT_CONSENT_CHANGE_EVENT = "nst-measurement-consent-change";
export const AD_CONSENT_CHANGE_EVENT = MEASUREMENT_CONSENT_CHANGE_EVENT;

export interface MeasurementConsent {
  version: 2;
  analytics: boolean;
  advertising: boolean;
  updatedAt: string;
}

let adsLoadPromise: Promise<void> | null = null;
let adsConfigured = false;
let purchaseAdsConfigured = false;
let consentDefaultsSet = false;
let storedConsentApplied = false;
const purchaseConversionsInFlight = new Set<string>();

function clearFirstPartyAnalyticsStorage() {
  try {
    window.sessionStorage.removeItem(ANALYTICS_SESSION_STORAGE_KEY);
    window.sessionStorage.removeItem(ANALYTICS_QUEUE_STORAGE_KEY);
    window.sessionStorage.removeItem(PURCHASE_CONVERSION_FIRED_KEY);
  } catch {
    // The consent state still blocks collection when session storage is unavailable.
  }
}

export function getStoredMeasurementConsent(): MeasurementConsent | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const stored = JSON.parse(window.localStorage.getItem(CONSENT_STORAGE_KEY) ?? "null") as Partial<MeasurementConsent> | null;
    return stored?.version === 2 &&
      typeof stored.analytics === "boolean" &&
      typeof stored.advertising === "boolean" &&
      typeof stored.updatedAt === "string"
      ? {
          version: 2,
          analytics: stored.analytics,
          advertising: stored.analytics && stored.advertising,
          updatedAt: stored.updatedAt,
        }
      : null;
  } catch {
    return null;
  }

}

export function getMeasurementConsentSnapshot() {
  const consent = getStoredMeasurementConsent();
  if (!consent) return "none";
  if (consent.advertising) return "all";
  if (consent.analytics) return "analytics";
  return "denied";
}

export function getGoogleConsentSettings(
  consent: Pick<MeasurementConsent, "analytics" | "advertising">,
) {
  const analyticsChoice = consent.analytics ? "granted" : "denied";
  const advertisingChoice = consent.analytics && consent.advertising ? "granted" : "denied";
  return {
    analytics_storage: analyticsChoice,
    ad_storage: advertisingChoice,
    ad_user_data: advertisingChoice,
    ad_personalization: advertisingChoice,
  } as const;
}

function updateConsent(consent: Pick<MeasurementConsent, "analytics" | "advertising">) {
  window.gtag?.("consent", "update", getGoogleConsentSettings(consent));
}

function initializeGtagQueue() {
  window.dataLayer = window.dataLayer || [];
  window.gtag =
    window.gtag ||
    function gtag(...args: unknown[]) {
      window.dataLayer?.push(args);
    };

  const headConfiguredTags = window.nstGoogleTagConfigured ?? [];
  consentDefaultsSet ||= window.nstGoogleConsentDefaultSet === true;
  adsConfigured ||= headConfiguredTags.includes(GOOGLE_ADS_ID);
  purchaseAdsConfigured ||= headConfiguredTags.includes(GOOGLE_ADS_PURCHASE_ID);

  if (!consentDefaultsSet) {
    // Consent Mode v2: default everything to denied until the visitor accepts in the banner.
    window.gtag("consent", "default", {
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
      analytics_storage: "denied",
      wait_for_update: 500,
    });
    consentDefaultsSet = true;
    window.nstGoogleConsentDefaultSet = true;
  }

  if (!storedConsentApplied) {
    const stored = getStoredMeasurementConsent();
    if (stored) {
      updateConsent(stored);
    }
    storedConsentApplied = true;
  }

  if (!adsConfigured) {
    window.gtag("js", new Date());
    window.gtag("config", GOOGLE_ADS_ID);
    adsConfigured = true;
  }

  if (!purchaseAdsConfigured) {
    window.gtag("config", GOOGLE_ADS_PURCHASE_ID);
    purchaseAdsConfigured = true;
  }
}

export function setMeasurementConsent(analytics: boolean, advertising: boolean) {
  if (typeof window === "undefined") {
    return;
  }

  const consent: MeasurementConsent = {
    version: 2,
    analytics,
    advertising: analytics && advertising,
    updatedAt: new Date().toISOString(),
  };

  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(consent));
    window.localStorage.removeItem(LEGACY_CONSENT_STORAGE_KEY);
  } catch {
    // Ignore storage errors (e.g. private mode); consent still applies for this session.
  }

  if (!consent.analytics) clearFirstPartyAnalyticsStorage();

  initializeGtagQueue();
  updateConsent(consent);
  window.dispatchEvent(new Event(MEASUREMENT_CONSENT_CHANGE_EVENT));
}

export function resetMeasurementConsent() {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.removeItem(CONSENT_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_CONSENT_STORAGE_KEY);
  } catch {
    // The banner can still be reopened for this page even if storage is unavailable.
  }

  clearFirstPartyAnalyticsStorage();
  updateConsent({ analytics: false, advertising: false });
  window.dispatchEvent(new Event(MEASUREMENT_CONSENT_CHANGE_EVENT));
}

export const resetAdConsent = resetMeasurementConsent;

export function ensureGoogleAdsLoaded() {
  if (typeof window === "undefined") {
    return Promise.resolve();
  }

  initializeGtagQueue();

  if (adsLoadPromise) {
    return adsLoadPromise;
  }

  const existingScript = document.querySelector<HTMLScriptElement>(
    'script[src*="googletagmanager.com/gtag/js?id="]',
  );

  if (existingScript) {
    adsLoadPromise = Promise.resolve();
    return adsLoadPromise;
  }

  adsLoadPromise = new Promise<void>((resolve) => {
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GOOGLE_ADS_ID}`;
    script.onload = () => resolve();
    script.onerror = () => resolve();
    document.head.appendChild(script);
  });

  return adsLoadPromise;
}

export function trackContactConversion() {
  if (typeof window === "undefined") {
    return;
  }

  void ensureGoogleAdsLoaded();

  window.gtag?.("event", "conversion", {
    send_to: CONTACT_CONVERSION_ID,
  });
}

export function trackPurchaseConversion(transactionId?: string) {
  if (typeof window === "undefined") {
    return;
  }

  void ensureGoogleAdsLoaded();

  window.gtag?.("event", "conversion", {
    send_to: PURCHASE_CONVERSION_ID,
    ...(transactionId ? { transaction_id: transactionId } : {}),
  });
}

/**
 * Fires the Google Ads purchase conversion once after Stripe Checkout. The
 * identifiers in the success URL are lookup keys only; the supplied verifier
 * must confirm the server-side Checkout Session before the event is sent.
 */
export async function firePurchaseConversionOnCheckoutReturn(
  verifyCheckout: (bookingId: string, checkoutSessionId: string) => Promise<boolean>,
) {
  if (typeof window === "undefined") {
    return false;
  }

  const params = new URLSearchParams(window.location.search);
  const bookingId = params.get("booking_id");
  const checkoutSessionId = params.get("checkout_session_id");
  if (!bookingId || !checkoutSessionId) {
    return false;
  }

  const dedupeKey = `${bookingId}:${checkoutSessionId}`;
  try {
    const parsed = JSON.parse(
      window.sessionStorage.getItem(PURCHASE_CONVERSION_FIRED_KEY) ?? "[]",
    ) as unknown;
    const fired = Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === "string")
      : [];
    if (fired.includes(dedupeKey)) {
      return false;
    }
  } catch {
    // Continue with server verification. Google's transaction_id remains the
    // authoritative dedupe signal when browser storage is unavailable.
  }

  // React Strict Mode can start the same async verification twice before
  // session storage is updated.
  if (purchaseConversionsInFlight.has(dedupeKey)) {
    return false;
  }

  purchaseConversionsInFlight.add(dedupeKey);
  try {
    if (!(await verifyCheckout(bookingId, checkoutSessionId))) {
      return false;
    }

    try {
      const parsed = JSON.parse(
        window.sessionStorage.getItem(PURCHASE_CONVERSION_FIRED_KEY) ?? "[]",
      ) as unknown;
      const fired = Array.isArray(parsed)
        ? parsed.filter((value): value is string => typeof value === "string")
        : [];
      if (fired.includes(dedupeKey)) {
        return false;
      }
      fired.push(dedupeKey);
      window.sessionStorage.setItem(
        PURCHASE_CONVERSION_FIRED_KEY,
        JSON.stringify(fired.slice(-50)),
      );
    } catch {
      // The verified Stripe session id still provides Google-side deduplication.
    }

    trackPurchaseConversion(checkoutSessionId);
    return true;
  } catch {
    // Fail closed when Firebase or Stripe cannot verify the payment.
    return false;
  } finally {
    purchaseConversionsInFlight.delete(dedupeKey);
  }
}
