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
      await setDoc(doc(context.firestore(), "bookingRecipients", "recipient-one"), {
        name: "Dispatcher",
        email: "dispatch@example.com",
        channels: { email: true, sms: false },
        websiteIds: ["northern_silver_taxi"],
        active: true,
      });
      await setDoc(doc(context.firestore(), "analyticsRollups", "allWebsite_2026-07-21"), {
        scope: "allWebsite",
        cohortDate: "2026-07-21",
      });
    });
  });

  afterAll(async () => {
    await environment?.cleanup();
  });

  it("keeps maintenance leases inaccessible to browsers, including admins", async () => {
    for (const firestore of [
      environment.unauthenticatedContext().firestore(),
      environment.authenticatedContext("ordinary-user").firestore(),
      environment.authenticatedContext("legacy-admin").firestore(),
    ]) {
      await assertFails(getDoc(doc(firestore, "analyticsMaintenanceState", "heartbeat")));
      await assertFails(setDoc(doc(firestore, "analyticsMaintenanceState", "heartbeat"), { completedKey: "2999-01-01", status: "complete" }));
    }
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

  it("keeps Velora fare settings and submissions private", async () => {
    const publicDb = environment.unauthenticatedContext().firestore();
    const adminDb = environment.authenticatedContext("legacy-admin").firestore();
    await assertFails(getDoc(doc(publicDb, "privateFareSettings", "fare_velora")));
    await assertFails(getDoc(doc(publicDb, "veloraBookingAttempts", "request-one")));
    await assertSucceeds(getDoc(doc(adminDb, "privateFareSettings", "fare_velora")));
    await assertFails(setDoc(doc(adminDb, "privateFareSettings", "fare_velora"), { fareMultiplier: 1.2 }));
  });

  it("preserves existing admin booking access", async () => {
    const firestore = environment.authenticatedContext("legacy-admin").firestore();
    const snapshot = await assertSucceeds(getDoc(doc(firestore, "bookings", "booking-one")));
    expect(snapshot.exists()).toBe(true);
  });

  it("allows only admins to read booking recipients and denies every direct write", async () => {
    for (const context of [
      environment.unauthenticatedContext(),
      environment.authenticatedContext("ordinary-user"),
    ]) {
      await assertFails(
        getDoc(doc(context.firestore(), "bookingRecipients", "recipient-one")),
      );
    }

    const adminDb = environment.authenticatedContext("legacy-admin").firestore();
    const recipient = await assertSucceeds(
      getDoc(doc(adminDb, "bookingRecipients", "recipient-one")),
    );
    expect(recipient.get("email")).toBe("dispatch@example.com");
    await assertFails(
      setDoc(doc(adminDb, "bookingRecipients", "forged"), {
        name: "Forged recipient",
      }),
    );
  });
  it("allows only a local admin to publish website content", async () => {
    for (const context of [environment.unauthenticatedContext(), environment.authenticatedContext("ordinary-user")]) {
      await assertFails(setDoc(doc(context.firestore(), "websiteContent", "test-content"), { footerText: "forged" }));
    }
    const adminDb = environment.authenticatedContext("legacy-admin").firestore();
    await assertSucceeds(setDoc(doc(adminDb, "websiteContent", "test-content"), { footerText: "approved" }));
    const saved = await assertSucceeds(getDoc(doc(environment.unauthenticatedContext().firestore(), "websiteContent", "test-content")));
    expect(saved.get("footerText")).toBe("approved");
  });

  it("protects the inbox and rate limits from direct client writes", async () => {
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "messages", "test-message"), { body: "private" });
    });
    for (const context of [environment.unauthenticatedContext(), environment.authenticatedContext("ordinary-user")]) {
      await assertFails(getDoc(doc(context.firestore(), "messages", "test-message")));
    }
    const adminDb = environment.authenticatedContext("legacy-admin").firestore();
    await assertSucceeds(getDoc(doc(adminDb, "messages", "test-message")));
    await assertFails(setDoc(doc(adminDb, "messages", "forged"), { body: "forged" }));
    await assertFails(getDoc(doc(adminDb, "contactRateLimits", "test-limit")));
    await assertFails(setDoc(doc(adminDb, "contactRateLimits", "test-limit"), { count: 0 }));
  });

});
