"use client";

import { useEffect } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { getClientDb, isFirebaseConfigured } from "@/lib/firebase";
import { CURRENT_WEBSITE_ID } from "@/features/websites/current-website";
import { getFareDocumentId } from "@/features/websites/websites";
import { useBookingStore } from "@/features/booking/store/booking-store";
import {
  DEFAULT_FARE_CONFIG,
  FARE_CONFIG_COLLECTION,
  normalizeFareConfig,
} from "@/features/booking/lib/fare-config";

// Keeps distance adjustments, minimums, tolls, and night pricing in sync with
// `settings/fare` so displayed fares match what the server will charge.
export function FareConfigSync() {
  useEffect(() => {
    if (!isFirebaseConfigured) {
      return;
    }

    // Resolved through the registry rather than hardcoded, so this file stays
    // identical across both website repositories. For Northern it resolves to the
    // original "fare" document, so behaviour is unchanged.
    const ref = doc(
      getClientDb(),
      FARE_CONFIG_COLLECTION,
      getFareDocumentId(CURRENT_WEBSITE_ID),
    );

    return onSnapshot(
      ref,
      (snapshot) => {
        const config = snapshot.exists()
          ? normalizeFareConfig(snapshot.data())
          : DEFAULT_FARE_CONFIG;
        useBookingStore.getState().setFareConfig(config);
      },
      () => {
        useBookingStore.getState().setFareConfig(DEFAULT_FARE_CONFIG);
      },
    );
  }, []);

  useEffect(() => {
    // Recheck "Book now" pricing around the Sydney-time boundary and after tab resume.
    const interval = window.setInterval(() => {
      useBookingStore.getState().refreshFare();
    }, 30_000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        useBookingStore.getState().refreshFare();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  return null;
}
