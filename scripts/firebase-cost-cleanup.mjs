import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { PROJECTS, LEGACY_SECRET_NAMES, requireProject, basename, hostingDeletionCandidates, revisionDeletionCandidates, secretVersionDeletionCandidates } from "./lib/firebase-cost-policy.mjs";

function command(name, args) {
  // Arguments here are fixed commands or validated Google resource identifiers.
  const result = spawnSync(name, args, { encoding: "utf8", shell: process.platform === "win32", maxBuffer: 16 * 1024 * 1024 });
  if (result.status !== 0 || result.error) throw new Error(`${name} authentication or inventory command failed; no credentials are printed.`);
  return result.stdout.trim();
}
function sessionToken(project) {
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) return command("gcloud", ["auth", "application-default", "print-access-token"]);
  // This read refreshes the CLI session before capturing its JSON in memory.
  command("firebase", ["hosting:channel:list", "--project", project, "--json"]);
  let sessions;
  try { sessions = JSON.parse(command("firebase", ["login:list", "--json"])).result; }
  catch { throw new Error("Invalid Firebase authentication response; no credentials are printed."); }
  const account = process.env.FIREBASE_ACCOUNT;
  const candidates = account ? sessions.filter((session) => session.user.email === account) : sessions;
  if (candidates.length !== 1 || !candidates[0].tokens?.access_token) throw new Error("Select the deployer's account with FIREBASE_ACCOUNT; refusing ambiguous authentication.");
  return candidates[0].tokens.access_token;
}
export class GoogleManagementClient {
  constructor(token) { this.token = token; this.nextMutationAt = 0; }
  async request(url, method = "GET", body) {
    const permittedHosts = new Set(["firebasehosting.googleapis.com", "cloudfunctions.googleapis.com", "run.googleapis.com", "secretmanager.googleapis.com", "artifactregistry.googleapis.com", "firestore.googleapis.com"]);
    const destination = new URL(url);
    if (destination.protocol !== "https:" || !permittedHosts.has(destination.hostname)) throw new Error("Management API destination is outside the approved Google services.");
    if (method !== "GET") {
      const now = Date.now();
      const due = Math.max(now, this.nextMutationAt);
      this.nextMutationAt = due + 1100;
      if (due > now) await new Promise((resolve) => setTimeout(resolve, due - now));
    }
    const response = await fetch(url, { method, headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    if (!response.ok) {
      const error = new Error(`Management API ${method} failed (${response.status}); cleanup stopped. Credentials and response payloads are suppressed.`);
      error.status = response.status;
      error.retryAfterSeconds = Math.min(60, Math.max(1, Number(response.headers.get("retry-after")) || 1));
      throw error;
    }
    if (response.status === 204) return {};
    const data = await response.text();
    return data ? JSON.parse(data) : {};
  }
  async list(url, field, pageSize = 100) {
    const results = [];
    let pageToken;
    do {
      const next = new URL(url);
      next.searchParams.set("pageSize", String(pageSize));
      if (pageToken) next.searchParams.set("pageToken", pageToken);
      const data = await this.request(next.href);
      results.push(...(data[field] ?? []));
      pageToken = data.nextPageToken;
    } while (pageToken);
    return results;
  }
  async operation(result, origin) {
    if (!result.name || result.done) {
      if (result.error) throw new Error("Google resource cleanup operation failed.");
      return;
    }
    for (let attempt = 0; attempt < 120; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const operation = await this.request(`${origin}/${result.name}`);
      if (operation.error) throw new Error("Google resource cleanup operation failed.");
      if (operation.done) return;
    }
    throw new Error("Cleanup operation is still pending; verify it before further cleanup.");
  }
}

export async function deleteInactiveRevision(client, project, revision, pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))) {
  requireProject(project);
  if (!revision.name.startsWith(`projects/${project}/locations/`)) throw new Error("Unexpected Cloud Run resource scope.");
  const serviceName = revision.name.split("/revisions/")[0];
  for (let attempt = 0; attempt < 7; attempt++) {
    // A revision could acquire traffic while waiting for quota. Always recheck
    // the service after backoff instead of blindly retrying a destructive call.
    const current = await client.request(`https://run.googleapis.com/v2/${serviceName}`);
    if (!revisionDeletionCandidates(current, [revision]).length) return false;
    try {
      await client.operation(await client.request(`https://run.googleapis.com/v2/${revision.name}`, "DELETE"), "https://run.googleapis.com/v2");
      return true;
    } catch (error) {
      if (error.status === 404) return false;
      if (error.status !== 429 || attempt === 6) throw error;
      const seconds = Math.min(60, Math.max(error.retryAfterSeconds ?? 1, 2 ** (attempt + 1)));
      console.log(`${project}: revision cleanup rate-limited; rechecking traffic after ${seconds}s.`);
      await pause(seconds * 1000);
    }
  }
  return false;
}

