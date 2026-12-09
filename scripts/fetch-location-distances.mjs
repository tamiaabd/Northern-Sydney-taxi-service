// Measures road distance and weekday drive times from each location page's
// suburb to the key destinations, and writes them to
// src/content/seo/location-distances.json for the location pages to render.
//
// Run manually when a location is added (the output is committed, so builds never
// call Google). Omit --missing to remeasure the full catalogue:
//   node scripts/fetch-location-distances.mjs --missing
//
// Uses NEXT_PUBLIC_GOOGLE_MAPS_API_KEY from the environment or .env.local, and the
// Geocoding and Distance Matrix APIs. Keep ORIGINS in sync with SUBURBS in
// src/content/seo/locations.ts — the locations test fails if an entry is missing.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getJson, nextTuesdayAt, readApiKey, suburbCentre } from "./lib/google-maps.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outFile = join(root, "src/content/seo/location-distances.json");

const expansion = JSON.parse(readFileSync(join(root, "src/content/seo/suburb-expansion.json"), "utf8"));
const expansionOrigins = Object.fromEntries(Object.values(expansion).flat().map(({ slug, name, postcode }) => [
  slug, `${name.replace(/^St /, "Saint ")} NSW ${postcode}`,
]));

const ORIGINS = {
  parramatta: "Parramatta NSW 2150",
  westmead: "Westmead NSW 2145",
  auburn: "Auburn NSW 2144",
  "castle-hill": "Castle Hill NSW 2154",
  "baulkham-hills": "Baulkham Hills NSW 2153",
  kellyville: "Kellyville NSW 2155",
  "rouse-hill": "Rouse Hill NSW 2155",
  "bondi-beach": "Bondi Beach NSW 2026",
  "bondi-junction": "Bondi Junction NSW 2022",
  randwick: "Randwick NSW 2031",
  mascot: "Mascot NSW 2020",
  "sydney-cbd": "Sydney NSW 2000",
  "north-sydney": "North Sydney NSW 2060",
  liverpool: "Liverpool NSW 2170",
  blacktown: "Blacktown NSW 2148",
  penrith: "Penrith NSW 2750",
  campbelltown: "Campbelltown NSW 2560",
  // Batch 2
  granville: "Granville NSW 2142",
  merrylands: "Merrylands NSW 2160",
  lidcombe: "Lidcombe NSW 2141",
  carlingford: "Carlingford NSW 2118",
  "seven-hills": "Seven Hills NSW 2147",
  wentworthville: "Wentworthville NSW 2145",
  "north-parramatta": "North Parramatta NSW 2151",
  "bella-vista": "Bella Vista NSW 2153",
  norwest: "Norwest NSW 2153",
  cherrybrook: "Cherrybrook NSW 2126",
  "pennant-hills": "Pennant Hills NSW 2120",
  dural: "Dural NSW 2158",
  schofields: "Schofields NSW 2762",
  coogee: "Coogee NSW 2034",
  maroubra: "Maroubra NSW 2035",
  paddington: "Paddington NSW 2021",
  "double-bay": "Double Bay NSW 2028",
  kensington: "Kensington NSW 2033",
  "potts-point": "Potts Point NSW 2011",
  bankstown: "Bankstown NSW 2200",
  // Batch 3
  "harris-park": "Harris Park NSW 2150",
  rosehill: "Rosehill NSW 2142",
  guildford: "Guildford NSW 2161",
  clyde: "Clyde NSW 2142",
  "north-rocks": "North Rocks NSW 2151",
  dundas: "Dundas NSW 2117",
  telopea: "Telopea NSW 2117",
  toongabbie: "Toongabbie NSW 2146",
  "winston-hills": "Winston Hills NSW 2153",
  northmead: "Northmead NSW 2152",
  oatlands: "Oatlands NSW 2117",
  rydalmere: "Rydalmere NSW 2116",
  ermington: "Ermington NSW 2115",
  silverwater: "Silverwater NSW 2128",
  glenwood: "Glenwood NSW 2768",
  "beaumont-hills": "Beaumont Hills NSW 2155",
  "box-hill": "Box Hill NSW 2765",
  "the-ponds": "The Ponds NSW 2769",
  "kellyville-ridge": "Kellyville Ridge NSW 2155",
  "north-kellyville": "North Kellyville NSW 2155",
  glenhaven: "Glenhaven NSW 2156",
  kenthurst: "Kenthurst NSW 2156",
  annangrove: "Annangrove NSW 2156",
  arcadia: "Arcadia NSW 2159",
  "west-pennant-hills": "West Pennant Hills NSW 2125",
  beecroft: "Beecroft NSW 2119",
  bondi: "Bondi NSW 2026",
  "bellevue-hill": "Bellevue Hill NSW 2023",
  "rose-bay": "Rose Bay NSW 2029",
  vaucluse: "Vaucluse NSW 2030",
  "watsons-bay": "Watsons Bay NSW 2030",
  "point-piper": "Point Piper NSW 2027",
  woollahra: "Woollahra NSW 2025",
  edgecliff: "Edgecliff NSW 2027",
  "darling-point": "Darling Point NSW 2027",
  "rushcutters-bay": "Rushcutters Bay NSW 2011",
  "elizabeth-bay": "Elizabeth Bay NSW 2011",
  "kings-cross": "Kings Cross NSW 2011",
  clovelly: "Clovelly NSW 2031",
  bronte: "Bronte NSW 2024",
  tamarama: "Tamarama NSW 2026",
  waverley: "Waverley NSW 2024",
  "queens-park": "Queens Park NSW 2022",
  kingsford: "Kingsford NSW 2032",
  rosebery: "Rosebery NSW 2018",
  eastgardens: "Eastgardens NSW 2036",
  pagewood: "Pagewood NSW 2035",
  matraville: "Matraville NSW 2036",
  newtown: "Newtown NSW 2042",
  leichhardt: "Leichhardt NSW 2040",
  balmain: "Balmain NSW 2041",
  marrickville: "Marrickville NSW 2204",
  ashfield: "Ashfield NSW 2131",
  manly: "Manly NSW 2095",
  "dee-why": "Dee Why NSW 2099",
  "frenchs-forest": "Frenchs Forest NSW 2086",
  "mona-vale": "Mona Vale NSW 2103",
  mosman: "Mosman NSW 2088",
  "neutral-bay": "Neutral Bay NSW 2089",
  "crows-nest": "Crows Nest NSW 2065",
  chatswood: "Chatswood NSW 2067",
  gordon: "Gordon NSW 2072",
  pymble: "Pymble NSW 2073",
  wahroonga: "Wahroonga NSW 2076",
  hornsby: "Hornsby NSW 2077",
  redfern: "Redfern NSW 2016",
  zetland: "Zetland NSW 2017",
  alexandria: "Alexandria NSW 2015",
  hurstville: "Hurstville NSW 2220",
  kogarah: "Kogarah NSW 2217",
  rockdale: "Rockdale NSW 2216",
  sutherland: "Sutherland NSW 2232",
  miranda: "Miranda NSW 2228",
  cronulla: "Cronulla NSW 2230",
  ...expansionOrigins,
};

