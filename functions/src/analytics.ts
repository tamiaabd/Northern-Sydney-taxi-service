import "./runtime-options.js";
import { createHmac, createHash, randomUUID } from "crypto";
import { getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, Timestamp, getFirestore } from "firebase-admin/firestore";
import type { DocumentData, DocumentReference, Transaction, SetOptions } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { defineBoolean, defineSecret, defineString } from "firebase-functions/params";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { runMaintenanceCycle, type MaintenanceLeaseStore, type MaintenanceTask } from "./maintenance-cycle.js";

const REGION = "us-central1";
export const ANALYTICS_TIMEZONE = "Australia/Sydney";
const ANALYTICS_VERSION = 2;
const RETENTION_DAYS = 90;
const MAX_EVENTS = 20;
const MAX_PAYLOAD_BYTES = 32 * 1024;
const MAX_EVENT_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const PENDING_ATTRIBUTION_MS = 24 * 60 * 60 * 1000;
const SMALL_TRAFFIC_THRESHOLD = 5;

export const analyticsRateLimitSecret = defineSecret("ANALYTICS_RATE_LIMIT_SECRET");
export const analyticsTrackingDeployedAt = defineString("ANALYTICS_TRACKING_DEPLOYED_AT", {
  default: "",
});
const analyticsRequireAppCheck = defineBoolean("ANALYTICS_REQUIRE_APP_CHECK", { default: true });
const analyticsIngestionEnabled = defineBoolean("ANALYTICS_INGESTION_ENABLED", { default: true });
const analyticsReportingEnabled = defineBoolean("ANALYTICS_REPORTING_ENABLED", { default: true });

const browserEventTypes = new Set([
  "website_visited",
  "service_activated",
  "form_started",
  "funnel_step_viewed",
  "call_clicked",
]);
const scopes = new Set(["allWebsite", "taxiBookings"]);
const funnelSteps = new Set(["contact_details", "driver_instructions", "review_payment"]);
const sources = new Set(["google_ads", "google_organic", "direct", "referral", "other"]);
const campaigns = new Set(["campaign_not_provided", "not_applicable"]);
const landingCategories = new Set(["homepage", "contact", "about", "legal", "other"]);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type AnalyticsScope = "allWebsite" | "taxiBookings";
type BrowserEventType =
  | "website_visited"
  | "service_activated"
  | "form_started"
  | "funnel_step_viewed"
  | "call_clicked";
type FunnelStep = "contact_details" | "driver_instructions" | "review_payment";
type OperationalEventType =
  | "request_created"
  | "online_payment_started"
  | "pay_to_driver_selected"
  | "cabcharge_selected"
  | "online_payment_captured"
  | "online_payment_failed"
  | "online_payment_refunded";

interface Acquisition {
  source: string;
  campaign: string;
  landingCategory: string;
}

interface BrowserEvent {
  schemaVersion: 2;
  eventId: string;
  type: BrowserEventType;
  occurredAt: Date;
  scope?: AnalyticsScope;
  stepKey?: FunnelStep;
  acquisition?: Acquisition;
}

interface Contribution {
  schemaVersion: 2;
  consentVersion: 2;
  scope: AnalyticsScope;
  sessionId: string;
  activationAt: Timestamp;
  cohortDate: string;
  source: string;
  campaign: string;
  landingCategory: string;
  started: boolean;
  callClicked: boolean;
  converted: boolean;
  funnelStages: Record<string, boolean>;
  totalCallClicks: number;
  attributedRequests: number;
  attributedCompletedPayments: number;
  expiresAt: Timestamp;
  updatedAt: Timestamp;
}

interface Counters {
  visits: number;
  starts: number;
  callClicks: number;
  convertedSessions: number;
  requests: number;
  completedPayments: number;
  totalCallClicks: number;
}

interface Rollup extends Counters {
  schemaVersion: 2;
  scope: AnalyticsScope;
  cohortDate: string;
  funnel: Record<string, number>;
  traffic: {
    sources: Record<string, Counters>;
    campaigns: Record<string, Counters>;
    landingPages: Record<string, Counters>;
  };
  updatedAt: Timestamp;
  expiresAt: Timestamp;
}

interface OperationalRollup {
  schemaVersion: 2;
  eventDate: string;
  totalRequests: number;
  totalOnlinePaymentStarts: number;
  totalPayToDriverSelections: number;
  totalCabchargeSelections: number;
  totalCompletedOnlinePayments: number;
  totalOnlinePaymentFailures: number;
  totalRefundEvents: number;
  totalRefundAmountCents: number;
  refundedBookingIds: string[];
  updatedAt: Timestamp;
}

interface OperationalEventInput {
  id: string;
  bookingId: string;
  eventType: OperationalEventType;
  eventAt: Date;
  analyticsSessionId?: string;
  amountCents?: number;
  rideFareCents?: number;
  surchargeCents?: number;
  paymentTotalCents?: number;
  currency?: string;
  providerEventId?: string;
}