async function hostingInventory(client, project) {
  const base = `https://firebasehosting.googleapis.com/v1beta1/sites/${project}`;
  const channels = await client.list(`${base}/channels`, "channels");
  const versions = await client.list(`${base}/versions`, "versions");
  const releases = await client.list(`${base}/channels/live/releases`, "releases");
  return { base, channels, versions, releases };
}
export async function hostingCleanup(client, project, apply) {
  requireProject(project);
  const inventory = await hostingInventory(client, project);
  const candidates = hostingDeletionCandidates(inventory.channels, inventory.releases, inventory.versions);
  console.log(`${project}: ${candidates.length} superseded Hosting versions; current and unfinished versions protected.`);
  if (!apply) return;
  await client.request(`${inventory.base}/channels/live?updateMask=retainedReleaseCount`, "PATCH", { name: `sites/${project}/channels/live`, retainedReleaseCount: 1 });
  for (const version of candidates) {
    // Re-evaluate live channel references immediately before each deletion.
    const channels = await client.list(`${inventory.base}/channels`, "channels");
    if (!hostingDeletionCandidates(channels, inventory.releases, [version]).length) continue;
    if (!version.name.startsWith(`sites/${project}/versions/`)) throw new Error("Unexpected Hosting resource scope.");
    await client.request(`https://firebasehosting.googleapis.com/v1beta1/${version.name}`, "DELETE");
  }
  const channel = await client.request(`${inventory.base}/channels/live`);
  if (channel.retainedReleaseCount !== 1) throw new Error("Hosting retention verification failed.");
}

