"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { ensureGoogleAdsLoaded } from "@/lib/google-ads";

const PUBLIC_ADS_EVENTS = ["pointerdown", "keydown", "touchstart"] as const;

export function GoogleAdsLoader() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname?.startsWith("/admin")) {
      return;
    }

    let loaded = false;
    let idleHandle: number | null = null;
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

    function loadAds() {
      if (loaded) {
        return;
      }

      loaded = true;
      void ensureGoogleAdsLoaded();
      PUBLIC_ADS_EVENTS.forEach((eventName) => {
        window.removeEventListener(eventName, loadAds);
      });
    }

    PUBLIC_ADS_EVENTS.forEach((eventName) => {
      window.addEventListener(eventName, loadAds, { once: true, passive: true });
    });

    if ("requestIdleCallback" in window) {
      idleHandle = window.requestIdleCallback(loadAds);
    } else {
      timeoutHandle = globalThis.setTimeout(loadAds, 2500);
    }

    return () => {
      PUBLIC_ADS_EVENTS.forEach((eventName) => {
        window.removeEventListener(eventName, loadAds);
      });

      if (idleHandle !== null && "cancelIdleCallback" in window) {
        window.cancelIdleCallback(idleHandle);
      }

      if (timeoutHandle !== null) {
        globalThis.clearTimeout(timeoutHandle);
      }
    };
  }, [pathname]);

  return null;
}
