"use client";

import { httpsCallable } from "firebase/functions";
import { getStoredMeasurementConsent } from "@/lib/google-ads";
import { getClientFunctions } from "@/lib/firebase";
import type {
  AnalyticsCampaign,
  AnalyticsFunnelStep,
  AnalyticsLandingCategory,
  AnalyticsSource,
  BrowserAnalyticsEvent,
  BrowserAnalyticsEventType,
  AnalyticsBatchResult,
  AnalyticsScope,
} from "@/features/analytics/types";

const SESSION_KEY = "nst-analytics-session-v2";
const QUEUE_KEY = "nst-analytics-queue-v2";
const SESSION_IDLE_MS = 30 * 60 * 1000;
const MAX_QUEUE_LENGTH = 100;

interface AnalyticsSessionState {
  id: string;
  lastActivityAt: number;
  emittedKeys: string[];
}

interface QueuedAnalyticsEvent {
  sessionId: string;
  event: BrowserAnalyticsEvent;
}

let flushPromise: Promise<void> | null = null;

function randomUuid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function analyticsAllowed() {
  return getStoredMeasurementConsent()?.analytics === true;
}

function readSession(): AnalyticsSessionState | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(SESSION_KEY) ?? "null") as Partial<AnalyticsSessionState> | null;
    return parsed &&
      typeof parsed.id === "string" &&
      typeof parsed.lastActivityAt === "number" &&
      Array.isArray(parsed.emittedKeys)
      ? { id: parsed.id, lastActivityAt: parsed.lastActivityAt, emittedKeys: parsed.emittedKeys.filter((key): key is string => typeof key === "string") }
      : null;
  } catch {
    return null;
  }
}

function writeSession(session: AnalyticsSessionState) {
  try {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Tracking remains best-effort when browser storage is unavailable.
  }
}

export function isAnalyticsSessionExpired(lastActivityAt: number, now = Date.now()) {
  return now - lastActivityAt > SESSION_IDLE_MS;
}

function ensureSession() {
  if (!analyticsAllowed() || typeof window === "undefined") {
    return null;
  }

  const now = Date.now();
  const current = readSession();
  const session =
    current && !isAnalyticsSessionExpired(current.lastActivityAt, now)
      ? { ...current, lastActivityAt: now }
      : { id: randomUuid(), lastActivityAt: now, emittedKeys: [] };

  writeSession(session);
  return session;
}

function readQueue(): QueuedAnalyticsEvent[] {
  if (typeof window === "undefined") {
    return [];
  }

  try {
    const value = JSON.parse(window.sessionStorage.getItem(QUEUE_KEY) ?? "[]") as unknown;
    if (!Array.isArray(value)) {
      return [];
    }

    return value.filter((item): item is QueuedAnalyticsEvent => {
      if (!item || typeof item !== "object") {
        return false;
      }
      const candidate = item as Partial<QueuedAnalyticsEvent>;
      return typeof candidate.sessionId === "string" && Boolean(candidate.event && typeof candidate.event === "object");
    });
  } catch {
    return [];
  }
}

function writeQueue(queue: QueuedAnalyticsEvent[]) {
  try {
    window.sessionStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-MAX_QUEUE_LENGTH)));
  } catch {
    // Do not fall back to persistent storage.
  }
}

function normalizeHostname(value: string) {
  return value.toLowerCase().replace(/^www\./, "");
}

export function classifyAcquisition(): {
  source: AnalyticsSource;
  campaign: AnalyticsCampaign;
  landingCategory: AnalyticsLandingCategory;
} {
  const currentUrl = new URL(window.location.href);
  const source = currentUrl.searchParams.get("utm_source")?.trim().toLowerCase() ?? "";
  const medium = currentUrl.searchParams.get("utm_medium")?.trim().toLowerCase() ?? "";
  const hasPaidGoogleEvidence =
    currentUrl.searchParams.has("gclid") ||
    currentUrl.searchParams.has("gbraid") ||
    currentUrl.searchParams.has("wbraid") ||
    ((source === "google" || source === "googleads") && ["cpc", "ppc", "paid", "paidsearch"].includes(medium));
  let referrerHost = "";

  try {
    referrerHost = document.referrer ? normalizeHostname(new URL(document.referrer).hostname) : "";
  } catch {
    referrerHost = "";
  }

  const ownHost = normalizeHostname(window.location.hostname);
  const approvedSource: AnalyticsSource = hasPaidGoogleEvidence
    ? "google_ads"
    : referrerHost.includes("google.")
      ? "google_organic"
      : !referrerHost || referrerHost === ownHost
        ? source
          ? "other"
          : "direct"
        : "referral";

  return {
    source: approvedSource,
    campaign: approvedSource === "google_ads" ? "campaign_not_provided" : "not_applicable",
    landingCategory: classifyLandingCategory(window.location.pathname),
  };
}

