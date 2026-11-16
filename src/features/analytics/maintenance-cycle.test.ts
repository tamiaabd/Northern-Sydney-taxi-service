import { describe, expect, it } from "vitest";
import { dueMaintenanceTasks, runMaintenanceCycle, type MaintenanceActions, type MaintenanceLeaseStore, type MaintenanceTask } from "../../../functions/src/maintenance-cycle";

class Leases implements MaintenanceLeaseStore {
  records = new Map<string, { key: string; owner: string; until: number; complete: boolean }>();
  async claim(task: MaintenanceTask, owner: string, now: Date) {
    const record = this.records.get(task.name);
    if (record && ((record.complete && record.key >= task.key) || record.until > now.getTime())) return false;
    this.records.set(task.name, { key: task.key, owner, until: now.getTime() + 720_000, complete: false });
    return true;
  }
  async complete(task: MaintenanceTask, owner: string) {
    const record = this.records.get(task.name)!;
    if (record.owner === owner) { record.complete = true; record.until = 0; }
  }
  async fail(task: MaintenanceTask, owner: string) {
    const record = this.records.get(task.name)!;
    if (record.owner === owner) record.until = 0;
  }
}
function actionsFor(run: (name: MaintenanceTask["name"]) => Promise<void>): MaintenanceActions {
  return {
    heartbeat: () => run("heartbeat"), attribution: () => run("attribution"),
    report: () => run("report"), reconciliation: () => run("reconciliation"),
    cleanup: () => run("cleanup"),
  };
}
describe("consolidated analytics maintenance", () => {
  it("retries a failed daily period after midnight and catches missed days in order", () => {
    const now = new Date("2026-10-07T13:15:00Z"); // October 8, 00:15 Sydney
    const tasks = dueMaintenanceTasks(now, {
      reconciliation: { periodKey: "2026-10-07", completedKey: "2026-10-06" },
      cleanup: { completedKey: "2026-10-05", periodKey: "2026-10-05" },
    });
    expect(tasks.find((task) => task.name === "reconciliation")?.key).toBe("2026-10-07");
    expect(tasks.find((task) => task.name === "cleanup")?.key).toBe("2026-10-06");
    const bounded = dueMaintenanceTasks(now, { cleanup: { completedKey: "2020-01-01" } });
    expect(bounded.find((task) => task.name === "cleanup")?.key).toBe("2026-07-10");
  });
  it("does not overwrite daily progress when its state read fails", async () => {
    const leases = new Leases();
    const broken = { ...leases, claim: leases.claim.bind(leases), complete: leases.complete.bind(leases), fail: leases.fail.bind(leases), dailyState: async () => { throw new Error("state unavailable"); } };
    const ran: string[] = [];
    const actions = actionsFor(async (name) => { ran.push(name); });
    await runMaintenanceCycle(new Date("2026-10-07T18:30:00Z"), broken, actions, () => {});
    expect(ran).toEqual(["heartbeat", "attribution", "report"]);
  });
  it("preserves daily Sydney boundaries through daylight-saving changes", () => {
    expect(dueMaintenanceTasks(new Date("2026-10-03T16:14:00Z")).map((task) => task.name)).not.toContain("reconciliation");
    expect(dueMaintenanceTasks(new Date("2026-10-03T16:15:00Z")).map((task) => task.name)).toContain("reconciliation");
    expect(dueMaintenanceTasks(new Date("2026-10-03T17:15:00Z")).map((task) => task.name)).toContain("cleanup");
    expect(dueMaintenanceTasks(new Date("2026-04-04T17:15:00Z")).find((task) => task.name === "reconciliation")?.key).toBe("2026-04-05");
  });
  it("distinguishes repeated Sydney hours while keeping daily work once per date", () => {
    const before = dueMaintenanceTasks(new Date("2026-04-04T15:30:00Z"));
    const after = dueMaintenanceTasks(new Date("2026-04-04T16:30:00Z"));
    expect(before.find((task) => task.name === "report")?.key).not.toBe(after.find((task) => task.name === "report")?.key);
  });
  it("deduplicates retries and overlapping invocations, but retries a failed task independently", async () => {
    const leases = new Leases();
    const counts = { heartbeat: 0, attribution: 0, report: 0, reconciliation: 0, cleanup: 0 };
    const actions = actionsFor(async (name) => {
      counts[name]++;
      if (name === "attribution" && counts.attribution === 1) throw new Error("offline");
    });
    const failures: string[] = [];
    const now = new Date("2026-10-07T18:30:00Z");
    await Promise.all([runMaintenanceCycle(now, leases, actions, (task) => failures.push(task.name)), runMaintenanceCycle(now, leases, actions, (task) => failures.push(task.name))]);
    await runMaintenanceCycle(now, leases, actions, (task) => failures.push(task.name));
    expect(counts).toEqual({ heartbeat: 1, attribution: 2, report: 1, reconciliation: 1, cleanup: 1 });
    expect(failures).toEqual(["attribution"]);
    await runMaintenanceCycle(new Date(now.getTime() + 900_000), leases, actions, () => {});
    expect(counts.heartbeat).toBe(2);
    expect(counts.report).toBe(1);
    expect(counts.cleanup).toBe(1);
  });
  it("recovers after an abandoned lease expires", async () => {
    const leases = new Leases();
    const now = new Date("2026-10-07T18:30:00Z");
    const task = dueMaintenanceTasks(now)[0];
    expect(await leases.claim(task, "lost-worker", now)).toBe(true);
    expect(await leases.claim(task, "replacement", new Date(now.getTime() + 60_000))).toBe(false);
    expect(await leases.claim(task, "replacement", new Date(now.getTime() + 720_001))).toBe(true);
    await leases.complete(task, "lost-worker");
    expect(leases.records.get(task.name)?.complete).toBe(false);
  });
});
