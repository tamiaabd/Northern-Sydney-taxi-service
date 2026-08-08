import { readFile } from "node:fs/promises";

const consent = await readFile(new URL("../src/app/consent-banner.tsx", import.meta.url), "utf8");
const client = await readFile(new URL("../src/features/analytics/client.ts", import.meta.url), "utf8");
const content = await readFile(new URL("../src/features/company-content/content.ts", import.meta.url), "utf8");
const backend = await readFile(new URL("../functions/src/analytics.ts", import.meta.url), "utf8");

for (const required of ["Accept all", "Reject optional", "Manage choices", "Website analytics", "Advertising measurement"]) {
  if (!consent.includes(required)) throw new Error(`Consent control or category missing: ${required}`);
}
for (const required of ["analytics-measurement", "analytics-storage", "up to 90 days", "Advanced Consent Mode"]) {
  if (!content.includes(required)) throw new Error(`Mandatory policy disclosure missing: ${required}`);
}
for (const forbidden of ["pickupAddress:", "destinationAddress:", "phone:", "email:", "fullUrl:", "referrerUrl:", "gclid:"]) {
  if (client.includes(forbidden)) throw new Error(`Prohibited analytics payload field found: ${forbidden}`);
}
for (const requirement of [
  "MAX_EVENTS = 20",
  "MAX_PAYLOAD_BYTES = 32 * 1024",
  "assertExactKeys",
  "uuidPattern",
  "enforceAppCheck: analyticsRequireAppCheck",
  "limit: 30",
  "limit: 120",
  "limit: 200",
  "limit: 20_000",
]) {
  if (!backend.includes(requirement)) throw new Error(`Backend privacy validation missing: ${requirement}`);
}

process.stdout.write("Verified consent categories, mandatory disclosures, payload privacy, and ingestion limits.\n");