function db() {
  if (!getApps().length) initializeApp();
  return getFirestore();
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function assertExactKeys(record: Record<string, unknown>, allowed: readonly string[]) {
  const allowedSet = new Set(allowed);
  if (Object.keys(record).some((key) => !allowedSet.has(key))) {
    throw new Error("Unknown field.");
  }
}

function retentionTimestamp(from = new Date()) {
  return Timestamp.fromMillis(from.getTime() + RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

function shortRetentionTimestamp(from = new Date()) {
  return Timestamp.fromMillis(from.getTime() + 48 * 60 * 60 * 1000);
}

export function toSydneyDate(value: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ANALYTICS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function addCalendarDays(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1, day + days, 12));
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, "0")}-${String(value.getUTCDate()).padStart(2, "0")}`;
}

export function getSydneyDateRanges(days: 7 | 30 | 90, now = new Date()) {
  const endDate = toSydneyDate(now);
  const startDate = addCalendarDays(endDate, -(days - 1));
  const previousEndDate = addCalendarDays(startDate, -1);
  const previousStartDate = addCalendarDays(previousEndDate, -(days - 1));
  return { startDate, endDate, previousStartDate, previousEndDate };
}

function emptyCounters(): Counters {
  return {
    visits: 0,
    starts: 0,
    callClicks: 0,
    convertedSessions: 0,
    requests: 0,
    completedPayments: 0,
    totalCallClicks: 0,
  };
}

function emptyRollup(scope: AnalyticsScope, date: string): Rollup {
  return {
    schemaVersion: 2,
    scope,
    cohortDate: date,
    ...emptyCounters(),
    funnel: {
      service_activated: 0,
      form_started: 0,
      contact_details: 0,
      driver_instructions: 0,
      review_payment: 0,
      request_created: 0,
    },
    traffic: { sources: {}, campaigns: {}, landingPages: {} },
    updatedAt: Timestamp.now(),
    expiresAt: retentionTimestamp(),
  };
}

function emptyOperationalRollup(date: string): OperationalRollup {
  return {
    schemaVersion: 2,
    eventDate: date,
    totalRequests: 0,
    totalOnlinePaymentStarts: 0,
    totalPayToDriverSelections: 0,
    totalCabchargeSelections: 0,
    totalCompletedOnlinePayments: 0,
    totalOnlinePaymentFailures: 0,
    totalRefundEvents: 0,
    totalRefundAmountCents: 0,
    refundedBookingIds: [],
    updatedAt: Timestamp.now(),
  };
}

function contributionCounters(value: Contribution): Counters {
  return {
    visits: 1,
    starts: value.started ? 1 : 0,
    callClicks: value.callClicked ? 1 : 0,
    convertedSessions: value.converted ? 1 : 0,
    requests: value.attributedRequests,
    completedPayments: value.attributedCompletedPayments,
    totalCallClicks: value.totalCallClicks,
  };
}

function addCounters(target: Counters, value: Counters, multiplier = 1) {
  for (const key of Object.keys(value) as Array<keyof Counters>) {
    target[key] = Math.max(0, target[key] + value[key] * multiplier);
  }
}

function trafficKeys(value: Contribution) {
  return {
    source: value.source,
    campaign: `${value.source}__${value.campaign}`,
    landing: value.landingCategory,
  };
}

function applyContribution(rollup: Rollup, value: Contribution, multiplier: 1 | -1) {
  const counters = contributionCounters(value);
  addCounters(rollup, counters, multiplier);
  const keys = trafficKeys(value);

  for (const [group, key] of [
    [rollup.traffic.sources, keys.source],
    [rollup.traffic.campaigns, keys.campaign],
    [rollup.traffic.landingPages, keys.landing],
  ] as Array<[Record<string, Counters>, string]>) {
    group[key] ??= emptyCounters();
    addCounters(group[key], counters, multiplier);
    if (group[key].visits === 0) delete group[key];
  }

  const stages: Record<string, boolean> = {
    service_activated: Boolean(value.funnelStages.service_activated),
    form_started: value.started,
    contact_details: Boolean(value.funnelStages.contact_details),
    driver_instructions: Boolean(value.funnelStages.driver_instructions),
    review_payment: Boolean(value.funnelStages.review_payment),
    request_created: value.converted,
  };
  for (const [key, present] of Object.entries(stages)) {
    if (present) rollup.funnel[key] = Math.max(0, (rollup.funnel[key] ?? 0) + multiplier);
  }
  rollup.updatedAt = Timestamp.now();
}

function contributionRef(scope: AnalyticsScope, sessionId: string) {
  return db().collection("analyticsContributions").doc(`${scope}_${sessionId}`);
}

function sessionRef(sessionId: string) {
  return db()
    .collection("analyticsSessions")
    .doc(createHash("sha256").update(sessionId).digest("hex"));
}

export function browserEventDocumentId(sessionId: string, eventId: string) {
  return createHash("sha256")
    .update(`${ANALYTICS_VERSION}:${sessionId}:${eventId}`)
    .digest("hex");
}

export function operationalEventDocumentId(id: string) {
  return createHash("sha256").update(id).digest("hex");
}

function rollupRef(scope: AnalyticsScope, date: string) {
  return db().collection("analyticsRollups").doc(`${scope}_${date}`);
}

function contributionFromSnapshot(data: DocumentData | undefined): Contribution | null {
  return data ? (data as Contribution) : null;
}

async function replaceContributionInRollups(
  transaction: Transaction,
  previous: Contribution | null,
  next: Contribution,
) {
  const refs = new Map<string, DocumentReference>();
  if (previous) refs.set(previous.cohortDate, rollupRef(previous.scope, previous.cohortDate));
  refs.set(next.cohortDate, rollupRef(next.scope, next.cohortDate));
  const snapshots = await Promise.all([...refs.values()].map((ref) => transaction.get(ref)));
  const rollups = new Map<string, Rollup>();
  [...refs.keys()].forEach((date, index) => {
    const snapshot = snapshots[index];
    rollups.set(date, snapshot.exists ? (snapshot.data() as Rollup) : emptyRollup(next.scope, date));
  });
  if (previous) applyContribution(rollups.get(previous.cohortDate)!, previous, -1);
  applyContribution(rollups.get(next.cohortDate)!, next, 1);
  for (const [date, rollup] of rollups) transaction.set(refs.get(date)!, rollup);
}

async function replaceContributionsInRollups(
  transaction: Transaction,
  replacements: Array<{ previous: Contribution | null; next: Contribution }>,
) {
  const refs = new Map<string, DocumentReference>();
  for (const { previous, next } of replacements) {
    if (previous) refs.set(`${previous.scope}_${previous.cohortDate}`, rollupRef(previous.scope, previous.cohortDate));
    refs.set(`${next.scope}_${next.cohortDate}`, rollupRef(next.scope, next.cohortDate));
  }
  const entries = [...refs.entries()];
  const snapshots = await Promise.all(entries.map(([, ref]) => transaction.get(ref)));
  const rollups = new Map<string, Rollup>();
  entries.forEach(([key], index) => {
    const [scope, ...dateParts] = key.split("_");
    const date = dateParts.join("_");
    rollups.set(key, snapshots[index].exists
      ? (snapshots[index].data() as Rollup)
      : emptyRollup(scope as AnalyticsScope, date));
  });
  for (const { previous, next } of replacements) {
    if (previous) applyContribution(rollups.get(`${previous.scope}_${previous.cohortDate}`)!, previous, -1);
    applyContribution(rollups.get(`${next.scope}_${next.cohortDate}`)!, next, 1);
  }
  entries.forEach(([key, ref]) => transaction.set(ref, rollups.get(key)!));
}

export function parseBrowserEvent(value: unknown, now: Date): BrowserEvent {
  const record = asRecord(value);
  assertExactKeys(record, ["schemaVersion", "eventId", "type", "occurredAt", "scope", "stepKey", "acquisition"]);
  if (record.schemaVersion !== 2 || typeof record.eventId !== "string" || !uuidPattern.test(record.eventId)) {
    throw new Error("Invalid event identity.");
  }
  if (typeof record.type !== "string" || !browserEventTypes.has(record.type)) throw new Error("Invalid event type.");
  if (typeof record.occurredAt !== "string" || record.occurredAt.length > 40) throw new Error("Invalid event time.");
  const occurredAt = new Date(record.occurredAt);
  if (
    Number.isNaN(occurredAt.getTime()) ||
    occurredAt.getTime() < now.getTime() - MAX_EVENT_AGE_MS ||
    occurredAt.getTime() > now.getTime() + MAX_FUTURE_SKEW_MS
  ) throw new Error("Event time is outside the accepted window.");

  const type = record.type as BrowserEventType;
  const scope = record.scope;
  if (scope !== undefined && (typeof scope !== "string" || !scopes.has(scope))) throw new Error("Invalid event scope.");
  const stepKey = record.stepKey;
  if (stepKey !== undefined && (typeof stepKey !== "string" || !funnelSteps.has(stepKey))) throw new Error("Invalid funnel step.");
  if (type === "website_visited" && (scope !== undefined || stepKey !== undefined)) {
    throw new Error("Website visit metadata is invalid.");
  }
  if (type === "funnel_step_viewed" && (!stepKey || scope !== "taxiBookings")) throw new Error("Funnel metadata is required.");
  if ((type === "service_activated" || type === "form_started") && (scope !== "taxiBookings" || stepKey !== undefined)) throw new Error("Taxi scope is required.");
  if (type === "call_clicked" && (!scope || stepKey !== undefined)) throw new Error("Call scope is required.");

  let acquisition: Acquisition | undefined;
  if (record.acquisition !== undefined) {
    if (type !== "website_visited") throw new Error("Acquisition is allowed only on a website visit.");
    const data = asRecord(record.acquisition);
    assertExactKeys(data, ["source", "campaign", "landingCategory"]);
    if (
      typeof data.source !== "string" || !sources.has(data.source) ||
      typeof data.campaign !== "string" || !campaigns.has(data.campaign) ||
      typeof data.landingCategory !== "string" || !landingCategories.has(data.landingCategory)
    ) throw new Error("Invalid acquisition category.");
    if (
      (data.source === "google_ads" && data.campaign !== "campaign_not_provided") ||
      (data.source !== "google_ads" && data.campaign !== "not_applicable")
    ) throw new Error("Invalid campaign status.");
    acquisition = data as unknown as Acquisition;
  }

  return {
    schemaVersion: 2,
    eventId: record.eventId,
    type,
    occurredAt,
    ...(scope ? { scope: scope as AnalyticsScope } : {}),
    ...(stepKey ? { stepKey: stepKey as FunnelStep } : {}),
    ...(acquisition ? { acquisition } : {}),
  };
}

function newContribution(scope: AnalyticsScope, sessionId: string, event: BrowserEvent, acquisition?: Acquisition): Contribution {
  const activationAt = Timestamp.fromDate(event.occurredAt);
  return {
    schemaVersion: 2,
    consentVersion: 2,
    scope,
    sessionId,
    activationAt,
    cohortDate: toSydneyDate(event.occurredAt),
    source: acquisition?.source ?? "direct",
    campaign: acquisition?.campaign ?? "not_applicable",
    landingCategory: acquisition?.landingCategory ?? "other",
    started: false,
    callClicked: false,
    converted: false,
    funnelStages: {},
    totalCallClicks: 0,
    attributedRequests: 0,
    attributedCompletedPayments: 0,
    expiresAt: retentionTimestamp(),
    updatedAt: Timestamp.now(),
  };
}

function applyBrowserEventToContribution(
  previous: Contribution | null,
  scope: AnalyticsScope,
  sessionId: string,
  event: BrowserEvent,
  initialAcquisition?: Acquisition,
) {
  const next: Contribution = previous
    ? { ...previous, funnelStages: { ...previous.funnelStages } }
    : newContribution(scope, sessionId, event, event.acquisition ?? initialAcquisition);
  const occurredAt = Timestamp.fromDate(event.occurredAt);
  if (occurredAt.toMillis() < next.activationAt.toMillis()) {
    next.activationAt = occurredAt;
    next.cohortDate = toSydneyDate(event.occurredAt);
  }
  if (event.acquisition && scope === "allWebsite") {
    next.source = event.acquisition.source;
    next.campaign = event.acquisition.campaign;
    next.landingCategory = event.acquisition.landingCategory;
  }
  if (event.type === "form_started") next.started = true;
  if (event.type === "service_activated") next.funnelStages.service_activated = true;
  if (event.type === "call_clicked" && (scope === "allWebsite" || event.scope === "taxiBookings")) {
    next.callClicked = true;
    next.totalCallClicks += 1;
  }
  if (event.type === "funnel_step_viewed" && event.stepKey) next.funnelStages[event.stepKey] = true;
  next.updatedAt = Timestamp.now();
  next.expiresAt = retentionTimestamp();
  return next;
}

async function processEvent(sessionId: string, event: BrowserEvent) {
  const key = browserEventDocumentId(sessionId, event.eventId);
  const eventKeyRef = db().collection("analyticsEventKeys").doc(key);
  const activityRef = db().collection("analyticsEvents").doc(key);
  let duplicate = false;

  await db().runTransaction(async (transaction) => {
    const keySnapshot = await transaction.get(eventKeyRef);
    if (keySnapshot.exists) {
      duplicate = true;
      return;
    }

    const targetScopes: AnalyticsScope[] = ["allWebsite"];
    if (event.scope === "taxiBookings") targetScopes.push("taxiBookings");
    const shouldReadTaxiForAcquisition = event.type === "website_visited" && !targetScopes.includes("taxiBookings");
    const readScopes: AnalyticsScope[] = shouldReadTaxiForAcquisition
      ? [...targetScopes, "taxiBookings"]
      : targetScopes;
    const contributionRefs = readScopes.map((scope) => contributionRef(scope, sessionId));
    const analyticsSessionRef = sessionRef(sessionId);
    const [analyticsSessionSnapshot, ...snapshots] = await Promise.all([
      transaction.get(analyticsSessionRef),
      ...contributionRefs.map((ref) => transaction.get(ref)),
    ]);
    const replacements: Array<{ previous: Contribution | null; next: Contribution; ref: DocumentReference }> = [];

    for (let index = 0; index < targetScopes.length; index += 1) {
      const scope = targetScopes[index];
      const previous = contributionFromSnapshot(snapshots[index].data());
      const websiteContribution = replacements.find(
        (replacement) => replacement.next.scope === "allWebsite",
      )?.next;
      const initialAcquisition =
        scope === "taxiBookings" && websiteContribution
          ? {
              source: websiteContribution.source,
              campaign: websiteContribution.campaign,
              landingCategory: websiteContribution.landingCategory,
            }
          : undefined;
      const next = applyBrowserEventToContribution(
        previous,
        scope,
        sessionId,
        event,
        initialAcquisition,
      );
      replacements.push({ previous, next, ref: contributionRefs[index] });
    }

    if (event.type === "website_visited" && event.acquisition) {
      const taxiIndex = readScopes.indexOf("taxiBookings");
      const taxiRef = contributionRefs[taxiIndex];
      const taxiSnapshot = snapshots[taxiIndex];
      if (taxiSnapshot.exists && !targetScopes.includes("taxiBookings")) {
        const previous = taxiSnapshot.data() as Contribution;
        const next = {
          ...previous,
          source: event.acquisition.source,
          campaign: event.acquisition.campaign,
          landingCategory: event.acquisition.landingCategory,
          updatedAt: Timestamp.now(),
        };
        replacements.push({ previous, next, ref: taxiRef });
      }
    }

    await replaceContributionsInRollups(transaction, replacements);
    replacements.forEach(({ ref, next }) => transaction.set(ref, next));
    const currentFirstAcceptedAt = analyticsSessionSnapshot.get("firstAcceptedEventAt");
    const nextFirstAcceptedAt =
      currentFirstAcceptedAt instanceof Timestamp &&
      currentFirstAcceptedAt.toMillis() <= event.occurredAt.getTime()
        ? currentFirstAcceptedAt
        : Timestamp.fromDate(event.occurredAt);
    transaction.set(
      analyticsSessionRef,
      {
        schemaVersion: 2,
        consentVersion: 2,
        sessionId,
        firstAcceptedEventAt: nextFirstAcceptedAt,
        lastAcceptedEventAt: Timestamp.fromDate(event.occurredAt),
        expiresAt: retentionTimestamp(),
      },
      { merge: true },
    );

    transaction.create(eventKeyRef, {
      schemaVersion: 2,
      sessionId,
      eventId: event.eventId,
      createdAt: Timestamp.now(),
      expiresAt: retentionTimestamp(),
    });
    transaction.create(activityRef, {
      schemaVersion: 2,
      sessionId,
      type: event.type,
      scopes: targetScopes,
      ...(event.stepKey ? { stepKey: event.stepKey } : {}),
      occurredAt: Timestamp.fromDate(event.occurredAt),
      receivedAt: Timestamp.now(),
      expiresAt: retentionTimestamp(),
    });
  });

  return duplicate;
}

async function assertRateLimits(sessionId: string, eventCount: number, ip: string) {
  const now = Date.now();
  const fiveMinuteBucket = Math.floor(now / (5 * 60 * 1000));
  const hourBucket = Math.floor(now / (60 * 60 * 1000));
  const day = toSydneyDate(new Date(now));
  const secret = analyticsRateLimitSecret.value() || (process.env.FUNCTIONS_EMULATOR ? "analytics-emulator-only" : "");
  if (!secret) throw new HttpsError("failed-precondition", "Analytics security is not configured.");
  const ipToken = createHmac("sha256", secret).update(`${day}:${ip}`).digest("hex");
  const refs = [
    { ref: db().collection("analyticsRateLimits").doc(`session-batch_${sessionId}_${fiveMinuteBucket}`), amount: 1, limit: 30 },
    { ref: db().collection("analyticsRateLimits").doc(`ip-batch_${ipToken}_${fiveMinuteBucket}`), amount: 1, limit: 120 },
    { ref: db().collection("analyticsRateLimits").doc(`session-event_${sessionId}_${day}`), amount: eventCount, limit: 200 },
    { ref: db().collection("analyticsRateLimits").doc(`project-event_${hourBucket}`), amount: eventCount, limit: 20_000 },
  ];

  await db().runTransaction(async (transaction) => {
    const snapshots = await Promise.all(refs.map(({ ref }) => transaction.get(ref)));
    refs.forEach(({ ref, amount, limit }, index) => {
      const current = snapshots[index].exists ? Number(snapshots[index].get("count") ?? 0) : 0;
      if (current + amount > limit) throw new HttpsError("resource-exhausted", "Analytics is temporarily rate limited.");
      transaction.set(ref, { count: current + amount, updatedAt: Timestamp.now(), expiresAt: shortRetentionTimestamp() });
    });
  });
}

async function recordIngestionAttempt(data: {
  acceptedEvents: number;
  rejectedEvents: number;
  duplicateBatch: boolean;
  duplicateEvents: number;
  acceptedBatch: boolean;
}) {
  await db().collection("analyticsIngestionAttempts").add({
    ...data,
    receivedAt: Timestamp.now(),
    expiresAt: retentionTimestamp(),
  });
}

export function boundedSubmittedEnvelopeCount(value: unknown) {
  const events = asRecord(value).events;
  return Array.isArray(events) ? Math.max(1, Math.min(events.length, MAX_EVENTS)) : 1;
}

export const ingestAnalyticsBatch = onCall(
  {
    region: REGION,
    enforceAppCheck: analyticsRequireAppCheck,
    secrets: [analyticsRateLimitSecret],
    maxInstances: 5,
    concurrency: 40,
  },
  async (request) => {
    if (!analyticsIngestionEnabled.value()) throw new HttpsError("unavailable", "Analytics collection is temporarily unavailable.");
    const raw = request.data;
    let serializedSize = 0;
    try {
      serializedSize = Buffer.byteLength(JSON.stringify(raw), "utf8");
    } catch {
      await recordIngestionAttempt({ acceptedEvents: 0, rejectedEvents: 1, duplicateBatch: false, duplicateEvents: 0, acceptedBatch: false });
      throw new HttpsError("invalid-argument", "The analytics request was invalid.");
    }
    if (serializedSize > MAX_PAYLOAD_BYTES) {
      await recordIngestionAttempt({ acceptedEvents: 0, rejectedEvents: boundedSubmittedEnvelopeCount(raw), duplicateBatch: false, duplicateEvents: 0, acceptedBatch: false });
      throw new HttpsError("invalid-argument", "The analytics request was too large.");
    }

    const record = asRecord(raw);
    try {
      assertExactKeys(record, ["version", "batchId", "sessionId", "events"]);
    } catch {
      await recordIngestionAttempt({ acceptedEvents: 0, rejectedEvents: boundedSubmittedEnvelopeCount(raw), duplicateBatch: false, duplicateEvents: 0, acceptedBatch: false });
      throw new HttpsError("invalid-argument", "The analytics request contained unsupported fields.");
    }
    if (
      record.version !== 2 ||
      typeof record.batchId !== "string" || !uuidPattern.test(record.batchId) ||
      typeof record.sessionId !== "string" || !uuidPattern.test(record.sessionId) ||
      !Array.isArray(record.events) || record.events.length === 0 || record.events.length > MAX_EVENTS
    ) {
      const rejected = Array.isArray(record.events) ? Math.max(1, Math.min(record.events.length, MAX_EVENTS)) : 1;
      await recordIngestionAttempt({ acceptedEvents: 0, rejectedEvents: rejected, duplicateBatch: false, duplicateEvents: 0, acceptedBatch: false });
      throw new HttpsError("invalid-argument", "The analytics batch was invalid.");
    }

    const sessionId = record.sessionId;
    const batchKey = createHash("sha256").update(`${sessionId}:${record.batchId}`).digest("hex");
    const batchRef = db().collection("analyticsBatches").doc(batchKey);
    if ((await batchRef.get()).exists) {
      await recordIngestionAttempt({ acceptedEvents: 0, rejectedEvents: 0, duplicateBatch: true, duplicateEvents: 0, acceptedBatch: false });
      return { accepted: 0, rejected: 0, duplicateBatch: true, acceptedEventIds: [], duplicateEventIds: [], rejectedEventIds: [] };
    }

    await assertRateLimits(sessionId, record.events.length, request.rawRequest.ip ?? "unknown");
    const acceptedEventIds: string[] = [];
    const duplicateEventIds: string[] = [];
    const rejectedEventIds: string[] = [];
    const now = new Date();

    for (const rawEvent of record.events) {
      let eventId = "";
      try {
        const rawRecord = asRecord(rawEvent);
        eventId = typeof rawRecord.eventId === "string" && uuidPattern.test(rawRecord.eventId) ? rawRecord.eventId : randomUUID();
        const event = parseBrowserEvent(rawEvent, now);
        const duplicate = await processEvent(sessionId, event);
        (duplicate ? duplicateEventIds : acceptedEventIds).push(event.eventId);
      } catch (error) {
        rejectedEventIds.push(eventId || randomUUID());
        logger.warn("Analytics event rejected", { reason: error instanceof Error ? error.message : "invalid" });
      }
    }

    try {
      await batchRef.create({
        schemaVersion: 2,
        sessionId,
        batchId: record.batchId,
        acceptedEvents: acceptedEventIds.length,
        rejectedEvents: rejectedEventIds.length,
        duplicateEvents: duplicateEventIds.length,
        receivedAt: Timestamp.now(),
        expiresAt: retentionTimestamp(),
      });
    } catch (error) {
      const code = asRecord(error).code;
      if (code === 6 || code === "already-exists") {
        await recordIngestionAttempt({
          acceptedEvents: 0,
          rejectedEvents: 0,
          duplicateBatch: true,
          duplicateEvents: 0,
          acceptedBatch: false,
        });
        return {
          accepted: 0,
          rejected: 0,
          duplicateBatch: true,
          acceptedEventIds: [],
          duplicateEventIds: [],
          rejectedEventIds: [],
        };
      }
      throw error;
    }
    await recordIngestionAttempt({
      acceptedEvents: acceptedEventIds.length,
      rejectedEvents: rejectedEventIds.length,
      duplicateBatch: false,
      duplicateEvents: duplicateEventIds.length,
      acceptedBatch: acceptedEventIds.length > 0,
    });
    if (acceptedEventIds.length > 0) {
      await db().runTransaction(async (transaction) => {
        const statusRef = db().collection("analyticsSystem").doc("status");
        const status = await transaction.get(statusRef);
        transaction.set(statusRef, {
          ...(status.exists && status.get("firstAcceptedEventAt") ? {} : { firstAcceptedEventAt: Timestamp.now() }),
          lastIngestionSuccessAt: Timestamp.now(),
          lastRollupSuccessAt: Timestamp.now(),
          lastRealEventAt: Timestamp.now(),
          dataThrough: Timestamp.now(),
          ingestionEnabled: true,
          reportingEnabled: analyticsReportingEnabled.value(),
        }, { merge: true });
      });
    }

    return {
      accepted: acceptedEventIds.length,
      rejected: rejectedEventIds.length,
      duplicateBatch: false,
      acceptedEventIds,
      duplicateEventIds,
      rejectedEventIds,
    };
  },
);

function applyOperationalEvent(rollup: OperationalRollup, event: OperationalEventInput) {
  if (event.eventType === "request_created") rollup.totalRequests += 1;
  if (event.eventType === "online_payment_started") rollup.totalOnlinePaymentStarts += 1;
  if (event.eventType === "pay_to_driver_selected") rollup.totalPayToDriverSelections += 1;
  if (event.eventType === "cabcharge_selected") rollup.totalCabchargeSelections += 1;
  if (event.eventType === "online_payment_captured") rollup.totalCompletedOnlinePayments += 1;
  if (event.eventType === "online_payment_failed") rollup.totalOnlinePaymentFailures += 1;
  if (event.eventType === "online_payment_refunded") {
    rollup.totalRefundEvents += 1;
    rollup.totalRefundAmountCents += Math.max(0, event.amountCents ?? 0);
    rollup.refundedBookingIds ??= [];
    if (!rollup.refundedBookingIds.includes(event.bookingId)) rollup.refundedBookingIds.push(event.bookingId);
  }
  rollup.updatedAt = Timestamp.now();
}

export function addInitialOperationalEventsToBatch(
  batch: {
    create: (ref: DocumentReference, data: DocumentData) => unknown;
    set(ref: DocumentReference, data: DocumentData): unknown;
    set(ref: DocumentReference, data: DocumentData, options: SetOptions): unknown;
  },
  input: {
    bookingId: string;
    paymentMethod: "online" | "pay_to_driver" | "pay_card_to_driver" | "cabcharge";
    eventAt: Date;
    paymentEventAt?: Date;
    analyticsSessionId?: string;
    amountCents: number;
    rideFareCents?: number;
    surchargeCents?: number;
    paymentTotalCents?: number;
    currency: string;
  },
) {
  const requestId = operationalEventDocumentId(`taxi:${input.bookingId}:request_created`);
  const base = {
    bookingId: input.bookingId,
    amountCents: input.amountCents,
    ...(input.rideFareCents !== undefined ? { rideFareCents: input.rideFareCents } : {}),
    ...(input.surchargeCents !== undefined ? { surchargeCents: input.surchargeCents } : {}),
    ...(input.paymentTotalCents !== undefined
      ? { paymentTotalCents: input.paymentTotalCents }
      : {}),
    currency: input.currency,
    ...(input.analyticsSessionId ? { analyticsSessionId: input.analyticsSessionId } : {}),
  };
  const paymentEventAt = input.paymentEventAt ?? input.eventAt;
  const events: OperationalEventInput[] = [
    {
      ...base,
      id: `taxi:${input.bookingId}:request_created`,
      eventType: "request_created",
      eventAt: input.eventAt,
    },
    ...(input.paymentMethod === "online"
      ? [{ ...base, id: `taxi:${input.bookingId}:online_payment_started`, eventType: "online_payment_started" as const, eventAt: paymentEventAt }]
      : input.paymentMethod === "pay_to_driver" || input.paymentMethod === "pay_card_to_driver"
        ? [{ ...base, id: `taxi:${input.bookingId}:pay_to_driver_selected`, eventType: "pay_to_driver_selected" as const, eventAt: paymentEventAt }]
        : [{ ...base, id: `taxi:${input.bookingId}:cabcharge_selected`, eventType: "cabcharge_selected" as const, eventAt: paymentEventAt }]),
  ];
  const incrementsByDate = new Map<
    string,
    {
      totalRequests: number;
      totalOnlinePaymentStarts: number;
      totalPayToDriverSelections: number;
      totalCabchargeSelections: number;
    }
  >();
  for (const event of events) {
    const date = toSydneyDate(event.eventAt);
    batch.create(db().collection("analyticsOperationalEvents").doc(operationalEventDocumentId(event.id)), {
      schemaVersion: 2,
      ...event,
      eventAt: Timestamp.fromDate(event.eventAt),
      eventDate: date,
      attributionStatus: event.eventType === "request_created" && event.analyticsSessionId ? "pending" : "not_applicable",
      createdAt: Timestamp.now(),
    });
    const increments = incrementsByDate.get(date) ?? {
      totalRequests: 0,
      totalOnlinePaymentStarts: 0,
      totalPayToDriverSelections: 0,
      totalCabchargeSelections: 0,
    };
    if (event.eventType === "request_created") increments.totalRequests += 1;
    if (event.eventType === "online_payment_started") increments.totalOnlinePaymentStarts += 1;
    if (event.eventType === "pay_to_driver_selected") increments.totalPayToDriverSelections += 1;
    if (event.eventType === "cabcharge_selected") increments.totalCabchargeSelections += 1;
    incrementsByDate.set(date, increments);
  }
  for (const [date, increments] of incrementsByDate) {
    batch.set(
      db().collection("analyticsOperationalRollups").doc(date),
      {
        schemaVersion: 2,
        eventDate: date,
        totalRequests: FieldValue.increment(increments.totalRequests),
        totalOnlinePaymentStarts: FieldValue.increment(increments.totalOnlinePaymentStarts),
        totalPayToDriverSelections: FieldValue.increment(increments.totalPayToDriverSelections),
        totalCabchargeSelections: FieldValue.increment(increments.totalCabchargeSelections),
        totalCompletedOnlinePayments: FieldValue.increment(0),
        totalOnlinePaymentFailures: FieldValue.increment(0),
        totalRefundEvents: FieldValue.increment(0),
        totalRefundAmountCents: FieldValue.increment(0),
        updatedAt: Timestamp.now(),
      },
      { merge: true },
    );
  }
  batch.set(
    db().collection("analyticsSystem").doc("status"),
    {
      lastRollupSuccessAt: Timestamp.now(),
      lastRealEventAt: Timestamp.fromDate(input.eventAt),
      dataThrough: Timestamp.fromDate(input.eventAt),
    },
    { merge: true },
  );
  if (input.analyticsSessionId) {
    batch.set(db().collection("analyticsPendingAttribution").doc(requestId), {
      operationalEventId: requestId,
      bookingId: input.bookingId,
      sessionId: input.analyticsSessionId,
      remainingScopes: ["allWebsite", "taxiBookings"],
      status: "pending",
      attempts: 0,
      createdAt: Timestamp.fromDate(input.eventAt),
      nextAttemptAt: Timestamp.now(),
      expiresAt: Timestamp.fromMillis(input.eventAt.getTime() + PENDING_ATTRIBUTION_MS),
    });
  }

  return requestId;
}

export async function recordOperationalEvent(input: OperationalEventInput) {
  const documentId = operationalEventDocumentId(input.id);
  const eventRef = db().collection("analyticsOperationalEvents").doc(documentId);
  let created = false;
  await db().runTransaction(async (transaction) => {
    const existing = await transaction.get(eventRef);
    if (existing.exists) return;
    const date = toSydneyDate(input.eventAt);
    const rollupDocument = db().collection("analyticsOperationalRollups").doc(date);
    const rollupSnapshot = await transaction.get(rollupDocument);
    const rollup = rollupSnapshot.exists ? (rollupSnapshot.data() as OperationalRollup) : emptyOperationalRollup(date);
    applyOperationalEvent(rollup, input);
    transaction.create(eventRef, {
      schemaVersion: 2,
      id: input.id,
      bookingId: input.bookingId,
      eventType: input.eventType,
      ...(input.analyticsSessionId ? { analyticsSessionId: input.analyticsSessionId } : {}),
      ...(input.amountCents !== undefined ? { amountCents: input.amountCents } : {}),
      ...(input.rideFareCents !== undefined ? { rideFareCents: input.rideFareCents } : {}),
      ...(input.surchargeCents !== undefined ? { surchargeCents: input.surchargeCents } : {}),
      ...(input.paymentTotalCents !== undefined
        ? { paymentTotalCents: input.paymentTotalCents }
        : {}),
      ...(input.currency ? { currency: input.currency } : {}),
      ...(input.providerEventId ? { providerEventId: input.providerEventId } : {}),
      eventAt: Timestamp.fromDate(input.eventAt),
      eventDate: date,
      attributionStatus: input.analyticsSessionId && ["request_created", "online_payment_captured"].includes(input.eventType) ? "pending" : "not_applicable",
      createdAt: Timestamp.now(),
    });
    transaction.set(rollupDocument, rollup);
    if (input.analyticsSessionId && ["request_created", "online_payment_captured"].includes(input.eventType)) {
      transaction.set(db().collection("analyticsPendingAttribution").doc(documentId), {
        operationalEventId: documentId,
        bookingId: input.bookingId,
        sessionId: input.analyticsSessionId,
        remainingScopes: ["allWebsite", "taxiBookings"],
        status: "pending",
        attempts: 0,
        createdAt: Timestamp.now(),
        nextAttemptAt: Timestamp.now(),
        expiresAt: Timestamp.fromMillis(Date.now() + PENDING_ATTRIBUTION_MS),
      });
    }
    created = true;
  });
  if (created) {
    await db().collection("analyticsSystem").doc("status").set({
      lastRollupSuccessAt: Timestamp.now(),
      lastRealEventAt: Timestamp.now(),
      dataThrough: Timestamp.now(),
    }, { merge: true });
    if (input.analyticsSessionId) await reconcileAttribution(documentId);
  }
  return { id: documentId, created };
}

export async function getBookingAnalyticsSessionId(bookingId: string) {
  const requestId = operationalEventDocumentId(`taxi:${bookingId}:request_created`);
  const snapshot = await db().collection("analyticsOperationalEvents").doc(requestId).get();
  const value = snapshot.get("analyticsSessionId");
  return typeof value === "string" && uuidPattern.test(value) ? value : undefined;
}

async function updateAttributedContribution(
  operationalEventId: string,
  scope: AnalyticsScope,
  sessionId: string,
  eventType: OperationalEventType,
) {
  const opRef = db().collection("analyticsOperationalEvents").doc(operationalEventId);
  const contributionDocument = contributionRef(scope, sessionId);
  let updated = false;
  await db().runTransaction(async (transaction) => {
    const [opSnapshot, contributionSnapshot] = await Promise.all([
      transaction.get(opRef),
      transaction.get(contributionDocument),
    ]);
    if (!opSnapshot.exists || !contributionSnapshot.exists) return;
    const attributedScopes = Array.isArray(opSnapshot.get("attributedScopes"))
      ? (opSnapshot.get("attributedScopes") as string[])
      : [];
    if (attributedScopes.includes(scope)) return;
    const previous = contributionSnapshot.data() as Contribution;
    const next: Contribution = { ...previous, funnelStages: { ...previous.funnelStages } };
    if (eventType === "request_created") {
      next.attributedRequests += 1;
      next.converted = true;
    }
    if (eventType === "online_payment_captured") next.attributedCompletedPayments += 1;
    next.updatedAt = Timestamp.now();
    await replaceContributionInRollups(transaction, previous, next);
    transaction.set(contributionDocument, next);
    transaction.update(opRef, { attributedScopes: [...attributedScopes, scope], updatedAt: Timestamp.now() });
    updated = true;
  });
  return updated;
}

export async function reconcileAttribution(operationalEventId: string) {
  const eventRef = db().collection("analyticsOperationalEvents").doc(operationalEventId);
  const eventSnapshot = await eventRef.get();
  if (!eventSnapshot.exists) return;
  const eventType = eventSnapshot.get("eventType") as OperationalEventType;
  const sessionId = eventSnapshot.get("analyticsSessionId");
  if (typeof sessionId !== "string" || !uuidPattern.test(sessionId)) {
    await eventRef.set({ attributionStatus: "unlinked", updatedAt: Timestamp.now() }, { merge: true });
    return;
  }
  const consentedSession = await sessionRef(sessionId).get();
  if (!consentedSession.exists || consentedSession.get("consentVersion") !== 2) {
    const pendingRef = db().collection("analyticsPendingAttribution").doc(operationalEventId);
    const pendingSnapshot = await pendingRef.get();
    const expired =
      pendingSnapshot.exists && pendingSnapshot.get("expiresAt") instanceof Timestamp
        ? (pendingSnapshot.get("expiresAt") as Timestamp).toMillis() <= Date.now()
        : false;
    await eventRef.set(
      { attributionStatus: expired ? "unlinked" : "pending", updatedAt: Timestamp.now() },
      { merge: true },
    );
    if (expired) await pendingRef.delete().catch(() => undefined);
    else if (pendingSnapshot.exists) {
      await pendingRef.set(
        {
          status: "pending",
          attempts: FieldValue.increment(1),
          nextAttemptAt: Timestamp.fromMillis(Date.now() + 15 * 60 * 1000),
        },
        { merge: true },
      );
    }
    return;
  }
  const attributedScopes: AnalyticsScope[] = [];
  for (const scope of ["allWebsite", "taxiBookings"] as const) {
    if (await updateAttributedContribution(operationalEventId, scope, sessionId, eventType)) attributedScopes.push(scope);
    else if ((await contributionRef(scope, sessionId).get()).exists) attributedScopes.push(scope);
  }
  const allWebsiteLinked = attributedScopes.includes("allWebsite");
  const taxiLinked = attributedScopes.includes("taxiBookings");
  const pendingRef = db().collection("analyticsPendingAttribution").doc(operationalEventId);
  const pendingSnapshot = await pendingRef.get();
  const expired = pendingSnapshot.exists && pendingSnapshot.get("expiresAt") instanceof Timestamp
    ? (pendingSnapshot.get("expiresAt") as Timestamp).toMillis() <= Date.now()
    : false;
  const complete = allWebsiteLinked && taxiLinked;
  await eventRef.set({
    attributionStatus: complete ? "attributed" : allWebsiteLinked ? "partially_attributed" : expired ? "unlinked" : "pending",
    updatedAt: Timestamp.now(),
  }, { merge: true });
  if (complete || expired) await pendingRef.delete().catch(() => undefined);
  else await pendingRef.set({
    status: "pending",
    remainingScopes: [
      ...(!allWebsiteLinked ? ["allWebsite"] : []),
      ...(!taxiLinked ? ["taxiBookings"] : []),
    ],
    attempts: FieldValue.increment(1),
    nextAttemptAt: Timestamp.fromMillis(Date.now() + 15 * 60 * 1000),
  }, { merge: true });

  if (attributedScopes.length > 0) {
    await db().collection("analyticsEvents").doc(`outcome_${operationalEventId}`).set({
      schemaVersion: 2,
      sessionId,
      type: eventType,
      scopes: attributedScopes,
      occurredAt: eventSnapshot.get("eventAt"),
      receivedAt: Timestamp.now(),
      expiresAt: retentionTimestamp(),
    }, { merge: true });
  }
}

export function hasAnalyticsPermission(
  role: unknown,
  permissions: unknown,
  permission: "analytics.view" | "analytics.technical",
) {
  const explicit = Array.isArray(permissions)
    ? permissions.filter((value): value is string => typeof value === "string")
    : null;
  return (
    role === "super_admin" ||
    (permission === "analytics.view" && explicit === null) ||
    Boolean(explicit?.includes(permission))
  );
}

async function assertAnalyticsPermission(uid: string | undefined, permission: "analytics.view" | "analytics.technical") {
  if (!uid) throw new HttpsError("unauthenticated", "Sign in to view analytics.");
  const snapshot = await db().collection("admins").doc(uid).get();
  if (!snapshot.exists) throw new HttpsError("permission-denied", "Analytics access is required.");
  const role = snapshot.get("role");
  const permissions = snapshot.get("permissions");
  const explicit = Array.isArray(permissions) ? permissions.filter((value): value is string => typeof value === "string") : null;
  const allowed = hasAnalyticsPermission(role, permissions, permission);
  if (!allowed) throw new HttpsError("permission-denied", "Analytics access is required.");
  return { technical: role === "super_admin" || Boolean(explicit?.includes("analytics.technical")) };
}

function sumRollups(snapshots: FirebaseFirestore.QuerySnapshot) {
  const total = emptyRollup("allWebsite", "");
  total.traffic = { sources: {}, campaigns: {}, landingPages: {} };
  for (const document of snapshots.docs) {
    const value = document.data() as Rollup;
    addCounters(total, value);
    for (const [key, count] of Object.entries(value.funnel ?? {})) total.funnel[key] = (total.funnel[key] ?? 0) + count;
    for (const groupName of ["sources", "campaigns", "landingPages"] as const) {
      for (const [key, counters] of Object.entries(value.traffic?.[groupName] ?? {})) {
        total.traffic[groupName][key] ??= emptyCounters();
        addCounters(total.traffic[groupName][key], counters);
      }
    }
  }
  return total;
}

async function readScopeRollups(scope: AnalyticsScope, startDate: string, endDate: string) {
  const snapshot = await db().collection("analyticsRollups")
    .where("scope", "==", scope)
    .where("cohortDate", ">=", startDate)
    .where("cohortDate", "<=", endDate)
    .get();
  return sumRollups(snapshot);
}

async function readOperationalRollups(startDate: string, endDate: string) {
  const snapshot = await db().collection("analyticsOperationalRollups")
    .where("eventDate", ">=", startDate)
    .where("eventDate", "<=", endDate)
    .get();
  const total = emptyOperationalRollup("");
  const refunded = new Set<string>();
  for (const document of snapshot.docs) {
    const value = document.data() as OperationalRollup;
    total.totalRequests += value.totalRequests ?? 0;
    total.totalOnlinePaymentStarts += value.totalOnlinePaymentStarts ?? 0;
    total.totalPayToDriverSelections += value.totalPayToDriverSelections ?? 0;
    total.totalCabchargeSelections += value.totalCabchargeSelections ?? 0;
    total.totalCompletedOnlinePayments += value.totalCompletedOnlinePayments ?? 0;
    total.totalOnlinePaymentFailures += value.totalOnlinePaymentFailures ?? 0;
    total.totalRefundEvents += value.totalRefundEvents ?? 0;
    total.totalRefundAmountCents += value.totalRefundAmountCents ?? 0;
    for (const id of value.refundedBookingIds ?? []) refunded.add(id);
  }
  return { ...total, totalRefundedOnlinePayments: refunded.size };
}

export function percent(numerator: number, denominator: number) {
  return denominator === 0 ? 0 : Math.round((numerator / denominator) * 10_000) / 100;
}

export function changePercent(current: number, previous: number) {
  return previous === 0 ? null : Math.round(((current - previous) / previous) * 10_000) / 100;
}

const sourceLabels: Record<string, string> = {
  google_ads: "Google Ads",
  google_organic: "Google Organic",
  direct: "Direct",
  referral: "Referral",
  other: "Other",
};
const landingLabels: Record<string, string> = {
  homepage: "Homepage",
  contact: "Contact",
  about: "About",
  legal: "Legal",
  other: "Other",
};

function trafficRows(group: Record<string, Counters>, mode: "sources" | "campaigns" | "landingPages") {
  const rows = Object.entries(group).map(([key, counters]) => {
    const [source, campaign] = mode === "campaigns" ? key.split("__") : ["", ""];
    return {
      key,
      name: mode === "sources" ? sourceLabels[key] ?? "Other" : mode === "landingPages" ? landingLabels[key] ?? "Other" : undefined,
      source: mode === "campaigns" ? sourceLabels[source] ?? "Other" : undefined,
      campaign: mode === "campaigns" ? (campaign === "campaign_not_provided" ? "Campaign not provided" : "Not applicable") : undefined,
      ...counters,
      conversion: percent(counters.convertedSessions, counters.visits),
    };
  });
  const visible = rows.filter((row) => row.visits >= SMALL_TRAFFIC_THRESHOLD);
  const small = rows.filter((row) => row.visits < SMALL_TRAFFIC_THRESHOLD);
  if (small.length > 0) {
    if (mode === "campaigns") {
      const bySource = new Map<string, Counters>();
      for (const row of small) {
        const source = row.source ?? "Other";
        bySource.set(source, bySource.get(source) ?? emptyCounters());
        addCounters(bySource.get(source)!, row);
      }
      for (const [source, counters] of bySource) visible.push({
        key: `${source}__other`, source, campaign: "Other campaigns", name: undefined,
        ...counters, conversion: percent(counters.convertedSessions, counters.visits),
      });
    } else {
      const counters = emptyCounters();
      small.forEach((row) => addCounters(counters, row));
      visible.push({
        key: "other", name: "Other", source: undefined, campaign: undefined,
        ...counters, conversion: percent(counters.convertedSessions, counters.visits),
      });
    }
  }
  return visible.sort((a, b) => b.requests - a.requests || b.visits - a.visits).slice(0, 10);
}

function scopeReport(current: Rollup, previous: Rollup, operational: Awaited<ReturnType<typeof readOperationalRollups>>, previousOperational: Awaited<ReturnType<typeof readOperationalRollups>>, scope: AnalyticsScope, comparisonsAvailable: boolean) {
  const rates = scope === "allWebsite"
    ? { visitToOnlineBookingRequest: percent(current.convertedSessions, current.visits) }
    : {
        interestToStart: percent(current.starts, current.visits),
        startToOnlineBookingRequest: percent(current.convertedSessions, current.starts),
      };
  const previousPrimaryRate = scope === "allWebsite"
    ? percent(previous.convertedSessions, previous.visits)
    : percent(previous.starts, previous.visits);
  const currentPrimaryRate = scope === "allWebsite"
    ? rates.visitToOnlineBookingRequest ?? 0
    : rates.interestToStart ?? 0;
  return {
    unique: {
      ...(scope === "allWebsite" ? { visits: current.visits } : { engagedSessions: current.visits }),
      starts: current.starts,
      callClickSessions: current.callClicks,
      uniqueConvertedSessions: current.convertedSessions,
    },
    operational: {
      totalRequests: operational.totalRequests,
      totalOnlinePaymentStarts: operational.totalOnlinePaymentStarts,
      totalPayToDriverSelections: operational.totalPayToDriverSelections,
      totalCabchargeSelections: operational.totalCabchargeSelections,
      totalCompletedOnlinePayments: operational.totalCompletedOnlinePayments,
      totalOnlinePaymentFailures: operational.totalOnlinePaymentFailures,
      totalRefundedOnlinePayments: operational.totalRefundedOnlinePayments,
      totalRefundEvents: operational.totalRefundEvents,
      totalRefundAmountCents: operational.totalRefundAmountCents,
    },
    attributed: {
      requests: current.requests,
      completedPayments: current.completedPayments,
      requestCoverage: percent(current.requests, operational.totalRequests),
    },
    rates,
    funnel: buildFunnel(current.funnel),
    traffic: {
      sources: trafficRows(current.traffic.sources, "sources"),
      campaigns: trafficRows(current.traffic.campaigns, "campaigns"),
      landingPages: trafficRows(current.traffic.landingPages, "landingPages"),
    },
    comparisons: {
      available: comparisonsAvailable,
      visits: comparisonsAvailable ? changePercent(current.visits, previous.visits) : null,
      starts: comparisonsAvailable ? changePercent(current.starts, previous.starts) : null,
      callClicks: comparisonsAvailable ? changePercent(current.callClicks, previous.callClicks) : null,
      conversion: comparisonsAvailable ? changePercent(currentPrimaryRate, previousPrimaryRate) : null,
      totalRequests: changePercent(operational.totalRequests, previousOperational.totalRequests),
      completedPayments: changePercent(operational.totalCompletedOnlinePayments, previousOperational.totalCompletedOnlinePayments),
    },
  };
}

export function buildFunnel(counts: Record<string, number>) {
  const stages = [
    ["service_activated", "Showed booking interest"],
    ["form_started", "Started booking form"],
    ["contact_details", "Reached contact details"],
    ["driver_instructions", "Reached driver instructions"],
    ["review_payment", "Reached review and payment"],
    ["request_created", "Online booking request created"],
  ] as const;

  return stages.map(([key, label], index) => {
    const count = counts[key] ?? 0;
    const previousCount = index === 0 ? count : counts[stages[index - 1][0]] ?? 0;
    return {
      key,
      label,
      count,
      dropOff: Math.max(previousCount - count, 0),
      incompleteTracking: index > 0 && count > previousCount,
    };
  });
}

export function calculateDataQualityStatus(input: {
  ingestionEnabled: boolean;
  reportingEnabled: boolean;
  heartbeatAgeMinutes: number | null;
  acceptedEvents: number;
  rejectedEvents: number;
  reconciliationDriftRuns: number;
}) {
  const eligible = input.acceptedEvents + input.rejectedEvents;
  const limitedTraffic = eligible < 20;
  const rejectionRate = eligible === 0 ? 0 : input.rejectedEvents / eligible;
  let status: "Healthy" | "Warning" | "Problem" = "Healthy";
  if (!input.ingestionEnabled || !input.reportingEnabled || input.heartbeatAgeMinutes === null || input.heartbeatAgeMinutes > 60) status = "Problem";
  else if (input.heartbeatAgeMinutes > 30) status = "Warning";
  if (!limitedTraffic) {
    if (rejectionRate >= 0.1) status = "Problem";
    else if (rejectionRate >= 0.02 && status === "Healthy") status = "Warning";
  }
  if (input.reconciliationDriftRuns >= 2) status = "Problem";
  else if (input.reconciliationDriftRuns === 1 && status === "Healthy") status = "Warning";
  return { status, limitedTraffic, rejectionRate: Math.round(rejectionRate * 10_000) / 100 };
}

async function buildDataQuality(technical: boolean) {
  const since = Timestamp.fromMillis(Date.now() - 24 * 60 * 60 * 1000);
  const [attempts, statusSnapshot, pending, drift] = await Promise.all([
    db().collection("analyticsIngestionAttempts").where("receivedAt", ">=", since).get(),
    db().collection("analyticsSystem").doc("status").get(),
    db().collection("analyticsPendingAttribution").get(),
    db().collection("analyticsReconciliationRuns").orderBy("runAt", "desc").limit(2).get(),
  ]);
  let acceptedEvents = 0;
  let rejectedEvents = 0;
  let duplicateBatches = 0;
  let duplicateEvents = 0;
  let acceptedBatches = 0;
  let rejectedBatches = 0;
  attempts.forEach((document) => {
    acceptedEvents += Number(document.get("acceptedEvents") ?? 0);
    rejectedEvents += Number(document.get("rejectedEvents") ?? 0);
    duplicateEvents += Number(document.get("duplicateEvents") ?? 0);
    if (document.get("duplicateBatch")) duplicateBatches += 1;
    else if (document.get("acceptedBatch")) acceptedBatches += 1;
    else rejectedBatches += 1;
  });
  const heartbeat = statusSnapshot.get("lastHeartbeatAt");
  const heartbeatAgeMinutes = heartbeat instanceof Timestamp ? (Date.now() - heartbeat.toMillis()) / 60_000 : null;
  const latestHasDrift = Boolean(drift.docs[0]?.get("hasDrift"));
  const driftRuns = latestHasDrift
    ? Boolean(drift.docs[1]?.get("hasDrift"))
      ? 2
      : 1
    : 0;
  const health = calculateDataQualityStatus({
    ingestionEnabled: analyticsIngestionEnabled.value(),
    reportingEnabled: analyticsReportingEnabled.value(),
    heartbeatAgeMinutes,
    acceptedEvents,
    rejectedEvents,
    reconciliationDriftRuns: driftRuns,
  });
  const pendingDates = pending.docs.map((document) => document.get("createdAt")).filter((value): value is Timestamp => value instanceof Timestamp);
  const oldestPending = pendingDates.sort((a, b) => a.toMillis() - b.toMillis())[0];
  if (health.status === "Problem") {
    logger.error("Analytics health requires attention", {
      alertCode: "ANALYTICS_HEALTH_PROBLEM",
      limitedTraffic: health.limitedTraffic,
      rejectionRate: health.rejectionRate,
      heartbeatAgeMinutes,
    });
  }
  if (oldestPending && Date.now() - oldestPending.toMillis() > PENDING_ATTRIBUTION_MS) {
    logger.error("Analytics attribution exceeded its retry window", {
      alertCode: "ANALYTICS_ATTRIBUTION_STALE",
      pendingCount: pending.size,
    });
  }
  const publicData = {
    ...health,
    latestHeartbeat: heartbeat instanceof Timestamp ? heartbeat.toDate().toISOString() : null,
    lastIngestionSuccessAt: timestampIso(statusSnapshot.get("lastIngestionSuccessAt")),
    lastRollupSuccessAt: timestampIso(statusSnapshot.get("lastRollupSuccessAt")),
    lastReportSuccessAt: timestampIso(statusSnapshot.get("lastReportSuccessAt")),
    lastRealEventAt: timestampIso(statusSnapshot.get("lastRealEventAt")),
    pendingAttributionCount: pending.size,
    oldestPendingAttributionMinutes: oldestPending ? Math.round((Date.now() - oldestPending.toMillis()) / 60_000) : null,
  };
  return technical ? {
    ...publicData,
    advanced: {
      ingestionEnabled: analyticsIngestionEnabled.value(),
      reportingEnabled: analyticsReportingEnabled.value(),
      acceptedEvents,
      rejectedEvents,
      duplicateBatches,
      duplicateEvents,
      acceptedBatches,
      rejectedBatches,
      totalAllWebsiteCallClicks: 0,
      totalTaxiCallClicks: 0,
      firstAcceptedEventAt: timestampIso(statusSnapshot.get("firstAcceptedEventAt")),
      trackingDeployedAt: validTrackingDeployment()?.toISOString() ?? null,
    },
  } : publicData;
}

function timestampIso(value: unknown) {
  return value instanceof Timestamp ? value.toDate().toISOString() : null;
}

function validTrackingDeployment() {
  const value = analyticsTrackingDeployedAt.value();
  if (!value || !/(Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export const getAnalyticsReport = onCall({ region: REGION }, async (request) => {
  const permission = await assertAnalyticsPermission(request.auth?.uid, "analytics.view");
  if (!analyticsReportingEnabled.value()) throw new HttpsError("unavailable", "Analytics reporting is temporarily unavailable.");
  const record = asRecord(request.data);
  try {
    assertExactKeys(record, ["days"]);
  } catch {
    throw new HttpsError("invalid-argument", "The analytics report request was invalid.");
  }
  if (record.days !== 7 && record.days !== 30 && record.days !== 90) throw new HttpsError("invalid-argument", "Choose a 7, 30, or 90 day range.");
  const deployment = validTrackingDeployment();
  if (!deployment) throw new HttpsError("failed-precondition", "Analytics deployment time is not configured.");
  const ranges = getSydneyDateRanges(record.days);
  try {
    const [all, taxi, previousAll, previousTaxi, operational, previousOperational, dataQuality, status] = await Promise.all([
      readScopeRollups("allWebsite", ranges.startDate, ranges.endDate),
      readScopeRollups("taxiBookings", ranges.startDate, ranges.endDate),
      readScopeRollups("allWebsite", ranges.previousStartDate, ranges.previousEndDate),
      readScopeRollups("taxiBookings", ranges.previousStartDate, ranges.previousEndDate),
      readOperationalRollups(ranges.startDate, ranges.endDate),
      readOperationalRollups(ranges.previousStartDate, ranges.previousEndDate),
      buildDataQuality(permission.technical),
      db().collection("analyticsSystem").doc("status").get(),
    ]);
    const deploymentDate = toSydneyDate(deployment);
    const retentionStartDate = addCalendarDays(toSydneyDate(new Date()), -(RETENTION_DAYS - 1));
    const comparisonsAvailable =
      ranges.previousStartDate >= deploymentDate && ranges.previousStartDate >= retentionStartDate;
    const coverageWarnings = ranges.startDate < deploymentDate
      ? [{
          code: "PRE_DEPLOYMENT_RANGE",
          message: "This range includes dates before the current analytics tracking was deployed. Older website sessions, booking engagement, meaningful form starts, funnel stages, traffic attribution, and linked outcomes may be incomplete. Operational booking and payment totals remain authoritative.",
        }]
      : [];
    const generatedAt = new Date().toISOString();
    await db().collection("analyticsSystem").doc("status").set(
      { lastReportSuccessAt: Timestamp.now(), reportFailureCount: 0 },
      { merge: true },
    );
    if (permission.technical && "advanced" in dataQuality && dataQuality.advanced) {
      dataQuality.advanced.totalAllWebsiteCallClicks = all.totalCallClicks;
      dataQuality.advanced.totalTaxiCallClicks = taxi.totalCallClicks;
    }
    return {
      version: 2,
      timezone: ANALYTICS_TIMEZONE,
      range: { startDate: ranges.startDate, endDate: ranges.endDate, days: record.days },
      previousRange: { startDate: ranges.previousStartDate, endDate: ranges.previousEndDate },
      trackingDeployedAt: deployment.toISOString(),
      firstAcceptedEventAt: timestampIso(status.get("firstAcceptedEventAt")),
      generatedAt,
      dataThrough: timestampIso(status.get("dataThrough")),
      coverageWarnings,
      allWebsite: scopeReport(all, previousAll, operational, previousOperational, "allWebsite", comparisonsAvailable),
      taxiBookings: scopeReport(taxi, previousTaxi, operational, previousOperational, "taxiBookings", comparisonsAvailable),
      dataQuality,
      permissions: { technical: permission.technical },
    };
  } catch (error) {
    logger.error("Analytics report failed", { error: error instanceof Error ? error.message : "unknown" });
    await db().collection("analyticsSystem").doc("status").set({
      reportFailureCount: FieldValue.increment(1),
      lastReportFailureAt: Timestamp.now(),
    }, { merge: true });
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "The analytics report could not be prepared.");
  }
});

const activityDescriptions: Record<string, string> = {
  service_activated: "Showed interest in taxi booking",
  form_started: "Started the taxi booking form",
  call_clicked: "Clicked a website or taxi call button",
  request_created: "Online booking request created",
  online_payment_started: "Online payment started",
  pay_to_driver_selected: "Selected payment to driver",
  cabcharge_selected: "Selected Cabcharge",
  online_payment_captured: "Online payment completed",
  online_payment_refunded: "Online payment refunded",
};
const stepDescriptions: Record<string, string> = {
  contact_details: "Reached contact details",
  driver_instructions: "Reached driver instructions",
  review_payment: "Reached review and payment",
};

export const getRecentAnalyticsActivity = onCall({ region: REGION }, async (request) => {
  await assertAnalyticsPermission(request.auth?.uid, "analytics.view");
  const record = asRecord(request.data);
  try {
    assertExactKeys(record, ["scope", "limit"]);
  } catch {
    throw new HttpsError("invalid-argument", "The recent activity request was invalid.");
  }
  if (record.scope !== "allWebsite" && record.scope !== "taxiBookings") throw new HttpsError("invalid-argument", "Choose a valid activity scope.");
  const requestedLimit = typeof record.limit === "number" ? Math.floor(record.limit) : 25;
  const limit = Math.max(1, Math.min(requestedLimit, 25));
  try {
    const snapshot = await db().collection("analyticsEvents")
      .where("scopes", "array-contains", record.scope)
      .orderBy("occurredAt", "desc")
      .limit(limit)
      .get();
    const sessionIds = [...new Set(snapshot.docs.map((document) => String(document.get("sessionId"))))];
    for (let index = sessionIds.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(Math.random() * (index + 1));
      [sessionIds[index], sessionIds[swap]] = [sessionIds[swap], sessionIds[index]];
    }
    const labelOffset = 1 + Math.floor(Math.random() * 9000);
    const labels = new Map(
      sessionIds.map((id, index) => [id, `Anonymous session ${labelOffset + index}`]),
    );
    const events = snapshot.docs.flatMap((document) => {
      const type = String(document.get("type"));
      const description = type === "funnel_step_viewed"
        ? stepDescriptions[String(document.get("stepKey"))]
        : activityDescriptions[type];
      const occurredAt = document.get("occurredAt");
      if (!description || !(occurredAt instanceof Timestamp)) return [];
      const rounded = new Date(Math.floor(occurredAt.toMillis() / 60_000) * 60_000);
      return [{ label: labels.get(String(document.get("sessionId"))) ?? "Anonymous session", description, occurredAt: rounded.toISOString() }];
    });
    return { events, refreshedAt: new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString() };
  } catch (error) {
    logger.error("Recent analytics activity failed", { error: error instanceof Error ? error.message : "unknown", scope: record.scope });
    throw new HttpsError("internal", "Recent activity could not be loaded.");
  }
});

async function analyticsHeartbeat() {
  await db().collection("analyticsSystem").doc("status").set({
    lastHeartbeatAt: Timestamp.now(),
    ingestionEnabled: analyticsIngestionEnabled.value(),
    reportingEnabled: analyticsReportingEnabled.value(),
  }, { merge: true });
}

async function retryPendingAnalyticsAttribution() {
  const snapshot = await db().collection("analyticsPendingAttribution")
    .where("status", "==", "pending")
    .where("nextAttemptAt", "<=", Timestamp.now())
    .orderBy("nextAttemptAt", "asc")
    .limit(100)
    .get();
  let failed = false;
  for (const document of snapshot.docs) {
    try { await reconcileAttribution(document.id); }
    catch { failed = true; logger.error("Pending analytics attribution attempt failed"); }
  }
  if (failed) throw new Error("Some pending analytics attribution attempts failed");
}

async function analyticsReportCanary(date = toSydneyDate(new Date())) {
  try {
    await Promise.all([
      db()
        .collection("analyticsRollups")
        .where("scope", "==", "allWebsite")
        .where("cohortDate", "==", date)
        .limit(1)
        .get(),
      db()
        .collection("analyticsOperationalRollups")
        .where("eventDate", "==", date)
        .limit(1)
        .get(),
    ]);
    await db().collection("analyticsSystem").doc("status").set({ lastReportSuccessAt: Timestamp.now() }, { merge: true });
  } catch (error) {
    logger.error("Analytics report canary failed");
    throw error;
  }
}

async function reconcileAnalyticsDaily(date = addCalendarDays(toSydneyDate(new Date()), -1)) {
  let hasDrift = false;
  const details: Record<string, unknown> = {};
  for (const scope of ["allWebsite", "taxiBookings"] as const) {
    const [contributions, rollupSnapshot] = await Promise.all([
      db().collection("analyticsContributions").where("scope", "==", scope).where("cohortDate", "==", date).get(),
      rollupRef(scope, date).get(),
    ]);
    const rebuilt = emptyRollup(scope, date);
    contributions.forEach((document) => applyContribution(rebuilt, document.data() as Contribution, 1));
    const stored = rollupSnapshot.exists ? (rollupSnapshot.data() as Rollup) : emptyRollup(scope, date);
    const fields = ["visits", "starts", "callClicks", "convertedSessions", "requests", "completedPayments", "totalCallClicks"] as const;
    const differences = fields.filter((field) => rebuilt[field] !== stored[field]);
    if (differences.length > 0) hasDrift = true;
    details[scope] = { contributions: contributions.size, differences };
  }
  const [operationalEvents, operationalRollupSnapshot] = await Promise.all([
    db().collection("analyticsOperationalEvents").where("eventDate", "==", date).get(),
    db().collection("analyticsOperationalRollups").doc(date).get(),
  ]);
  const rebuiltOperational = emptyOperationalRollup(date);
  let attributedRequests = 0;
  let attributedCaptures = 0;
  operationalEvents.forEach((document) => {
    const value = document.data();
    applyOperationalEvent(rebuiltOperational, {
      id: document.id,
      bookingId: String(value.bookingId ?? ""),
      eventType: value.eventType as OperationalEventType,
      eventAt: value.eventAt instanceof Timestamp ? value.eventAt.toDate() : new Date(0),
      amountCents: typeof value.amountCents === "number" ? value.amountCents : undefined,
    });
    const attributedScopes = Array.isArray(value.attributedScopes) ? value.attributedScopes : [];
    if (value.eventType === "request_created" && attributedScopes.length > 0) attributedRequests += 1;
    if (value.eventType === "online_payment_captured" && attributedScopes.length > 0) {
      attributedCaptures += 1;
    }
  });
  const storedOperational = operationalRollupSnapshot.exists
    ? (operationalRollupSnapshot.data() as OperationalRollup)
    : emptyOperationalRollup(date);
  const operationalFields = [
    "totalRequests",
    "totalOnlinePaymentStarts",
    "totalPayToDriverSelections",
    "totalCabchargeSelections",
    "totalCompletedOnlinePayments",
    "totalOnlinePaymentFailures",
    "totalRefundEvents",
    "totalRefundAmountCents",
  ] as const;
  const operationalDifferences = operationalFields.filter(
    (field) => rebuiltOperational[field] !== (storedOperational[field] ?? 0),
  );
  if (operationalDifferences.length > 0) hasDrift = true;
  details.operational = {
    records: operationalEvents.size,
    differences: operationalDifferences,
    attributedRequests,
    attributedCaptures,
  };
  await db().collection("analyticsReconciliationRuns").doc(date).set({
    date,
    hasDrift,
    details,
    runAt: Timestamp.now(),
    expiresAt: retentionTimestamp(),
  });
  if (hasDrift) logger.error("Analytics reconciliation drift detected", { date, details });
}

async function cleanupExpiredAnalytics() {
  const expiredPending = await db()
    .collection("analyticsPendingAttribution")
    .where("expiresAt", "<=", Timestamp.now())
    .limit(200)
    .get();
  if (!expiredPending.empty) {
    const pendingBatch = db().batch();
    expiredPending.forEach((document) => {
      const operationalEventId = document.get("operationalEventId");
      if (typeof operationalEventId === "string") {
        pendingBatch.set(
          db().collection("analyticsOperationalEvents").doc(operationalEventId),
          { attributionStatus: "unlinked", updatedAt: Timestamp.now() },
          { merge: true },
        );
      }
      pendingBatch.delete(document.ref);
    });
    await pendingBatch.commit();
  }
  const collections = [
    "analyticsSessions",
    "analyticsBatches",
    "analyticsEventKeys",
    "analyticsEvents",
    "analyticsContributions",
    "analyticsRollups",
    "analyticsIngestionAttempts",
    "analyticsRateLimits",
    "analyticsReconciliationRuns",
  ];
  for (const name of collections) {
    for (let page = 0; page < 10; page += 1) {
      const snapshot = await db()
        .collection(name)
        .where("expiresAt", "<=", Timestamp.now())
        .limit(400)
        .get();
      if (snapshot.empty) break;
      const batch = db().batch();
      snapshot.docs.forEach((document) => batch.delete(document.ref));
      await batch.commit();
      if (snapshot.size < 400) break;
    }
  }
}


function maintenanceLeases(): MaintenanceLeaseStore {
  const ref = (task: MaintenanceTask) => db().collection("analyticsMaintenanceState").doc(task.name);
  return {
    dailyState: async () => {
      const documents = await db().getAll(
        db().collection("analyticsMaintenanceState").doc("reconciliation"),
        db().collection("analyticsMaintenanceState").doc("cleanup"),
      );
      return Object.fromEntries(documents.map((document) => [document.id, {
        completedKey: document.get("completedKey"), periodKey: document.get("periodKey"),
      }]));
    },
    claim: (task, owner, now) => db().runTransaction(async (transaction) => {
      const document = ref(task);
      const snapshot = await transaction.get(document);
      const completedKey = snapshot.get("completedKey");
      const leaseUntil = snapshot.get("leaseUntil");
      if (typeof completedKey === "string" && completedKey >= task.key) return false;
      if (leaseUntil instanceof Timestamp && leaseUntil.toMillis() > now.getTime()) return false;
      transaction.set(document, {
        periodKey: task.key, owner, status: "running",
        leaseUntil: Timestamp.fromMillis(now.getTime() + 12 * 60_000),
        startedAt: Timestamp.fromDate(now),
      }, { merge: true });
      return true;
    }),
    complete: (task, owner) => db().runTransaction(async (transaction) => {
      const document = ref(task);
      const snapshot = await transaction.get(document);
      if (snapshot.get("owner") !== owner || snapshot.get("periodKey") !== task.key) return;
      transaction.set(document, {
        completedKey: task.key, status: "complete", finishedAt: Timestamp.now(),
        owner: FieldValue.delete(), leaseUntil: FieldValue.delete(),
      }, { merge: true });
    }),
    fail: (task, owner) => db().runTransaction(async (transaction) => {
      const document = ref(task);
      const snapshot = await transaction.get(document);
      if (snapshot.get("owner") !== owner || snapshot.get("periodKey") !== task.key) return;
      transaction.set(document, {
        status: "failed", failedAt: Timestamp.now(),
        owner: FieldValue.delete(), leaseUntil: FieldValue.delete(),
      }, { merge: true });
    }),
  };
}

export const analyticsMaintenance = onSchedule({
  region: REGION, schedule: "every 15 minutes", timeZone: ANALYTICS_TIMEZONE,
  minInstances: 0, maxInstances: 1, concurrency: 1,
  memory: "256MiB", cpu: "gcf_gen1", timeoutSeconds: 540,
}, async () => {
  await runMaintenanceCycle(new Date(), maintenanceLeases(), {
    heartbeat: analyticsHeartbeat, attribution: retryPendingAnalyticsAttribution,
    report: (task) => analyticsReportCanary(toSydneyDate(new Date(task.key))),
    reconciliation: (task) => reconcileAnalyticsDaily(addCalendarDays(task.key, -1)),
    cleanup: cleanupExpiredAnalytics,
  }, (task) => logger.error("Analytics maintenance task failed; will retry", { task: task.name }));
});