function addReferences(target, container, project, projectNumber) {
  function add(secret, version) {
    if (!secret || !version) return;
    const match = secret.match(/^projects\/([^/]+)\/secrets\/([^/]+)$/);
    if (match && ![project, projectNumber].includes(match[1])) return;
    const name = match ? match[2] : basename(secret);
    if (!target.has(name)) target.set(name, new Set());
    // Resolve numeric references exactly; preserve all versions for unknown aliases.
    target.get(name).add(/^\d+$/.test(version) ? version : "*");
  }
  for (const variable of container.env ?? []) add(variable.valueSource?.secretKeyRef?.secret, variable.valueSource?.secretKeyRef?.version);
  return add;
}
async function functionInventory(client, project) {
  const policy = requireProject(project);
  const functions = await client.list(`https://cloudfunctions.googleapis.com/v2/projects/${project}/locations/-/functions`, "functions");
  if (!functions.length || functions.some((fn) => fn.state !== "ACTIVE")) throw new Error("Functions inventory is empty or not active; refusing cleanup.");
  const references = new Map();
  for (const fn of functions) {
    for (const secret of fn.serviceConfig.secretEnvironmentVariables ?? []) {
      if (secret.projectId && ![project, policy.number].includes(secret.projectId)) continue;
      if (!references.has(secret.secret)) references.set(secret.secret, new Set());
      references.get(secret.secret).add(/^\d+$/.test(secret.version) ? secret.version : "*");
    }
    for (const volume of fn.serviceConfig.secretVolumes ?? []) {
      if (volume.projectId && ![project, policy.number].includes(volume.projectId)) continue;
      if (!references.has(volume.secret)) references.set(volume.secret, new Set());
      for (const version of volume.versions ?? []) references.get(volume.secret).add(/^\d+$/.test(version.version) ? version.version : "*");
    }
  }
  const regions = [...new Set(functions.map((fn) => fn.name.split("/")[3]))];
  const services = [];
  // Include standalone consumers in every region, even regions with no Functions.
  for (const region of ["-"]) {
    const items = await client.list(`https://run.googleapis.com/v2/projects/${project}/locations/${region}/services`, "services");
    const revisionsByService = new Map();
    for (let start = 0; start < items.length; start += 5) {
      const chunk = items.slice(start, start + 5);
      const lists = await Promise.all(chunk.map((service) => client.list(`https://run.googleapis.com/v2/${service.name}/revisions`, "revisions")));
      chunk.forEach((service, index) => revisionsByService.set(service.name, lists[index]));
    }
    for (const service of items) {
      const revisions = revisionsByService.get(service.name);
      for (const configuration of [service.template, ...revisions]) {
        for (const container of configuration.containers ?? []) addReferences(references, container, project, policy.number);
        for (const volume of configuration.volumes ?? []) {
          const add = addReferences(references, {}, project, policy.number);
          for (const item of volume.secret?.items ?? []) add(volume.secret.secret, item.version);
          if (volume.secret && !(volume.secret.items?.length)) add(volume.secret.secret, "latest");
        }
      }
      services.push({ service, revisions, managed: functions.some((fn) => fn.serviceConfig.service === service.name) });
    }
  }
  return { functions, services, references, regions };
}
function verifyScaling(inventory) {
  for (const fn of inventory.functions) {
    const settings = fn.serviceConfig;
    if ((settings.minInstanceCount ?? 0) !== 0 || !settings.maxInstanceCount || settings.maxInstanceCount > 5) throw new Error("Function scaling exceeds the approved cost policy.");
  }
}
async function requireEmptyLegacyData(client, project) {
  for (const collectionId of ["bookings", "smsJobs"]) {
    const data = await client.request(`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents:runAggregationQuery`, "POST", {
      structuredAggregationQuery: { structuredQuery: { from: [{ collectionId }] }, aggregations: [{ alias: "count", count: {} }] },
    });
    const count = data.find((row) => row.result)?.result.aggregateFields.count.integerValue;
    if (count !== "0") throw new Error("Legacy booking or SMS data exists; refusing retirement cleanup.");
  }
}
async function functionCleanup(client, project, apply, retireUnused) {
  let inventory = await functionInventory(client, project);
  if (apply) verifyScaling(inventory);
  else {
    try { verifyScaling(inventory); }
    catch { console.log(`${project}: existing scaling exceeds the new policy; deploy approved limits before applying cleanup.`); }
  }
  const managed = inventory.services.filter((item) => item.managed);
  const candidates = managed.flatMap(({ service, revisions }) => revisionDeletionCandidates(service, revisions));
  console.log(`${project}: ${candidates.length} inactive untagged revisions; traffic, tags and pending revisions protected.`);
  if (apply) {
    const groups = new Map();
    for (const revision of candidates) {
      const serviceName = revision.name.split("/revisions/")[0];
      if (!groups.has(serviceName)) groups.set(serviceName, []);
      groups.get(serviceName).push(revision);
    }
    const work = [...groups.entries()].sort((left, right) => right[1].length - left[1].length);
    let aborted = false;
    // Independent services can be cleaned together; revisions within each
    // service remain sequential, with a fresh traffic check before every delete.
    for (let start = 0; start < work.length; start += 3) {
      const results = await Promise.allSettled(work.slice(start, start + 3).map(async ([serviceName, revisions]) => {
        let removed = 0;
        try {
          for (const revision of revisions) {
            if (aborted) return;
            if (await deleteInactiveRevision(client, project, revision)) removed++;
          }
          console.log(`${project}: removed ${removed} obsolete revisions from ${basename(serviceName)}.`);
        } catch (error) { aborted = true; throw error; }
      }));
      const failed = results.find((result) => result.status === "rejected");
      if (failed) throw failed.reason;
    }
    // References in deleted revisions must not keep obsolete secrets billable.
    inventory = await functionInventory(client, project);
    verifyScaling(inventory);
  }
  for (const region of inventory.regions) {
    const repository = `projects/${project}/locations/${region}/repositories/gcf-artifacts`;
    const existing = await client.request(`https://artifactregistry.googleapis.com/v1/${repository}`);
    if (apply) await client.request(`https://artifactregistry.googleapis.com/v1/${repository}?updateMask=cleanupPolicies,cleanupPolicyDryRun`, "PATCH", {
      name: repository, cleanupPolicyDryRun: false,
      cleanupPolicies: { ...existing.cleanupPolicies, "firebase-functions-cleanup": { id: "firebase-functions-cleanup", action: "DELETE", condition: { tagState: "ANY", olderThan: "86400s" } } },
    });
  }
  if (retireUnused && project === "silver-cab-sydney-2026") await requireEmptyLegacyData(client, project);
  const secrets = await client.list(`https://secretmanager.googleapis.com/v1/projects/${project}/secrets`, "secrets");
  let destroyed = 0;
  for (const secret of secrets) {
    const name = basename(secret.name);
    const active = PROJECTS[project].secrets.includes(name);
    const retired = (project === "silver-cab-sydney-2026" && LEGACY_SECRET_NAMES.includes(name)) ||
      (project === "silver-texi" && /^SK_TEST_[A-Z0-9_]+$/.test(name));
    // Unknown secret names and consumers are outside automatic cleanup.
    if (!active && !(retireUnused && retired)) continue;
    const versions = await client.list(`https://secretmanager.googleapis.com/v1/${secret.name}/versions`, "versions");
    const references = inventory.references.get(name) ?? new Set();
    const unused = secretVersionDeletionCandidates({ versions, references, active, retireUnused: retireUnused && retired });
    console.log(`${project}: ${active ? name : "verified retired secret (name suppressed)"}: ${unused.length} obsolete versions.`);
    if (apply) for (const version of unused) {
      if (!version.name.startsWith(`projects/${PROJECTS[project].number}/secrets/`) && !version.name.startsWith(`projects/${project}/secrets/`)) throw new Error("Unexpected secret resource scope.");
      // Refresh the full reference inventory before destructive secret changes.
      const latest = await functionInventory(client, project);
      if ((latest.references.get(name) ?? new Set()).has(basename(version.name)) || (latest.references.get(name) ?? new Set()).has("*")) continue;
      await client.request(`https://secretmanager.googleapis.com/v1/${version.name}:destroy`, "POST", {});
      destroyed++;
    }
  }
  console.log(`${project}: ${apply ? destroyed : "dry-run"} secret versions destroyed; newest staged replacements protected.`);
}
export async function main(args = process.argv.slice(2)) {
  const supplied = args.find((arg) => arg.startsWith("--project="))?.slice(10);
  const project = supplied || process.env.GCLOUD_PROJECT;
  requireProject(project);
  if (process.env.FIREBASE_COST_STAGED_ROLLOUT === "1") {
    console.log("Cost cleanup deferred during the approved staged migration; run the final cleanup and verification afterwards.");
    return;
  }
  const apply = args.includes("--apply") && !args.includes("--dry-run");
  const client = new GoogleManagementClient(sessionToken(project));
  console.log(`Cost policy: ${project}; ${apply ? "apply" : "dry-run"}.`);
  if (args.includes("--hosting") || args.includes("--all")) await hostingCleanup(client, project, apply);
  if (args.includes("--functions") || args.includes("--all")) await functionCleanup(client, project, apply, args.includes("--retire-unused"));
  if (!args.some((arg) => ["--hosting", "--functions", "--all"].includes(arg))) throw new Error("Choose --hosting, --functions, or --all.");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => { console.error("Firebase cost cleanup failed safely. Verify API access, current deployment state and cost policy; no credentials are printed."); process.exitCode = 1; });
}
