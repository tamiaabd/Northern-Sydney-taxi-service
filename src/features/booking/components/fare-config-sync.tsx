"use client";

import { useEffect } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { getClientDb, isFirebaseConfigured } from "@/lib/firebase";
import { useBookingStore } from "@/features/booking/store/booking-store";
import {
  DEFAULT_FARE_CONFIG,
  FARE_CONFIG_COLLECTION,
  FARE_CONFIG_DOCUMENT_ID,
  normalizeFareConfig,
} from "@/features/booking/lib/fare-config";

// Keeps the booking store's fare multiplier in sync with the admin-controlled
// `settings/fare` document so displayed fares match what the server will charge.
export function FareConfigSync() {
  useEffect(() => {
    if (!isFirebaseConfigured) {
      return;
    }

    const ref = doc(getClientDb(), FARE_CONFIG_COLLECTION, FARE_CONFIG_DOCUMENT_ID);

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
