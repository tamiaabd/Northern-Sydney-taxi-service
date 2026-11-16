"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import {
  MEASUREMENT_CONSENT_CHANGE_EVENT,
  getMeasurementConsentSnapshot,
  setMeasurementConsent,
} from "@/lib/google-ads";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(MEASUREMENT_CONSENT_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(MEASUREMENT_CONSENT_CHANGE_EVENT, callback);
  };
}

export function ConsentBanner() {
  const consent = useSyncExternalStore(subscribe, getMeasurementConsentSnapshot, () => "pending");
  const [managing, setManaging] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [advertising, setAdvertising] = useState(false);

  if (consent !== "none") return null;

  function choose(nextAnalytics: boolean, nextAdvertising: boolean) {
    setMeasurementConsent(nextAnalytics, nextAdvertising);
  }

  function handleAnalyticsChange(enabled: boolean) {
    setAnalytics(enabled);
    if (!enabled) setAdvertising(false);
  }

  function handleAdvertisingChange(enabled: boolean) {
    setAdvertising(enabled);
    if (enabled) setAnalytics(true);
  }

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="measurement-consent-title"
      className="consent-panel fixed inset-x-0 bottom-0 z-[100] border-t border-slate-200 bg-white/[0.98] px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(15,23,42,0.12)] backdrop-blur sm:px-6"
    >
      <div className="mx-auto max-w-4xl">
        <h2 id="measurement-consent-title" className="font-bold text-navy">
          Your privacy choices
        </h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">
          Necessary storage keeps booking features working. With your permission, we also use
          privacy-limited website analytics and Google advertising measurement. Rejecting optional
          measurement does not affect booking. Google Advanced Consent Mode may send limited
          cookieless signals while advertising storage is denied. Read our{" "}
          <Link href="/cookie-policy" className="font-semibold text-navy underline underline-offset-4">
            Cookie policy
          </Link>{" "}
          and{" "}
          <Link href="/privacy-policy" className="font-semibold text-navy underline underline-offset-4">
            Privacy policy
          </Link>
          .
        </p>

        {managing && (
          <div className="mt-4 grid gap-3 rounded-md border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
            <ConsentChoice label="Necessary" description="Booking, security, and saved choices." checked disabled onChange={() => {}} />
            <ConsentChoice
              label="Website analytics"
              description="Pseudonymous visits and booking-funnel activity for 90 days."
              checked={analytics}
              onChange={handleAnalyticsChange}
            />
            <ConsentChoice
              label="Advertising measurement"
              description="Google Ads measurement. This also enables website analytics."
              checked={advertising}
              onChange={handleAdvertisingChange}
            />
          </div>
        )}

        <div className="mt-4 flex flex-wrap gap-2 sm:justify-end">
          <button
            type="button"
            onClick={() => choose(false, false)}
            className="inline-flex h-11 items-center justify-center rounded-md border border-slate-200 bg-white px-4 text-sm font-semibold text-navy transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
          >
            Reject optional
          </button>
          <button
            type="button"
            onClick={() => setManaging((value) => !value)}
            aria-expanded={managing}
            className="inline-flex h-11 items-center justify-center rounded-md border border-navy px-4 text-sm font-semibold text-navy transition hover:bg-navy/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
          >
            {managing ? "Hide choices" : "Manage choices"}
          </button>
          {managing && (
            <button
              type="button"
              onClick={() => choose(analytics, advertising)}
              className="inline-flex h-11 items-center justify-center rounded-md bg-navy px-4 text-sm font-bold text-white transition hover:bg-[#073B70] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
            >
              Save choices
            </button>
          )}
          <button
            type="button"
            onClick={() => choose(true, true)}
            className="inline-flex h-11 items-center justify-center rounded-md bg-navy px-4 text-sm font-bold text-white transition hover:bg-[#073B70] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
          >
            Accept all
          </button>
        </div>
      </div>
    </div>
  );
}

interface ConsentChoiceProps {
  checked: boolean;
  description: string;
  disabled?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}

function ConsentChoice({ checked, description, disabled = false, label, onChange }: ConsentChoiceProps) {
  return (
    <label className="flex min-h-24 gap-3 rounded-md border border-slate-200 bg-white p-3">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 h-5 w-5 accent-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
      />
      <span>
        <span className="block text-sm font-bold text-navy">{label}</span>
        <span className="mt-1 block text-xs leading-5 text-slate-500">{description}</span>
      </span>
    </label>
  );
}
