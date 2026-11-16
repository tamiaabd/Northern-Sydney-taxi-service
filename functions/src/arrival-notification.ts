import { getWebsiteConfig, type WebsiteId } from "./websites.js";

export function bookingTrackingUrl(websiteId: WebsiteId, bookingId: string) {
  return `https://${getWebsiteConfig(websiteId).domain}/booking-thanks#booking=${encodeURIComponent(bookingId)}`;
}

export function arrivalText(arrivalAtMs: number | null, nowMs: number) {
  if (arrivalAtMs === null) return "Waiting for an arrival estimate.";
  const time = new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  }).format(new Date(arrivalAtMs));
  const minutes = Math.max(0, Math.ceil((arrivalAtMs - nowMs) / 60_000));
  return minutes > 0
    ? `Your driver is approximately ${minutes} ${minutes === 1 ? "minute" : "minutes"} away. Estimated arrival: ${time} (Sydney time).`
    : `The estimated arrival time (${time}, Sydney time) has been reached. Contact dispatch if your taxi hasn't arrived.`;
}

export function trackingNotification(input: {
  websiteId: WebsiteId; bookingId: string; displayId: string;
  arrivalAtMs: number | null; nowMs: number; contactSaved: boolean;
}) {
  return [
    `${getWebsiteConfig(input.websiteId).label} - booking ${input.displayId}`,
    ...(input.contactSaved ? ["Your contact details are saved for booking updates."] : []),
    arrivalText(input.arrivalAtMs, input.nowMs),
    `Track your ride: ${bookingTrackingUrl(input.websiteId, input.bookingId)}`,
  ].join("\n");
}
