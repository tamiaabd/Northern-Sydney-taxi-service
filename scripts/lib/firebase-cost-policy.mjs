export const PROJECTS = Object.freeze({
  "silver-texi": { number: "915294689990", secrets: ["GOOGLE_MAPS_SERVER_API_KEY", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "RESEND_API_KEY", "RESEND_API_KEY_AIRPORT_TAXI", "ANALYTICS_RATE_LIMIT_SECRET"] },
  "silver-cab-sydney-2026": { number: "1089624250158", secrets: ["ANALYTICS_RATE_LIMIT_SECRET"] },
});
export const RETIRED_BOOKING_FUNCTIONS = [
  "assignBookingRider", "cancelBooking", "claimNextSmsJob", "createBookingCheckout",
  "createCallBookingWithSms", "createManualSmsJob", "previewBookingPayment", "refundBookingPayment",
  "reportSmsJob", "retryBookingCheckout", "retrySmsJob", "stripeWebhook", "updateBookingStatus",
  "updateBookingTaxi", "updateFareSettings", "verifyPurchaseConversion",
];
export const RETIRED_SCHEDULES = ["analyticsHeartbeat", "analyticsReportCanary", "retryPendingAnalyticsAttribution", "reconcileAnalyticsDaily", "cleanupExpiredAnalytics"];
export const LEGACY_SECRET_NAMES = ["GOOGLE_MAPS_SERVER_API_KEY", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "RESEND_API_KEY"];
export const basename = (name = "") => name.split("/").at(-1);
export function requireProject(project) {
  if (!Object.hasOwn(PROJECTS, project)) throw new Error("Cost cleanup is restricted to the two approved taxi projects.");
  return PROJECTS[project];
}
export function hostingDeletionCandidates(channels, releases, versions) {
  const live = channels.find((channel) => basename(channel.name) === "live");
  if (!live?.release?.version?.name) throw new Error("Cannot identify the current live Hosting version; refusing cleanup.");
  const protectedVersions = new Set(channels.map((channel) => channel.release?.version?.name).filter(Boolean));
  const released = new Set(releases.map((release) => release.version?.name).filter(Boolean));
  return versions.filter((version) => !protectedVersions.has(version.name) &&
    (version.status === "ABANDONED" || (version.status === "FINALIZED" && released.has(version.name))));
}
export function revisionDeletionCandidates(service, revisions) {
  const ready = service.terminalCondition ?? service.conditions?.find((condition) => condition.type === "Ready");
  if (service.reconciling || ready?.type !== "Ready" || ready.state !== "CONDITION_SUCCEEDED") {
    throw new Error("Cloud Run service is not ready; refusing revision cleanup.");
  }
  const protectedNames = new Set([service.latestCreatedRevision, service.latestReadyRevision, service.template?.revision].filter(Boolean).map(basename));
  for (const traffic of [...(service.trafficStatuses ?? []), ...(service.traffic ?? [])]) {
    if ((traffic.percent ?? 0) > 0 || traffic.tag) protectedNames.add(basename(traffic.revision));
  }
  return revisions.filter((revision) => !protectedNames.has(basename(revision.name)) &&
    !revision.reconciling && !(revision.scaling?.minInstanceCount > 0) &&
    revision.conditions?.some((condition) => condition.type === "Ready" && condition.state === "CONDITION_SUCCEEDED"));
}
export function secretVersionDeletionCandidates({ versions, references, active, retireUnused = false }) {
  const surviving = versions.filter((version) => version.state !== "DESTROYED");
  const newest = surviving.reduce((max, version) => Math.max(max, Number(basename(version.name))), 0);
  // Always preserve a newly staged replacement for an active secret.
  return surviving.filter((version) => !references.has(basename(version.name)) &&
    !references.has("*") && !(active && Number(basename(version.name)) === newest) &&
    (active || retireUnused));
}
