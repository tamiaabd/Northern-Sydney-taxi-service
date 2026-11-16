import { randomUUID } from "node:crypto";

export type MaintenanceTaskName = "heartbeat" | "attribution" | "report" | "reconciliation" | "cleanup";
export interface MaintenanceTask { name: MaintenanceTaskName; key: string }
export type DailyMaintenanceState = Partial<Record<"reconciliation" | "cleanup", { completedKey?: string; periodKey?: string }>>;
export interface MaintenanceLeaseStore {
  dailyState?(): Promise<DailyMaintenanceState>;
  claim(task: MaintenanceTask, owner: string, now: Date): Promise<boolean>;
  complete(task: MaintenanceTask, owner: string): Promise<void>;
  fail(task: MaintenanceTask, owner: string): Promise<void>;
}
export type MaintenanceActions = Record<MaintenanceTaskName, (task: MaintenanceTask) => Promise<void>>;

export function dueMaintenanceTasks(now: Date, previous: DailyMaintenanceState = {}): MaintenanceTask[] {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const part = (name: string) => parts.find((value) => value.type === name)!.value;
  const date = `${part("year")}-${part("month")}-${part("day")}`;
  const minute = Number(part("hour")) * 60 + Number(part("minute"));
  const tick = new Date(Math.floor(now.getTime() / 900_000) * 900_000).toISOString();
  const hour = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000).toISOString();
  const tasks: MaintenanceTask[] = [
    { name: "heartbeat", key: tick }, { name: "attribution", key: tick },
    { name: "report", key: hour },
  ];
  const shift = (key: string, days: number) => new Date(Date.parse(`${key}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  const valid = (key: string | undefined) => key && /^\d{4}-\d{2}-\d{2}$/.test(key) && Number.isFinite(Date.parse(`${key}T00:00:00Z`)) ? key : undefined;
  for (const [name, after] of [["reconciliation", 195], ["cleanup", 255]] as const) {
    const latestDue = minute >= after ? date : shift(date, -1);
    const state = previous[name];
    const completed = valid(state?.completedKey);
    const pending = valid(state?.periodKey);
    let key = completed && completed < latestDue ? shift(completed, 1) : pending && (!completed || pending > completed) ? pending : minute >= after ? date : undefined;
    // Recover missed days in order, bounded by the existing analytics retention.
    if (key && key < shift(latestDue, -89)) key = shift(latestDue, -89);
    if (key && key <= latestDue) tasks.push({ name, key });
  }
  return tasks;
}

// A task failure does not suppress heartbeat, retries, or other maintenance.
export async function runMaintenanceCycle(
  now: Date, leases: MaintenanceLeaseStore, actions: MaintenanceActions,
  onError: (task: MaintenanceTask, error: unknown) => void,
) {
  let dailyState: DailyMaintenanceState = {};
  let dailyStateReady = true;
  try { dailyState = await leases.dailyState?.() ?? {}; }
  catch (error) { dailyStateReady = false; onError({ name: "reconciliation", key: "state-read" }, error); }
  for (const task of dueMaintenanceTasks(now, dailyState)) {
    if (!dailyStateReady && (task.name === "reconciliation" || task.name === "cleanup")) continue;
    const owner = randomUUID();
    try {
      if (!await leases.claim(task, owner, now)) continue;
      try {
        await actions[task.name](task);
        await leases.complete(task, owner);
      } catch (error) {
        await leases.fail(task, owner);
        throw error;
      }
    } catch (error) { onError(task, error); }
  }
}
