"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { loadGoogleMapsLibraries } from "@/features/booking/lib/google-maps";
import type { Location } from "@/features/booking/types/booking";

export const ROUTE_ERROR_MESSAGE =
  "We could not calculate this route automatically. Please check the address or call us to confirm your fare.";

const EMPTY_WAYPOINTS: Location[] = [];

interface RouteResult {
  key: string;
  distanceMeters: number;
  distanceKm: number;
  durationText: string | null;
}

interface RouteError {
  key: string;
  message: string;
}

export interface DrivingRouteMetricsState {
  distanceMeters: number | null;
  distanceKm: number | null;
  durationText: string | null;
  isCalculating: boolean;
  routeError: string | null;
}

function getRouteKey(
  pickup: Location | null,
  waypoints: Location[],
  destination: Location | null,
) {
  if (!pickup || !destination) {
    return "";
  }

  return [pickup.id, ...waypoints.map((waypoint) => waypoint.id), destination.id].join("|");
}

// Google returns durations per leg, so combine them into one route-level label.
export function formatRouteDuration(totalSeconds: number): string | null {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return null;
  }

  const totalMinutes = Math.round(totalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours <= 0) {
    return `${minutes} min${minutes === 1 ? "" : "s"}`;
  }

  if (minutes === 0) {
    return `${hours} hr${hours === 1 ? "" : "s"}`;
  }

  return `${hours} hr${hours === 1 ? "" : "s"} ${minutes} min${minutes === 1 ? "" : "s"}`;
}

export function useDrivingRouteMetrics(
  pickup: Location | null,
  destination: Location | null,
  waypoints: Location[] = EMPTY_WAYPOINTS,
): DrivingRouteMetricsState {
  const routeRequestRef = useRef("");
  const [result, setResult] = useState<RouteResult | null>(null);
  const [error, setError] = useState<RouteError | null>(null);
  const routeKey = useMemo(
    () => getRouteKey(pickup, waypoints, destination),
    [destination, pickup, waypoints],
  );

  useEffect(() => {
    if (!pickup || !destination) {
      routeRequestRef.current = "";
      return;
    }

    let cancelled = false;
    routeRequestRef.current = routeKey;
    const routePickup = pickup;
    const routeDestination = destination;
    const routeWaypoints = [...waypoints];

    async function calculateRoute() {
      try {
        const loaded = await loadGoogleMapsLibraries(["routes"]);

        if (cancelled || routeRequestRef.current !== routeKey) {
          return;
        }

        if (!loaded) {
          setError({ key: routeKey, message: ROUTE_ERROR_MESSAGE });
          return;
        }

        const directionsService = new google.maps.DirectionsService();
        directionsService.route(
          {
            origin: { lat: routePickup.lat, lng: routePickup.lng },
            destination: { lat: routeDestination.lat, lng: routeDestination.lng },
            waypoints: routeWaypoints.map((location) => ({
              location: { lat: location.lat, lng: location.lng },
              stopover: true,
            })),
            travelMode: google.maps.TravelMode.DRIVING,
          },
          (directionsResult, status) => {
            if (cancelled || routeRequestRef.current !== routeKey) {
              return;
            }

            const legs =
              status === google.maps.DirectionsStatus.OK && directionsResult
                ? directionsResult.routes[0]?.legs ?? []
                : [];
            const expectedLegs = routeWaypoints.length + 1;
            const hasAllLegs =
              legs.length === expectedLegs &&
              legs.every((leg) => typeof leg.distance?.value === "number");

            if (!hasAllLegs) {
              setError({ key: routeKey, message: ROUTE_ERROR_MESSAGE });
              return;
            }

            const totalMeters = legs.reduce((sum, leg) => sum + (leg.distance?.value ?? 0), 0);
            const totalSeconds = legs.reduce((sum, leg) => sum + (leg.duration?.value ?? 0), 0);

            if (totalMeters <= 0) {
              setError({ key: routeKey, message: ROUTE_ERROR_MESSAGE });
              return;
            }

            setResult({
              key: routeKey,
              distanceMeters: totalMeters,
              distanceKm: totalMeters / 1000,
              durationText: formatRouteDuration(totalSeconds),
            });
            setError(null);
          },
        );
      } catch {
        if (!cancelled && routeRequestRef.current === routeKey) {
          setError({ key: routeKey, message: ROUTE_ERROR_MESSAGE });
        }
      }
    }

    void calculateRoute();

    return () => {
      cancelled = true;
    };
  }, [destination, pickup, routeKey, waypoints]);

  if (!routeKey) {
    return {
      distanceMeters: null,
      distanceKm: null,
      durationText: null,
      isCalculating: false,
      routeError: null,
    };
  }

  const currentResult = result?.key === routeKey ? result : null;
  const routeError = error?.key === routeKey ? error.message : null;

  return {
    distanceMeters: currentResult?.distanceMeters ?? null,
    distanceKm: currentResult?.distanceKm ?? null,
    durationText: currentResult?.durationText ?? null,
    isCalculating: !currentResult && !routeError,
    routeError,
  };
}
