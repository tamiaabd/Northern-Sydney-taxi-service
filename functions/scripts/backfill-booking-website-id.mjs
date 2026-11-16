// Tags historical bookings with the website they came from.
//
// Dry run by default. Pass --commit to write.
//
//   node scripts/backfill-booking-website-id.mjs --dry-run
//   node scripts/backfill-booking-website-id.mjs --commit
//
// SCOPE, and why it is safe:
//
// Only bookings created BEFORE the tagging cutoff are touched, and only those
// that have no websiteId already. Silver Cab had not written a single record to
// this project before that instant, so every untagged record older than it is
// provably Northern. That is a fact about the rollout, not an assumption about
// the data.
//
// Records at or after the cutoff are deliberately left alone. If one is untagged
// its origin genuinely is not known, and the admin portal shows it as
// "Unspecified" rather than guessing.
//
// The script is idempotent: an already-tagged booking is skipped, so re-running
// changes nothing. It never deletes and never modifies any other field.
//
// This is optional. The portal classifies untagged pre-cutoff records correctly
// without it; running it just makes the tag explicit in the data.

import { WEBSITE_TAGGING_CUTOFF_ISO } from "../lib/websites.js";

import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { Timestamp, getFirestore } from "firebase-admin/firestore";

const readArgument = (name, fallback) => {
  const prefix = `${name}=`;
  const raw = process.argv.find((value) => value.startsWith(prefix))?.slice(prefix.length);
  return raw === undefined ? fallback : raw;
};

const commit = process.argv.includes("--commit");
const projectId = readArgument("--project", process.env.GCLOUD_PROJECT || undefined);
const batchSize = Math.max(1, Math.min(Number(readArgument("--batch-size", "200")), 400));

// Must match WEBSITE_TAGGING_CUTOFF_ISO in functions/src/websites.ts.
const CUTOFF_ISO = readArgument("--cutoff", WEBSITE_TAGGING_CUTOFF_ISO);
const NORTHERN_WEBSITE_ID = "northern_silver_taxi";

const cutoffMs = Date.parse(CUTOFF_ISO);

if (!CUTOFF_ISO || !/(?:Z|[+-]\d{2}:\d{2})$/.test(CUTOFF_ISO) || Number.isNaN(cutoffMs) || CUTOFF_ISO !== WEBSITE_TAGGING_CUTOFF_ISO) {
  console.error("A confirmed timezone-aware cutoff is required and must match websites.ts. Build Functions after updating it.");
  process.exit(1);
}

if (!getApps().length) {
  initializeApp({ credential: applicationDefault(), ...(projectId ? { projectId } : {}) });
}

const db = getFirestore();
const cutoff = Timestamp.fromMillis(cutoffMs);

const counters = { scanned: 0, alreadyTagged: 0, toTag: 0, tagged: 0 };
const samples = [];

async function main() {
  console.log(`Project:  ${projectId ?? "(application default)"}`);
  console.log(`Cutoff:   ${CUTOFF_ISO}`);
  console.log(`Mode:     ${commit ? "COMMIT" : "DRY RUN"}`);
  console.log("Tagging untagged bookings created before the cutoff as Northern Silver Taxi.\n");

  let cursor = null;

  for (;;) {
    let pageQuery = db
      .collection("bookings")
      .where("createdAt", "<", cutoff)
      .orderBy("createdAt", "asc")
      .limit(batchSize);

    if (cursor) {
      pageQuery = pageQuery.startAfter(cursor);
    }

    const snapshot = await pageQuery.get();

    if (snapshot.empty) {
      break;
    }

    const batch = db.batch();
    let pendingWrites = 0;

    for (const document of snapshot.docs) {
      counters.scanned += 1;

      // Idempotency: anything already carrying a tag is left exactly as it is.
      if (document.get("websiteId") !== undefined) {
        counters.alreadyTagged += 1;
        continue;
      }

      counters.toTag += 1;
      if (samples.length < 5) {
        samples.push(document.id);
      }

      if (commit) {
        // update() touches only this field; no other booking data is rewritten.
        batch.update(document.ref, { websiteId: NORTHERN_WEBSITE_ID });
        pendingWrites += 1;
      }
    }

    if (commit && pendingWrites > 0) {
      await batch.commit();
      counters.tagged += pendingWrites;
    }

    cursor = snapshot.docs.at(-1);

    if (snapshot.size < batchSize) {
      break;
    }
  }

  console.log(`Scanned:        ${counters.scanned}`);
  console.log(`Already tagged: ${counters.alreadyTagged}`);
  console.log(`Need tagging:   ${counters.toTag}`);

  if (samples.length > 0) {
    console.log(`Examples:       ${samples.join(", ")}`);
  }

  if (commit) {
    console.log(`Tagged:         ${counters.tagged}`);
  } else {
    console.log("\nDry run: nothing written. Re-run with --commit to apply.");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
