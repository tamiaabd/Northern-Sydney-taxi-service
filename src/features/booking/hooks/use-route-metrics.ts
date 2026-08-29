"use client";

import { useEffect, useMemo } from "react";
import { useDrivingRouteMetrics } from "@/features/booking/hooks/use-driving-route-metrics";
import { useBookingStore } from "@/features/booking/store/booking-store";
import type { Location } from "@/features/booking/types/booking";

export interface RouteMetricsState {
  isCalculating: boolean;
  routeError: string | null;
}

/** Keeps the persisted booking draft in sync with the shared Google driving-route calculator. */
export function useRouteMetrics(): RouteMetricsState {
  const pickup = useBookingStore((state) => state.pickup);
  const destination = useBookingStore((state) => state.destination);
  const stops = useBookingStore((state) => state.stops);
  const setRouteMetrics = useBookingStore((state) => state.setRouteMetrics);
  const waypoints = useMemo(
    () =>
      stops
        .map((slot) => slot.location)
        .filter((location): location is Location => location !== null),
    [stops],
  );
  const hasEmptyStop = stops.some((slot) => slot.location === null);
  const metrics = useDrivingRouteMetrics(
    hasEmptyStop ? null : pickup,
    hasEmptyStop ? null : destination,
    waypoints,
  );

  useEffect(() => {
    setRouteMetrics(metrics.distanceMeters, metrics.distanceKm, metrics.durationText);
  }, [metrics.distanceKm, metrics.distanceMeters, metrics.durationText, setRouteMetrics]);

  return {
    isCalculating: metrics.isCalculating,
    routeError: metrics.routeError,
  };
}
