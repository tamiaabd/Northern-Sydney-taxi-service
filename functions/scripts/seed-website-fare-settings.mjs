// Creates a website's fare settings document in the shared backend.
//
// Dry run by default. Pass --commit to write.
//
//   node scripts/seed-website-fare-settings.mjs --website=silver_cab
//   node scripts/seed-website-fare-settings.mjs --website=silver_cab --commit
//
// The document is only ever CREATED, never overwritten, so re-running this can
// not change prices that are already live. If the document already exists the
// script reports it and exits without writing.
//
// Seed values come, in order of preference, from:
//   1. --from-project=<projectId>, reading settings/fare out of that project.
//      Use this to carry a website's existing prices over unchanged.
//   2. The application defaults, which are the prices a website already serves
//      when it has never had a fare document of its own.
//
// Either path leaves what customers are charged exactly as it is today.

import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const readArgument = (name, fallback) => {
  const prefix = `${name}=`;
  const raw = process.argv.find((value) => value.startsWith(prefix))?.slice(prefix.length);
  return raw === undefined ? fallback : raw;
};

const commit = process.argv.includes("--commit");
const websiteId = readArgument("--website", "");
const projectId = readArgument("--project", process.env.GCLOUD_PROJECT || undefined);
const fromProjectId = readArgument("--from-project", "");

// Mirrors functions/src/websites.ts. Kept literal so the script stays runnable
// without a build step.
const FARE_DOCUMENT_IDS = {
  northern_silver_taxi: "fare",
  silver_cab: "fare_silver_cab",
  airport_taxi: "fare_airport_taxi",
};

// Mirrors DEFAULT_FARE_CONFIG in src/features/booking/lib/fare-config.ts.
const DEFAULT_FARE_CONFIG = {
  under12FareMultiplier: 1,
  over20FareMultiplier: 1,
  over35FareMultiplier: 1,
  over60FareMultiplier: 1,
  standardMinimumFare: 38,
  airportPickupMinimumFare: 45,
  airportDropoffMinimumFare: 40,
  eveningPricingEnabled: true,
  eveningSurchargePercent: 20,
  eveningStartTime: "18:00",
  eveningEndTime: "06:00",
  airportPickupToll: 6.25,
  onlinePaymentSurchargeEnabled: true,
  onlinePaymentSurchargePercent: 5,
};

const FARE_CONFIG_KEYS = Object.keys(DEFAULT_FARE_CONFIG);

if (!FARE_DOCUMENT_IDS[websiteId]) {
  console.error(
    `Pass --website=<${Object.keys(FARE_DOCUMENT_IDS).join("|")}>. Received: ${websiteId || "(nothing)"}`,
  );
  process.exit(1);
}

const documentId = FARE_DOCUMENT_IDS[websiteId];

if (!getApps().length) {
  initializeApp({ credential: applicationDefault(), ...(projectId ? { projectId } : {}) });
}

const db = getFirestore();

/** Reads an existing fare document out of another project, if one was named. */
async function readSourceConfig() {
  if (!fromProjectId) {
    return { source: "defaults", config: DEFAULT_FARE_CONFIG };
  }

  const sourceApp = initializeApp(
    { credential: applicationDefault(), projectId: fromProjectId },
    `source-${fromProjectId}`,
  );
  const snapshot = await getFirestore(sourceApp).collection("settings").doc("fare").get();

  if (!snapshot.exists) {
    console.log(
      `No settings/fare in ${fromProjectId}; that website serves the application defaults, so those are the values to carry over.`,
    );
    return { source: `${fromProjectId} (no document, using defaults)`, config: DEFAULT_FARE_CONFIG };
  }

  const stored = snapshot.data() ?? {};
  // Copy only recognised fare keys, so nothing unexpected is carried across.
  const config = { ...DEFAULT_FARE_CONFIG };
  for (const key of FARE_CONFIG_KEYS) {
    if (stored[key] !== undefined) {
      config[key] = stored[key];
    }
  }

  return { source: `${fromProjectId}/settings/fare`, config };
}

async function main() {
  const target = db.collection("settings").doc(documentId);
  const existing = await target.get();

  console.log(`Website:  ${websiteId}`);
  console.log(`Target:   settings/${documentId}${projectId ? ` in ${projectId}` : ""}`);
  console.log(`Mode:     ${commit ? "COMMIT" : "DRY RUN"}`);

  if (existing.exists) {
    console.log(
      `\nsettings/${documentId} already exists. Leaving it untouched — this script never overwrites live prices.`,
    );
    console.log("Edit fares from the admin portal instead.");
    return;
  }

  const { source, config } = await readSourceConfig();

  console.log(`Seed from: ${source}\n`);
  for (const key of FARE_CONFIG_KEYS) {
    console.log(`  ${key}: ${config[key]}`);
  }

  if (!commit) {
    console.log("\nDry run: nothing written. Re-run with --commit to create the document.");
    return;
  }

  // `create` rather than `set`: if a document appeared between the check above
  // and now, this fails instead of overwriting it.
  await target.create({
    ...config,
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: "seed-website-fare-settings",
  });

  console.log(`\nCreated settings/${documentId}.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
