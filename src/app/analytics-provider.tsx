"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import {
  MEASUREMENT_CONSENT_CHANGE_EVENT,
  getMeasurementConsentSnapshot,
} from "@/lib/google-ads";
import {
  clearAnalyticsClientState,
  flushAnalyticsQueue,
  trackWebsiteVisit,
} from "@/features/analytics/client";
import { initializeClientAppCheck } from "@/lib/firebase";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(MEASUREMENT_CONSENT_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(MEASUREMENT_CONSENT_CHANGE_EVENT, callback);
  };
}

export function AnalyticsProvider() {
  const pathname = usePathname();
  const consent = useSyncExternalStore(subscribe, getMeasurementConsentSnapshot, () => "pending");

  useEffect(() => {
    if (pathname?.startsWith("/admin")) return;
    if (consent === "analytics" || consent === "all") {
      initializeClientAppCheck();
      trackWebsiteVisit();
      void flushAnalyticsQueue();
      return;
    }
    clearAnalyticsClientState();
  }, [consent, pathname]);

  return null;
}
