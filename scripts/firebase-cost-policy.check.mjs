import test from "node:test";
import assert from "node:assert/strict";
import { requireProject, hostingDeletionCandidates, revisionDeletionCandidates, secretVersionDeletionCandidates } from "./lib/firebase-cost-policy.mjs";
import { GoogleManagementClient, hostingCleanup, deleteInactiveRevision } from "./firebase-cost-cleanup.mjs";

test("cleanup rejects every project outside the approved scope", () => {
  assert.throws(() => requireProject("luxury-vehicle-booking"));
  assert.throws(() => requireProject(undefined));
  assert.equal(requireProject("silver-texi").number, "915294689990");
});
test("Hosting cleanup protects all current channels and unreleased or unfinished versions", () => {
  const version = (name, status = "FINALIZED") => ({ name, status });
  const channels = [{ name: "sites/p/channels/live", release: { version: version("current") } }, { name: "sites/p/channels/preview", release: { version: version("preview") } }];
  const releases = ["current", "old", "preview", "unfinished"].map((name) => ({ version: version(name) }));
  assert.deepEqual(hostingDeletionCandidates(channels, releases, [version("current"), version("old"), version("preview"), version("staged"), version("unfinished", "CREATED"), version("abandoned", "ABANDONED")]).map((item) => item.name), ["old", "abandoned"]);
  assert.throws(() => hostingDeletionCandidates([], releases, []));
});
test("revision cleanup protects traffic, tags, pending deployments and reserved instances", () => {
  const ready = [{ type: "Ready", state: "CONDITION_SUCCEEDED" }];
  const service = { terminalCondition: ready[0], conditions: [{ type: "RoutesReady", state: "CONDITION_SUCCEEDED" }], latestReadyRevision: "current", latestCreatedRevision: "creating", trafficStatuses: [{ revision: "canary", percent: 10 }, { revision: "tagged", percent: 0, tag: "review" }] };
  const revisions = ["old", "current", "creating", "canary", "tagged", "reserved", "pending"].map((name) => ({ name, conditions: ready, ...(name === "reserved" ? { scaling: { minInstanceCount: 1 } } : {}), ...(name === "pending" ? { reconciling: true } : {}) }));
  assert.deepEqual(revisionDeletionCandidates(service, revisions).map((item) => item.name), ["old"]);
  assert.throws(() => revisionDeletionCandidates({ ...service, reconciling: true }, revisions));
});
test("secret cleanup preserves references and newly staged replacements", () => {
  const versions = [1, 2, 3, 4].map((number) => ({ name: `projects/p/secrets/key/versions/${number}`, state: number === 1 ? "DESTROYED" : "ENABLED" }));
  const candidates = (options) => secretVersionDeletionCandidates({ versions, references: new Set(["2"]), active: true, ...options }).map((item) => item.name.split("/").at(-1));
  assert.deepEqual(candidates({}), ["3"]);
  assert.deepEqual(candidates({ references: new Set(["*"]) }), []);
  assert.deepEqual(candidates({ active: false }), []);
  assert.deepEqual(candidates({ active: false, retireUnused: true }), ["3", "4"]);
});
test("failed or out-of-scope inventories never trigger deletion", async () => {
  let mutations = 0;
  const failed = { list: async () => { throw new Error("inventory unavailable"); }, request: async () => { mutations++; } };
  await assert.rejects(hostingCleanup(failed, "silver-texi", true), /inventory unavailable/);
  await assert.rejects(hostingCleanup(failed, "luxury-vehicle-booking", true), /approved taxi projects/);
  assert.equal(mutations, 0);
  await assert.rejects(new GoogleManagementClient("not-a-real-token").request("https://example.com/"), /outside the approved Google services/);
});
test("a rate-limited deletion rechecks traffic before retrying", async () => {
  let reads = 0, deletes = 0;
  const revision = { name: "projects/silver-texi/locations/us-central1/services/example/revisions/old", conditions: [{ type: "Ready", state: "CONDITION_SUCCEEDED" }] };
  const client = {
    request: async (_url, method = "GET") => {
      if (method === "DELETE") { deletes++; throw Object.assign(new Error("quota"), { status: 429 }); }
      reads++;
      return { terminalCondition: { type: "Ready", state: "CONDITION_SUCCEEDED" }, latestReadyRevision: "current", trafficStatuses: reads > 1 ? [{ revision: "old", percent: 100 }] : [{ revision: "current", percent: 100 }] };
    },
    operation: async () => {},
  };
  assert.equal(await deleteInactiveRevision(client, "silver-texi", revision, async () => {}), false);
  assert.equal(reads, 2);
  assert.equal(deletes, 1);
});
