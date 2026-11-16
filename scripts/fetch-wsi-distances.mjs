// Measures road distance and weekday drive times from key Sydney places to the
// Western Sydney International Airport terminal, and writes them to
// src/content/seo/wsi-distances.json for /services/western-sydney-airport-taxi.
//
// Run manually (the output is committed, so builds never call Google):
//   node scripts/fetch-wsi-distances.mjs
//
// Uses NEXT_PUBLIC_GOOGLE_MAPS_API_KEY from the environment or .env.local, and the
// Geocoding and Distance Matrix APIs.

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getJson, nextTuesdayAt, readApiKey, suburbCentre } from "./lib/google-maps.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outFile = join(root, "src/content/seo/wsi-distances.json");

// Google's rooftop geocode of "Western Sydney International Airport, 40 Nancy Drive,
// Luddenham NSW 2745" — the same point as AIRPORTS["western-sydney"] in functions/src/airports.ts.
const WSI_TERMINAL = "-33.887206,150.7199018";

// Suburbs are measured from their geocoded centre (checked against the postcode).
// Fixed points are used where a suburb pin would mislead: see fetch-location-distances.mjs.
const ORIGINS = [
  { slug: "penrith", label: "Penrith", suburb: "Penrith NSW 2750" },
  { slug: "st-marys", label: "St Marys station", point: "St Marys station, Station Street, St Marys NSW 2760" },
  { slug: "blacktown", label: "Blacktown", suburb: "Blacktown NSW 2148" },
  { slug: "liverpool", label: "Liverpool", suburb: "Liverpool NSW 2170" },
  { slug: "fairfield", label: "Fairfield", suburb: "Fairfield NSW 2165" },
  { slug: "campbelltown", label: "Campbelltown", suburb: "Campbelltown NSW 2560" },
  { slug: "camden", label: "Camden", suburb: "Camden NSW 2570" },
  { slug: "castle-hill", label: "Castle Hill", suburb: "Castle Hill NSW 2154" },
  { slug: "bankstown", label: "Bankstown", suburb: "Bankstown NSW 2200" },
  { slug: "parramatta", label: "Parramatta station", point: "Parramatta station, Parramatta NSW 2150" },
  { slug: "sydney-cbd", label: "Sydney CBD (Town Hall)", point: "Town Hall station, George Street, Sydney NSW 2000" },
  { slug: "sydney-airport", label: "Sydney Airport T1", point: "T1 International Terminal, Sydney Airport NSW 2020" },
];

async function matrix(key, origins, departureTime) {
  const params = new URLSearchParams({
    origins: origins.join("|"),
    destinations: WSI_TERMINAL,
    departure_time: String(departureTime),
    traffic_model: "best_guess",
    region: "au",
    key,
  });
  const body = await getJson(`https://maps.googleapis.com/maps/api/distancematrix/json?${params}`);
  if (body.status !== "OK") throw new Error(`Distance Matrix: ${body.status} ${body.error_message ?? ""}`);
  return body.rows;
}

const key = readApiKey(root);
const origins = [];
for (const origin of ORIGINS) {
  origins.push(origin.suburb ? await suburbCentre(key, origin.suburb) : origin.point);
}

const offPeak = await matrix(key, origins, nextTuesdayAt(11));
const peak = await matrix(key, origins, nextTuesdayAt(8));
const routes = {};

ORIGINS.forEach((origin, row) => {
  const quiet = offPeak[row].elements[0];
  const busy = peak[row].elements[0];
  if (quiet.status !== "OK" || busy.status !== "OK") {
    throw new Error(`No route ${origin.slug} -> WSI: ${quiet.status}/${busy.status}`);
  }
  routes[origin.slug] = {
    label: origin.label,
    km: Math.round(quiet.distance.value / 100) / 10,
    offPeakMin: Math.round(quiet.duration_in_traffic.value / 60),
    peakMin: Math.round(busy.duration_in_traffic.value / 60),
  };
});

const output = {
  measuredOn: new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date()),
  method:
    "Google Distance Matrix, driving to the Western Sydney International Airport terminal (40 Nancy Drive, Luddenham), " +
    "Tuesday 11am (off-peak) and 8am (peak) Sydney time. Suburbs from their geocoded centre; " +
    "St Marys and Parramatta = their stations; CBD = Town Hall station; Sydney Airport = T1 International.",
  routes,
};

writeFileSync(outFile, `${JSON.stringify(output, null, 2)}\n`);
console.log(`Wrote ${ORIGINS.length} routes to ${outFile}`);