// Fixed points, not suburb names: a generic "Sydney Airport" or "Parramatta NSW 2150"
// resolves to arbitrary pins (the airport pin sits kilometres from any terminal, and
// "Parramatta NSW 2150" has resolved to Harris Park, which shares the postcode).
// Airport figures use whichever terminal is nearer by road.
const DESTINATIONS = {
  airportT1: "T1 International Terminal, Sydney Airport NSW 2020",
  airportT2: "T2 Domestic Terminal, Sydney Airport NSW 2020",
  cbd: "Town Hall station, George Street, Sydney NSW 2000",
  parramatta: "Parramatta station, Parramatta NSW 2150",
};

// The API allows at most 25 origins and 100 elements per request.
const ORIGINS_PER_REQUEST = 20;

async function matrix(key, origins, departureTime) {
  const params = new URLSearchParams({
    origins: origins.join("|"),
    destinations: Object.values(DESTINATIONS).join("|"),
    departure_time: String(departureTime),
    traffic_model: "best_guess",
    region: "au",
    key,
  });
  const body = await getJson(`https://maps.googleapis.com/maps/api/distancematrix/json?${params}`);
  if (body.status !== "OK") throw new Error(`Distance Matrix: ${body.status} ${body.error_message ?? ""}`);
  return body.rows;
}

/** Rows for every origin, in order, fetched in API-sized chunks. */
async function allRows(key, origins, departureTime) {
  const rows = [];
  for (let i = 0; i < origins.length; i += ORIGINS_PER_REQUEST) {
    rows.push(...(await matrix(key, origins.slice(i, i + ORIGINS_PER_REQUEST), departureTime)));
  }
  return rows;
}

const key = readApiKey(root);
const existing = JSON.parse(readFileSync(outFile, "utf8"));
const onlyMissing = process.argv.includes("--missing");
const originSlugs = Object.keys(ORIGINS).filter((slug) => !onlyMissing || !existing.routes[slug]);
if (originSlugs.length === 0) {
  console.log("All locations already have measured routes.");
  process.exit(0);
}
const centres = [];
for (const slug of originSlugs) centres.push(await suburbCentre(key, ORIGINS[slug]));

const offPeak = await allRows(key, centres, nextTuesdayAt(11));
const peak = await allRows(key, centres, nextTuesdayAt(8));
const destinationKeys = Object.keys(DESTINATIONS);
const result = {};

originSlugs.forEach((slug, row) => {
  const figures = {};
  destinationKeys.forEach((dest, col) => {
    const quiet = offPeak[row].elements[col];
    const busy = peak[row].elements[col];
    if (quiet.status !== "OK" || busy.status !== "OK") {
      throw new Error(`No route ${slug} -> ${dest}: ${quiet.status}/${busy.status}`);
    }
    figures[dest] = {
      km: Math.round(quiet.distance.value / 100) / 10,
      offPeakMin: Math.round(quiet.duration_in_traffic.value / 60),
      peakMin: Math.round(busy.duration_in_traffic.value / 60),
    };
  });
  const { airportT1, airportT2, ...rest } = figures;
  result[slug] = { airport: airportT1.km <= airportT2.km ? airportT1 : airportT2, ...rest };
});

const measuredOn = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date());
const output = {
  measuredOn: onlyMissing ? existing.measuredOn : measuredOn,
  method:
    "Google Distance Matrix, driving from each suburb's geocoded centre, Tuesday 11am (off-peak) and 8am (peak) Sydney time. " +
    "Airport = nearer of T1 International and T2 Domestic; CBD = Town Hall station; Parramatta = Parramatta station.",
  ...(onlyMissing && { measuredOnByOrigin: {
    ...existing.measuredOnByOrigin,
    ...Object.fromEntries(originSlugs.map((slug) => [slug, measuredOn])),
  } }),
  routes: onlyMissing ? { ...existing.routes, ...result } : result,
};

writeFileSync(outFile, `${JSON.stringify(output, null, 2)}\n`);
console.log(`Wrote ${originSlugs.length} locations to ${outFile}`);
