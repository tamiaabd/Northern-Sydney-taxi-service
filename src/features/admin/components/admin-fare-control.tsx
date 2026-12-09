"use client";

import { Save, SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { getClientDb, getClientFunctions, isFirebaseConfigured } from "@/lib/firebase";
import {
  DEFAULT_FARE_CONFIG,
  EVENING_SURCHARGE_PERCENT_STEP,
  FARE_CONFIG_COLLECTION,
  FARE_MULTIPLIER_STEP,
  type FareConfig,
  isValidFareTime,
  MAX_AIRPORT_PICKUP_TOLL,
  MAX_EVENING_SURCHARGE_PERCENT,
  MAX_FARE_MULTIPLIER,
  MAX_MINIMUM_FARE,
  MAX_ONLINE_PAYMENT_SURCHARGE_PERCENT,
  MIN_AIRPORT_PICKUP_TOLL,
  MIN_EVENING_SURCHARGE_PERCENT,
  MIN_FARE_MULTIPLIER,
  MIN_MINIMUM_FARE,
  MIN_ONLINE_PAYMENT_SURCHARGE_PERCENT,
  ONLINE_PAYMENT_SURCHARGE_PERCENT_STEP,
  normalizeAirportPickupToll,
  normalizeEveningSurchargePercent,
  normalizeFareConfig,
  normalizeFareMultiplier,
  normalizeMinimumFare,
  normalizeOnlinePaymentSurchargePercent,
} from "@/features/booking/lib/fare-config";
import {
  WEBSITE_IDS,
  WEBSITES,
  getFareDocumentId,
  type WebsiteId,
} from "@/features/websites/websites";

const SAVED_MESSAGE_TIMEOUT = 2200;

/** Fare settings the admin saves, plus the website they belong to. */
type FareConfigUpdate = FareConfig & { websiteId: WebsiteId };
function formatPercent(multiplier: number) {
  const percent = Math.round((multiplier - 1) * 100);
  if (percent === 0) {
    return "no change";
  }
  return `${percent > 0 ? "+" : ""}${percent}%`;
}

function configsMatch(first: FareConfig, second: FareConfig) {
  return (
    Math.abs(first.under12FareMultiplier - second.under12FareMultiplier) < 0.001 &&
    Math.abs(first.over20FareMultiplier - second.over20FareMultiplier) < 0.001 &&
    Math.abs(first.over35FareMultiplier - second.over35FareMultiplier) < 0.001 &&
    Math.abs(first.over60FareMultiplier - second.over60FareMultiplier) < 0.001 &&
    Math.abs(first.standardMinimumFare - second.standardMinimumFare) < 0.001 &&
    Math.abs(first.airportPickupMinimumFare - second.airportPickupMinimumFare) < 0.001 &&
    Math.abs(first.airportDropoffMinimumFare - second.airportDropoffMinimumFare) < 0.001 &&
    first.eveningPricingEnabled === second.eveningPricingEnabled &&
    first.eveningSurchargePercent === second.eveningSurchargePercent &&
    first.eveningStartTime === second.eveningStartTime &&
    first.eveningEndTime === second.eveningEndTime &&
    Math.abs(first.airportPickupToll - second.airportPickupToll) < 0.001 &&
    first.onlinePaymentSurchargeEnabled === second.onlinePaymentSurchargeEnabled &&
    Math.abs(first.onlinePaymentSurchargePercent - second.onlinePaymentSurchargePercent) < 0.001
  );
}

function getValidationError(config: FareConfig) {
  if (!config.eveningPricingEnabled) {
    return null;
  }

  if (!isValidFareTime(config.eveningStartTime) || !isValidFareTime(config.eveningEndTime)) {
    return "Enter valid start and end times.";
  }

  if (config.eveningStartTime === config.eveningEndTime) {
    return "Night pricing start and end times must be different.";
  }

  return null;
}

export function AdminFareControl() {
  const [websiteId, setWebsiteId] = useState<WebsiteId>("northern_silver_taxi");
  const [savedConfig, setSavedConfig] = useState<FareConfig>(DEFAULT_FARE_CONFIG);
  const [draft, setDraft] = useState<FareConfig>(DEFAULT_FARE_CONFIG);
  // Derived rather than a separate flag: the panel is loading whenever the
  // document on screen is not yet the one for the selected website.
  const [loadedWebsiteId, setLoadedWebsiteId] = useState<WebsiteId | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isDirtyRef = useRef(false);
  // Read inside the save handler to detect the operator switching websites while
  // a save is in flight.
  const websiteIdRef = useRef(websiteId);

  useEffect(() => {
    websiteIdRef.current = websiteId;
  }, [websiteId]);

  // Each website owns a separate settings document, so switching resubscribes
  // rather than filtering. Prices for one website are never derived from another.
  useEffect(() => {
    if (!isFirebaseConfigured) {
      return;
    }

    const ref = doc(getClientDb(), FARE_CONFIG_COLLECTION, getFareDocumentId(websiteId));

    return onSnapshot(
      ref,
      (snapshot) => {
        const config = snapshot.exists()
          ? normalizeFareConfig(snapshot.data())
          : DEFAULT_FARE_CONFIG;
        setLoadedWebsiteId(websiteId);
        setSavedConfig(config);
        if (!isDirtyRef.current) {
          setDraft(config);
        }
      },
      (snapshotError) => {
        setLoadedWebsiteId(websiteId);
        setError(snapshotError.message);
      },
    );
  }, [websiteId]);

  function handleSelectWebsite(nextWebsiteId: WebsiteId) {
    if (nextWebsiteId === websiteId || isSaving) {
      return;
    }

    // Switching discards the draft, so make that explicit rather than losing
    // edits the operator believed were still pending.
    if (
      isDirtyRef.current &&
      !window.confirm(
        `Discard your unsaved ${WEBSITES[websiteId].label} fare changes and switch to ${WEBSITES[nextWebsiteId].label}?`,
      )
    ) {
      return;
    }

    isDirtyRef.current = false;
    setSaveMessage(null);
    setError(null);
    setSavedConfig(DEFAULT_FARE_CONFIG);
    setDraft(DEFAULT_FARE_CONFIG);
    setLoadedWebsiteId(null);
    setWebsiteId(nextWebsiteId);
  }

  function updateDraft(updates: Partial<FareConfig>) {
    isDirtyRef.current = true;
    setDraft((current) => ({ ...current, ...updates }));
    setSaveMessage(null);
    setError(null);
  }

  async function handleMakeDefault() {
    if (isSaving || !isFirebaseConfigured) {
      return;
    }

    const validationError = getValidationError(draft);
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSaving(true);
    setSaveMessage(null);
    setError(null);

    // Pin the target so a mid-save website switch cannot make this save look like
    // it applied to whatever is on screen when it returns.
    const targetWebsiteId = websiteId;

    try {
      const updateFareSettings = httpsCallable<FareConfigUpdate, FareConfigUpdate>(
        getClientFunctions(),
        "updateFareSettings",
      );
      const result = await updateFareSettings({ ...draft, websiteId: targetWebsiteId });
      const saved = normalizeFareConfig(result.data as unknown as Record<string, unknown>);

      if (result.data?.websiteId !== targetWebsiteId) {
        // The backend reported writing a different website than we asked for.
        // Never show success for that.
        setError(
          "The server confirmed a different website. Your changes were not applied — reload and try again.",
        );
        return;
      }

      if (websiteIdRef.current !== targetWebsiteId) {
        setSaveMessage(`${WEBSITES[targetWebsiteId].label} fares saved`);
        window.setTimeout(() => setSaveMessage(null), SAVED_MESSAGE_TIMEOUT);
        return;
      }

      isDirtyRef.current = false;
      setSavedConfig(saved);
      setDraft(saved);
      setSaveMessage(`${WEBSITES[targetWebsiteId].label} fare settings updated`);
      window.setTimeout(() => setSaveMessage(null), SAVED_MESSAGE_TIMEOUT);
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "Unable to update the fare settings.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  // Without Firebase there is nothing to wait for, so it is not "loading".
  const isLoading = isFirebaseConfigured && loadedWebsiteId !== websiteId;
  const validationError = getValidationError(draft);
  const hasUnsavedChange = !configsMatch(draft, savedConfig);
  const multiplierControls = [
    { key: "under12FareMultiplier" as const, label: "Under 12 km", detail: "0-11,999 metres" },
    { key: "over20FareMultiplier" as const, label: "Over 20 km to 35 km", detail: "20,001-35,000 metres" },
    { key: "over35FareMultiplier" as const, label: "Over 35 km to 60 km", detail: "35,001-60,000 metres" },
    { key: "over60FareMultiplier" as const, label: "Over 60 km", detail: "60,001 metres and above" },
  ];

  return (
    <section className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-navy/10 text-navy">
            <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-bold uppercase text-slate-500">Fare control</p>
            <h2 className="mt-1 text-xl font-bold text-navy">
              Distance fare adjustment
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Editing fares for{" "}
              <span className="font-bold text-navy">{WEBSITES[websiteId].label}</span>. Preview the
              settings, then save them together for that website&apos;s new bookings.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isLoading && (
            <span className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-600">
              Loading...
            </span>
          )}
          {saveMessage && (
            <span className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-900">
              {saveMessage}
            </span>
          )}
          <Button
            type="button"
            onClick={handleMakeDefault}
            disabled={isSaving || isLoading || !hasUnsavedChange || Boolean(validationError)}
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {isSaving ? "Saving..." : "Make Default"}
          </Button>
        </div>
      </div>

      <div className="mt-5 rounded-md border border-slate-200 bg-slate-50 p-3">
        <p id="fare-website-selector-label" className="text-xs font-bold uppercase text-slate-500">
          Website
        </p>
        <div
          role="group"
          aria-labelledby="fare-website-selector-label"
          className="mt-2 flex flex-wrap gap-2"
        >
          {WEBSITE_IDS.filter((id) => id !== "velora").map((id) => {
            const isSelected = id === websiteId;

            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectWebsite(id)}
                aria-pressed={isSelected}
                disabled={isSaving}
                className={`rounded-md border px-3 py-2 text-sm font-bold transition disabled:opacity-60 ${
                  isSelected
                    ? "border-navy bg-navy text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:border-navy"
                }`}
              >
                {WEBSITES[id].label}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Each website keeps its own fares. Saving here changes only{" "}
          {WEBSITES[websiteId].label}.
        </p>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-4">
        {multiplierControls.map((control) => (
          <div key={control.key} className="rounded-md border border-slate-200 p-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h3 className="font-bold text-navy">{control.label}</h3>
                <p className="mt-1 text-xs text-slate-500">{control.detail}</p>
              </div>
              <div className="text-right">
                <span className="block text-2xl font-bold text-navy">
                  ×{draft[control.key].toFixed(2)}
                </span>
                <span className="text-xs font-bold text-slate-500">
                  {formatPercent(draft[control.key])}
                </span>
              </div>
            </div>
            <input
              type="range"
              min={MIN_FARE_MULTIPLIER}
              max={MAX_FARE_MULTIPLIER}
              step={FARE_MULTIPLIER_STEP}
              value={draft[control.key]}
              onChange={(event) =>
                updateDraft({ [control.key]: normalizeFareMultiplier(event.target.valueAsNumber) })
              }
              aria-label={`Fare multiplier for ${control.label.toLowerCase()}`}
              className="mt-4 h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
            />
          </div>
        ))}

        <div className="flex justify-between px-1 text-xs font-semibold text-slate-500 lg:col-span-4">
          <span>Cheaper (×{MIN_FARE_MULTIPLIER.toFixed(2)})</span>
          <span>Default ×1.00</span>
          <span>Pricier (×{MAX_FARE_MULTIPLIER.toFixed(2)})</span>
        </div>
      </div>

      <div className="mt-6 border-t border-slate-200 pt-6">
        <div>
          <h3 className="font-bold text-navy">Minimum fares</h3>
          <p className="mt-1 text-sm text-slate-500">
            The applicable minimum is enforced after the distance adjustment.
          </p>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="standard-minimum-fare">Standard (AUD)</Label>
            <Input
              id="standard-minimum-fare"
              type="number"
              min={MIN_MINIMUM_FARE}
              max={MAX_MINIMUM_FARE}
              step="0.01"
              value={draft.standardMinimumFare}
              onChange={(event) =>
                updateDraft({
                  standardMinimumFare: normalizeMinimumFare(
                    event.target.valueAsNumber,
                    savedConfig.standardMinimumFare,
                  ),
                })
              }
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="airport-pickup-minimum-fare">Airport pickup (AUD)</Label>
            <Input
              id="airport-pickup-minimum-fare"
              type="number"
              min={MIN_MINIMUM_FARE}
              max={MAX_MINIMUM_FARE}
              step="0.01"
              value={draft.airportPickupMinimumFare}
              onChange={(event) =>
                updateDraft({
                  airportPickupMinimumFare: normalizeMinimumFare(
                    event.target.valueAsNumber,
                    savedConfig.airportPickupMinimumFare,
                  ),
                })
              }
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="airport-dropoff-minimum-fare">Airport drop-off (AUD)</Label>
            <Input
              id="airport-dropoff-minimum-fare"
              type="number"
              min={MIN_MINIMUM_FARE}
              max={MAX_MINIMUM_FARE}
              step="0.01"
              value={draft.airportDropoffMinimumFare}
              onChange={(event) =>
                updateDraft({
                  airportDropoffMinimumFare: normalizeMinimumFare(
                    event.target.valueAsNumber,
                    savedConfig.airportDropoffMinimumFare,
                  ),
                })
              }
            />
          </div>
        </div>
      </div>

      <div className="mt-6 border-t border-slate-200 pt-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="font-bold text-navy">Online card surcharge</h3>
            <p className="mt-1 text-sm text-slate-500">
              Applies only to eligible website-processed Stripe card and card-backed wallet payments.
            </p>
          </div>
          <Switch
            checked={draft.onlinePaymentSurchargeEnabled}
            onCheckedChange={(checked) => updateDraft({ onlinePaymentSurchargeEnabled: checked })}
            aria-label="Enable online card surcharge"
          />
        </div>
        <div className="mt-4 max-w-xs space-y-2">
          <Label htmlFor="online-payment-surcharge-percent">Surcharge percent</Label>
          <Input
            id="online-payment-surcharge-percent"
            type="number"
            min={MIN_ONLINE_PAYMENT_SURCHARGE_PERCENT}
            max={MAX_ONLINE_PAYMENT_SURCHARGE_PERCENT}
            step={ONLINE_PAYMENT_SURCHARGE_PERCENT_STEP}
            value={draft.onlinePaymentSurchargePercent}
            disabled={!draft.onlinePaymentSurchargeEnabled}
            onChange={(event) =>
              updateDraft({
                onlinePaymentSurchargePercent: normalizeOnlinePaymentSurchargePercent(
                  event.target.valueAsNumber,
                ),
              })
            }
          />
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-500">
          The server enforces a hard 5% maximum. No website online-payment surcharge is added to
          Pay to Driver or Cabcharge.
        </p>
      </div>

      <div className="mt-6 border-t border-slate-200 pt-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="font-bold text-navy">Airport pickup toll</h3>
            <p className="mt-1 text-sm text-slate-500">
              Flat toll added once to every ride that picks up from Sydney Airport or Western Sydney
              Airport.
            </p>
          </div>
          <span className="text-lg font-bold text-navy">
            ${draft.airportPickupToll.toFixed(2)}
          </span>
        </div>
        <div className="mt-4 max-w-xs space-y-2">
          <Label htmlFor="airport-pickup-toll">Toll amount (AUD)</Label>
          <Input
            id="airport-pickup-toll"
            type="number"
            min={MIN_AIRPORT_PICKUP_TOLL}
            max={MAX_AIRPORT_PICKUP_TOLL}
            step="0.05"
            value={draft.airportPickupToll}
            onChange={(event) =>
              updateDraft({
                airportPickupToll: normalizeAirportPickupToll(event.target.valueAsNumber),
              })
            }
          />
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-500">
          Set to 0 to disable. Applies only to pickups, not drop-offs.
        </p>
      </div>

      <div className="mt-6 border-t border-slate-200 pt-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="font-bold text-navy">Night pricing</h3>
            <p className="mt-1 text-sm text-slate-500">
              Automatically increase qualifying fares by a percentage.
            </p>
          </div>
          <Switch
            checked={draft.eveningPricingEnabled}
            onCheckedChange={(checked) => updateDraft({ eveningPricingEnabled: checked })}
            aria-label="Enable night pricing"
          />
        </div>

        <div className="mt-5 space-y-5">
          <div>
            <div className="flex items-center justify-between">
              <Label htmlFor="night-fare-percent">Night fare increase</Label>
              <span className="text-lg font-bold text-navy">
                +{draft.eveningSurchargePercent}%
              </span>
            </div>
            <input
              id="night-fare-percent"
              type="range"
              min={MIN_EVENING_SURCHARGE_PERCENT}
              max={MAX_EVENING_SURCHARGE_PERCENT}
              step={EVENING_SURCHARGE_PERCENT_STEP}
              value={draft.eveningSurchargePercent}
              onChange={(event) =>
                updateDraft({
                  eveningSurchargePercent: normalizeEveningSurchargePercent(
                    event.target.valueAsNumber,
                  ),
                })
              }
              disabled={!draft.eveningPricingEnabled}
              className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-navy disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="night-start-time">Start time</Label>
              <Input
                id="night-start-time"
                type="time"
                value={draft.eveningStartTime}
                onChange={(event) => updateDraft({ eveningStartTime: event.target.value })}
                disabled={!draft.eveningPricingEnabled}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="night-end-time">End time</Label>
              <Input
                id="night-end-time"
                type="time"
                value={draft.eveningEndTime}
                onChange={(event) => updateDraft({ eveningEndTime: event.target.value })}
                disabled={!draft.eveningPricingEnabled}
              />
            </div>
          </div>
        </div>

        <p className="mt-4 text-xs leading-5 text-slate-500">
          The percentage increase is added once after the applicable minimum fare. Times use
          Australia/Sydney, including daylight-saving changes.
        </p>
      </div>

      <div className="mt-5 text-sm text-slate-600">
        <span>
          Currently live: under 12 km{" "}
          <span className="font-bold text-navy">×{savedConfig.under12FareMultiplier.toFixed(2)}</span>,
          {" "}12-20 km ×1.00, 20-35 km{" "}
          <span className="font-bold text-navy">×{savedConfig.over20FareMultiplier.toFixed(2)}</span>,
          {" "}35-60 km{" "}
          <span className="font-bold text-navy">×{savedConfig.over35FareMultiplier.toFixed(2)}</span>,
          {" "}over 60 km{" "}
          <span className="font-bold text-navy">×{savedConfig.over60FareMultiplier.toFixed(2)}</span>.
          {` Minimums $${savedConfig.standardMinimumFare.toFixed(2)}/$${savedConfig.airportPickupMinimumFare.toFixed(2)}/$${savedConfig.airportDropoffMinimumFare.toFixed(2)}.`}
          {savedConfig.onlinePaymentSurchargeEnabled
            ? ` Online card surcharge ${savedConfig.onlinePaymentSurchargePercent}%.`
            : " Online card surcharge off."}
        </span>
      </div>

      {(error || validationError) && (
        <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-900">
          {error ?? validationError}
        </div>
      )}
    </section>
  );
}
