// Google Maps helpers shared by the distance scripts (fetch-location-distances.mjs,
// fetch-wsi-distances.mjs). Scripts are run by hand; their output is committed.

import { readFileSync } from "node:fs";
import { join } from "node:path";

export function readApiKey(root) {
  if (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY) {
    return process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  }
  const env = readFileSync(join(root, ".env.local"), "utf8");
  const match = env.match(/^NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=(.+)$/m);
  if (!match) throw new Error("NEXT_PUBLIC_GOOGLE_MAPS_API_KEY not found");
  return match[1].trim().replace(/^"|"$/g, "");
}

/** Epoch seconds for the next Tuesday at `hour`:00 Sydney time (DST-aware). */
export function nextTuesdayAt(hour) {
  const now = new Date();
  const daysAhead = ((2 - now.getUTCDay() + 7) % 7) || 7;
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysAhead));
  const sydneyHour = (ms) =>
    Number(
      new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", hour: "numeric", hourCycle: "h23" }).format(ms),
    );
  // Sydney is UTC+10 or UTC+11; try both and keep the one that lands on `hour`.
  for (const offset of [10, 11]) {
    const ms = day.getTime() + (hour - offset) * 3600_000;
    if (sydneyHour(ms) === hour) return Math.floor(ms / 1000);
  }
  throw new Error("Could not resolve Sydney local time");
}

export async function getJson(url) {
  const res = await fetch(url);
  return res.json();
}

/**
 * "lat,lng" of the suburb's centre. Adding the postcode to the lookup makes Google return
 * the postcode area instead ("Parramatta 2150" comes back as Harris Park), so the lookup
 * uses the suburb name and the postcode is checked afterwards to rule out same-named
 * places elsewhere in NSW. Anything that doesn't match stops the script.
 */
export async function suburbCentre(key, query) {
  const [, name, postcode] = query.match(/^(.*) NSW (\d{4})$/);
  const attempts = [
    { components: `locality:${name}|administrative_area:NSW|country:AU` },
    { address: `${name}, NSW ${postcode}`, components: "country:AU" },
  ];
  for (const attempt of attempts) {
    const body = await getJson(
      `https://maps.googleapis.com/maps/api/geocode/json?${new URLSearchParams({ ...attempt, key })}`,
    );
    const match = (body.results ?? []).find((result) => {
      const parts = result.address_components;
      const named = parts.some(
        (part) =>
          part.long_name.toLowerCase() === name.toLowerCase() &&
          part.types.some((type) => ["locality", "neighborhood", "sublocality", "colloquial_area"].includes(type)),
      );
      const code = parts.find((part) => part.types.includes("postal_code"))?.long_name;
      return named && (!code || code === postcode);
    });
    if (match) {
      const { lat, lng } = match.geometry.location;
      return `${lat},${lng}`;
    }
  }
  throw new Error(`Could not geocode ${query} to a place named ${name} with postcode ${postcode}`);
}
