import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PROJECTS, RETIRED_BOOKING_FUNCTIONS, RETIRED_SCHEDULES, requireProject } from "./lib/firebase-cost-policy.mjs";

const root = new URL("../", import.meta.url);
const configured = JSON.parse(readFileSync(new URL(".firebaserc", root), "utf8")).projects.default;
const project = process.env.GCLOUD_PROJECT || configured;
requireProject(project);
if (project !== configured) throw new Error("Deploy project differs from this repository's approved project.");
const entry = createRequire(import.meta.url)(fileURLToPath(new URL("functions/lib/index.js", root)));
const triggers = Object.entries(entry).filter(([, value]) => value.__endpoint);
if (!triggers.length) throw new Error("No compiled Functions found; build Functions before validating cost policy.");
for (const [name, value] of triggers) {
  const options = value.__endpoint;
  if (options.minInstances !== 0 || options.maxInstances < 1 || options.maxInstances > 5) throw new Error(`Scaling cost policy failed for ${name}.`);
  if (RETIRED_SCHEDULES.includes(name)) throw new Error("Retired analytics schedules must not be redeployed.");
  if (project === "silver-cab-sydney-2026" && RETIRED_BOOKING_FUNCTIONS.includes(name)) throw new Error("Silver Cab's retired booking functions must not be redeployed.");
}
const scheduled = triggers.filter(([, value]) => value.__endpoint.scheduleTrigger);
const maintenance = scheduled.find(([name]) => name === "analyticsMaintenance")?.[1].__endpoint;
if (scheduled.length !== 1 || !maintenance || maintenance.maxInstances !== 1 || maintenance.concurrency !== 1 || maintenance.availableMemoryMb !== 256 || maintenance.cpu !== "gcf_gen1" || maintenance.timeoutSeconds !== 540) {
  throw new Error("Require exactly one analyticsMaintenance schedule with the approved resource limits.");
}
if (project === "silver-cab-sydney-2026" && triggers.some(([name]) => !["analyticsMaintenance", "ingestAnalyticsBatch", "getAnalyticsReport", "getRecentAnalyticsActivity"].includes(name))) throw new Error("The Silver Cab Functions entry point must remain analytics-only.");
const secretNames = new Set(triggers.flatMap(([, value]) => (value.__endpoint.secretEnvironmentVariables ?? []).map((secret) => secret.key)));
if ([...secretNames].some((name) => !PROJECTS[project].secrets.includes(name))) throw new Error("New secret dependency requires an explicit cost-policy update.");
console.log(`Compiled cost policy passed for ${project}: ${triggers.length} functions, one schedule, no warm instances.`);