export function classifyLandingCategory(pathname: string): AnalyticsLandingCategory {
  if (pathname === "/" || pathname === "/website") return "homepage";
  if (pathname === "/contact-us") return "contact";
  if (pathname === "/about-us") return "about";
  if (
    pathname === "/privacy-policy" ||
    pathname === "/cookie-policy" ||
    pathname === "/terms-and-conditions" ||
    pathname === "/fare-policy" ||
    pathname === "/payment-policy" ||
    pathname === "/refund-policy" ||
    pathname === "/cancellation-policy" ||
    pathname === "/driver-behaviour-report"
  ) {
    return "legal";
  }
  return "other";
}

function enqueueEvent(type: BrowserAnalyticsEventType, extra: Omit<BrowserAnalyticsEvent, "schemaVersion" | "eventId" | "type" | "occurredAt"> = {}) {
  const session = ensureSession();
  if (!session) return;

  const event: BrowserAnalyticsEvent = {
    schemaVersion: 2,
    eventId: randomUuid(),
    type,
    occurredAt: new Date().toISOString(),
    ...extra,
  };
  writeQueue([...readQueue(), { sessionId: session.id, event }]);
  void flushAnalyticsQueue();
}

function emitOnce(key: string, emit: () => void) {
  const session = ensureSession();
  if (!session || session.emittedKeys.includes(key)) return;
  session.emittedKeys.push(key);
  writeSession(session);
  emit();
}

export function trackWebsiteVisit() {
  emitOnce("website_visited", () => enqueueEvent("website_visited", { acquisition: classifyAcquisition() }));
}

export function trackTaxiActivation() {
  emitOnce("taxi_service_activated", () => enqueueEvent("service_activated", { scope: "taxiBookings" }));
}

export function trackTaxiFormStarted() {
  trackTaxiActivation();
  emitOnce("taxi_form_started", () => enqueueEvent("form_started", { scope: "taxiBookings" }));
}

export function trackTaxiFunnelStep(stepKey: AnalyticsFunnelStep) {
  trackTaxiActivation();
  emitOnce(`taxi_funnel_${stepKey}`, () =>
    enqueueEvent("funnel_step_viewed", { scope: "taxiBookings", stepKey }),
  );
}

function trackCall(scope: AnalyticsScope) {
  if (scope === "taxiBookings") trackTaxiActivation();
  enqueueEvent("call_clicked", { scope });
}

export function trackWebsiteCallClick() {
  trackCall("allWebsite");
}

export function trackTaxiCallClick() {
  trackCall("taxiBookings");
}

export function getAnalyticsSessionIdForBooking() {
  return ensureSession()?.id;
}

export function clearAnalyticsClientState() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
    window.sessionStorage.removeItem(QUEUE_KEY);
  } catch {
    // Consent revocation still applies in memory and blocks all future sends.
  }
}

export async function flushAnalyticsQueue() {
  if (!analyticsAllowed() || typeof window === "undefined") return;
  if (flushPromise) return flushPromise;

  flushPromise = (async () => {
    while (analyticsAllowed()) {
      const queue = readQueue();
      const first = queue[0];
      if (!first) break;

      const batchItems = queue.filter((item) => item.sessionId === first.sessionId).slice(0, 20);
      try {
        const ingest = httpsCallable<
          { version: 2; batchId: string; sessionId: string; events: BrowserAnalyticsEvent[] },
          AnalyticsBatchResult
        >(getClientFunctions(), "ingestAnalyticsBatch");
        const result = await ingest({
          version: 2,
          batchId: randomUuid(),
          sessionId: first.sessionId,
          events: batchItems.map((item) => item.event),
        });
        const handled = new Set(
          result.data.duplicateBatch
            ? batchItems.map((item) => item.event.eventId)
            : [
                ...result.data.acceptedEventIds,
                ...result.data.duplicateEventIds,
                ...result.data.rejectedEventIds,
              ],
        );
        writeQueue(readQueue().filter((item) => !handled.has(item.event.eventId)));
      } catch {
        break;
      }
    }
  })().finally(() => {
    flushPromise = null;
  });

  return flushPromise;
}
