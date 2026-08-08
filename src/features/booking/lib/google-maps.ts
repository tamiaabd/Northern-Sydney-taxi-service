"use client";

let configured = false;
let configurePromise: Promise<boolean> | null = null;

type GoogleMapsLibrary = "maps" | "places" | "routes" | "geocoding";

export const GOOGLE_MAPS_ENV_VAR = "NEXT_PUBLIC_GOOGLE_MAPS_API_KEY";

export const REQUIRED_GOOGLE_APIS = [
  "Maps JavaScript API",
  "Places API",
  "Directions API",
  "Geocoding API",
];

export function hasGoogleMapsKey() {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim();
  return Boolean(key && !key.includes("your_google_maps_key_here"));
}

export function ensureGoogleMapsConfigured() {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  if (!hasGoogleMapsKey() || !key) {
    return false;
  }

  if (!configured) {
    void configureGoogleMaps();
  }

  return true;
}

async function configureGoogleMaps() {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  if (!hasGoogleMapsKey() || !key) {
    return false;
  }

  if (configured) {
    return true;
  }

  if (!configurePromise) {
    configurePromise = import("@googlemaps/js-api-loader")
      .then(({ setOptions }) => {
        setOptions({
          key,
          v: "weekly",
          region: "AU",
          language: "en-AU",
        });
        configured = true;
        return true;
      })
      .catch(() => {
        configurePromise = null;
        return false;
      });
  }

  return configurePromise;
}

export async function loadGoogleMapsLibrary(library: GoogleMapsLibrary) {
  const isConfigured = await configureGoogleMaps();

  if (!isConfigured) {
    return false;
  }

  const { importLibrary } = await import("@googlemaps/js-api-loader");
  await importLibrary(library);

  return true;
}

export async function loadGoogleMapsLibraries(libraries: GoogleMapsLibrary[]) {
  const isConfigured = await configureGoogleMaps();

  if (!isConfigured) {
    return false;
  }

  const { importLibrary } = await import("@googlemaps/js-api-loader");
  await Promise.all(libraries.map((library) => importLibrary(library)));

  return true;
}
