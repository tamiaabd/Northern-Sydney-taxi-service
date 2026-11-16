// Exercises the real callable HTTP wrapper and Firestore transactions locally.
// Token verification is stubbed; real domain attestation is a separate release check.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import express from "express";
import { initializeApp } from "firebase-admin/app";
import { getAppCheck } from "firebase-admin/app-check";
import { getFirestore } from "firebase-admin/firestore";

if (!/^(?:127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || "")) {
  throw new Error("This test requires a local Firestore emulator. It must never use production.");
}
const mode = process.argv.find((arg) => arg.startsWith("--mode="))?.slice(7);
if (!mode) {
  for (const value of ["false", "true"]) {
    const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), `--mode=${value}`], {
      env: process.env, stdio: "inherit",
    });
    assert.equal(child.status, 0, `Contact callable failed with enforcement=${value}`);
  }
  process.exit(0);
}
assert.ok(mode === "true" || mode === "false");
process.env.MESSAGES_REQUIRE_APP_CHECK = mode;
process.env.GCLOUD_PROJECT = `demo-contact-${process.pid}`;
initializeApp({ projectId: process.env.GCLOUD_PROJECT });
getAppCheck().verifyToken = async (token) => {
  if (token !== "isolated-test-token") throw new Error("Invalid isolated test token");
  return { appId: "isolated-test-app", token: {} };
};
const { submitContactMessage } = await import("../lib/index.js");
const app = express();
app.use(express.json());
app.post("/submitContactMessage", submitContactMessage);
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const endpoint = `http://127.0.0.1:${server.address().port}/submitContactMessage`;
const payload = {
  websiteId: "silver_cab", name: "Emulator test", email: "test@example.com",
  phone: "", subject: "Isolated verification", body: "Never sent to production",
  sourcePage: "/contact-us", read: true, resolved: true, createdAt: "forged",
};
const db = getFirestore();
async function submit(data, token, origin = "https://silver-cab-sydney-2026.web.app") {
  const response = await fetch(endpoint, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: origin,
      ...(token ? { "X-Firebase-AppCheck": token } : {}) },
    body: JSON.stringify({ data }),
  });
  return { status: response.status, body: await response.json(), origin: response.headers.get("access-control-allow-origin") };
}
try {
  if (mode === "true") {
    assert.equal((await submit(payload)).status, 401);
    assert.equal((await submit(payload, "invalid-token")).status, 401);
    assert.equal((await db.collection("messages").get()).size, 0);
  }
  const token = mode === "true" ? "isolated-test-token" : undefined;
  assert.equal((await submit({ ...payload, body: "" }, token)).status, 400);
  assert.equal((await submit({ ...payload, phone: "invalid" }, token)).status, 400);
  const first = await submit(payload, token);
  assert.equal(first.status, 200);
  assert.equal(first.origin, "https://silver-cab-sydney-2026.web.app");
  const stored = (await db.collection("messages").doc(first.body.result.messageId).get()).data();
  assert.equal(stored.read, false);
  assert.equal(stored.resolved, false);
  assert.equal(stored.websiteId, "silver_cab");
  assert.equal(typeof stored.createdAt.toMillis(), "number");
  const northern = await submit({ ...payload, websiteId: "northern_silver_taxi" }, token, "https://northernsilvertaxisydney.com.au");
  assert.equal(northern.status, 200);
  assert.equal(northern.origin, "https://northernsilvertaxisydney.com.au");
  // Parallel requests exercise the transaction's cap, not just sequential reads.
  const burst = await Promise.all(Array.from({ length: 9 }, () => submit(payload, token)));
  assert.equal(burst.filter((result) => result.status === 200).length, 6);
  assert.equal(burst.filter((result) => result.status === 429).length, 3);
  assert.equal((await db.collection("messages").get()).size, 8);
  console.log(`Contact HTTP checks passed: enforcement=${mode}, both origins, validation, server fields, concurrent rate cap.`);
} finally {
  await new Promise((resolve) => server.close(resolve));
  await db.terminate();
}
