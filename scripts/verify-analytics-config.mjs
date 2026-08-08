import { readFile } from "node:fs/promises";

const indexes = JSON.parse(await readFile(new URL("../firestore.indexes.json", import.meta.url), "utf8"));
const rules = await readFile(new URL("../firestore.rules", import.meta.url), "utf8");

const expectedIndexes = [
  ["analyticsRollups", "scope", "cohortDate"],
  ["analyticsEvents", "scopes", "occurredAt"],
  ["analyticsEvents", "sessionId", "occurredAt"],
  ["analyticsContributions", "scope", "cohortDate"],
  ["analyticsOperationalEvents", "eventType", "eventDate"],
  ["analyticsPendingAttribution", "status", "nextAttemptAt"],
];

for (const [collection, ...fields] of expectedIndexes) {
  const found = indexes.indexes.some(
    (index) =>
      index.collectionGroup === collection &&
      fields.every((field) => index.fields.some((candidate) => candidate.fieldPath === field)),
  );
  if (!found) throw new Error(`Missing analytics index: ${collection} (${fields.join(", ")})`);
}

const restrictedCollections = [
  "analyticsSessions",
  "analyticsBatches",
  "analyticsEventKeys",
  "analyticsEvents",
  "analyticsContributions",
  "analyticsRollups",
  "analyticsOperationalEvents",
  "analyticsOperationalRollups",
  "analyticsPendingAttribution",
  "analyticsIngestionAttempts",
  "analyticsRateLimits",
  "analyticsReconciliationRuns",
  "analyticsSystem",
];

for (const collection of restrictedCollections) {
  const expression = new RegExp(
    `match /${collection}/\\{document=\\*\\*\\} \\{\\s*allow read, write: if false;`,
  );
  if (!expression.test(rules)) throw new Error(`Restricted analytics rule missing: ${collection}`);
}

process.stdout.write(
  `Verified ${expectedIndexes.length} analytics index shapes and ${restrictedCollections.length} deny rules.\n`,
);
