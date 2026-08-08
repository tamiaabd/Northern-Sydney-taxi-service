import { readFile } from "node:fs/promises";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const emulatorAvailable = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
let environment: RulesTestEnvironment;

describe.skipIf(!emulatorAvailable)("analytics Firestore rules", () => {
  beforeAll(async () => {
    const rules = await readFile(new URL("../../../firestore.rules", import.meta.url), "utf8");
    environment = await initializeTestEnvironment({
      projectId: "demo-booking-analytics-rules",
      firestore: { rules },
    });
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "admins", "legacy-admin"), { role: "admin" });
      await setDoc(doc(context.firestore(), "bookings", "booking-one"), { status: "pending" });
      await setDoc(doc(context.firestore(), "analyticsRollups", "allWebsite_2026-07-21"), {
        scope: "allWebsite",
        cohortDate: "2026-07-21",
      });
    });
  });

  afterAll(async () => {
    await environment?.cleanup();
  });

  it("denies public reads and writes to restricted analytics", async () => {
    const firestore = environment.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(firestore, "analyticsRollups", "allWebsite_2026-07-21")));
    await assertFails(
      setDoc(doc(firestore, "analyticsEvents", "malicious"), {
        type: "website_visited",
      }),
    );
  });

  it("denies signed-in non-admin access to restricted analytics", async () => {
    const firestore = environment.authenticatedContext("ordinary-user").firestore();
    await assertFails(getDoc(doc(firestore, "analyticsRollups", "allWebsite_2026-07-21")));
  });

  it("forces admins through callable reports instead of raw analytics", async () => {
    const firestore = environment.authenticatedContext("legacy-admin").firestore();
    await assertFails(getDoc(doc(firestore, "analyticsRollups", "allWebsite_2026-07-21")));
    await assertFails(
      setDoc(doc(firestore, "analyticsOperationalEvents", "forged"), {
        eventType: "request_created",
      }),
    );
  });

  it("preserves existing admin booking access", async () => {
    const firestore = environment.authenticatedContext("legacy-admin").firestore();
    const snapshot = await assertSucceeds(getDoc(doc(firestore, "bookings", "booking-one")));
    expect(snapshot.exists()).toBe(true);
  });
});
