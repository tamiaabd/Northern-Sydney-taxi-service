import { createHash } from "node:crypto";
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, Timestamp, documentId, getFirestore } from "firebase-admin/firestore";

const write = process.argv.includes("--write");
const readArgument = (name, fallback) => {
  const prefix = `${name}=`;
  const raw = process.argv.find((value) => value.startsWith(prefix))?.slice(prefix.length);
  return raw === undefined ? fallback : raw;
};
const projectId = readArgument("--project", process.env.GCLOUD_PROJECT || undefined);
const pageSize = Math.max(1, Math.min(Number(readArgument("--batch-size", "100")), 250));
const maximum = Math.max(1, Number(readArgument("--max", String(Number.MAX_SAFE_INTEGER))));
let after = readArgument("--after", "");

if (!getApps().length) {
  initializeApp({ credential: applicationDefault(), ...(projectId ? { projectId } : {}) });
}

const db = getFirestore();
const counters = {
  scanned: 0,
  eligible: 0,
  alreadyPresent: 0,
  toCreate: 0,
  created: 0,
  skipped: 0,
  invalid: 0,
};

function eventDocumentId(id) {
  return createHash("sha256").update(id).digest("hex");
}

function sydneyDate(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Sydney",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

function dateFrom(value) {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  return null;
}

function candidateEvents(booking) {
  const createdAt = dateFrom(booking.createdAt);
  if (!createdAt) return null;
  const common = {
    bookingId: booking.id,
    amountCents: Number.isInteger(booking.amountCents) ? booking.amountCents : undefined,
    currency: typeof booking.currency === "string" ? booking.currency : "AUD",
  };
  const events = [
    {
      ...common,
      id: `taxi:${booking.id}:request_created`,
      eventType: "request_created",
      eventAt: createdAt,
    },
  ];
  if (booking.paymentMethod === "online" && booking.stripeCheckoutSessionId) {
    events.push({
      ...common,
      id: `taxi:${booking.id}:online_payment_started`,
      eventType: "online_payment_started",
      eventAt: createdAt,
    });
  } else if (booking.paymentMethod === "pay_to_driver") {
    events.push({
      ...common,
      id: `taxi:${booking.id}:pay_to_driver_selected`,
      eventType: "pay_to_driver_selected",
      eventAt: createdAt,
    });
  } else if (booking.paymentMethod === "cabcharge") {
    events.push({
      ...common,
      id: `taxi:${booking.id}:cabcharge_selected`,
      eventType: "cabcharge_selected",
      eventAt: createdAt,
    });
  }
  const capturedAt = dateFrom(booking.capturedAt);
  if (booking.paymentStatus === "captured" && capturedAt) {
    events.push({
      ...common,
      id: `taxi:${booking.id}:online_payment_captured`,
      eventType: "online_payment_captured",
      eventAt: capturedAt,
    });
  }
  return events;
}

function incrementFor(eventType) {
  return {
    totalRequests: eventType === "request_created" ? 1 : 0,
    totalOnlinePaymentStarts: eventType === "online_payment_started" ? 1 : 0,
    totalPayToDriverSelections: eventType === "pay_to_driver_selected" ? 1 : 0,
    totalCabchargeSelections: eventType === "cabcharge_selected" ? 1 : 0,
    totalCompletedOnlinePayments: eventType === "online_payment_captured" ? 1 : 0,
    totalOnlinePaymentFailures: 0,
    totalRefundEvents: 0,
    totalRefundAmountCents: 0,
  };
}

async function createEvent(event) {
  const id = eventDocumentId(event.id);
  const eventRef = db.collection("analyticsOperationalEvents").doc(id);
  return db.runTransaction(async (transaction) => {
    const existing = await transaction.get(eventRef);
    if (existing.exists) return false;
    const eventDate = sydneyDate(event.eventAt);
    transaction.create(eventRef, {
      schemaVersion: 2,
      id: event.id,
      bookingId: event.bookingId,
      eventType: event.eventType,
      ...(event.amountCents !== undefined ? { amountCents: event.amountCents } : {}),
      ...(event.currency ? { currency: event.currency } : {}),
      eventAt: Timestamp.fromDate(event.eventAt),
      eventDate,
      attributionStatus: "not_applicable",
      backfilled: true,
      createdAt: Timestamp.now(),
    });
    const increments = incrementFor(event.eventType);
    transaction.set(
      db.collection("analyticsOperationalRollups").doc(eventDate),
      {
        schemaVersion: 2,
        eventDate,
        ...Object.fromEntries(
          Object.entries(increments).map(([key, value]) => [key, FieldValue.increment(value)]),
        ),
        updatedAt: Timestamp.now(),
      },
      { merge: true },
    );
    return true;
  });
}

while (counters.scanned < maximum) {
  let query = db.collection("bookings").orderBy(documentId()).limit(Math.min(pageSize, maximum - counters.scanned));
  if (after) query = query.startAfter(after);
  const snapshot = await query.get();
  if (snapshot.empty) break;

  for (const document of snapshot.docs) {
    after = document.id;
    counters.scanned += 1;
    const events = candidateEvents({ id: document.id, ...document.data() });
    if (!events) {
      counters.invalid += 1;
      continue;
    }
    if (document.get("paymentMethod") === "online" && !document.get("stripeCheckoutSessionId")) {
      counters.skipped += 1;
    }
    if (document.get("paymentStatus") === "captured" && !dateFrom(document.get("capturedAt"))) {
      counters.skipped += 1;
    }
    counters.eligible += events.length;
    const refs = events.map((event) =>
      db.collection("analyticsOperationalEvents").doc(eventDocumentId(event.id)),
    );
    const existing = await db.getAll(...refs);
    for (let index = 0; index < events.length; index += 1) {
      if (existing[index].exists) {
        counters.alreadyPresent += 1;
        continue;
      }
      counters.toCreate += 1;
      if (write && (await createEvent(events[index]))) counters.created += 1;
    }
  }

  process.stderr.write(`Scanned ${counters.scanned}; resume cursor ${after}\n`);
  if (snapshot.size < pageSize) break;
}

process.stdout.write(
  `${JSON.stringify(
    {
      mode: write ? "write" : "dry-run",
      projectId: projectId ?? "application-default",
      resumeAfter: after || null,
      ...counters,
    },
    null,
    2,
  )}\n`,
);
