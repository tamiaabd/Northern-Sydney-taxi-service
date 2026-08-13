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
  FARE_CONFIG_DOCUMENT_ID,
  FARE_MULTIPLIER_STEP,
  type FareConfig,
  isValidFareTime,
  MAX_AIRPORT_PICKUP_TOLL,
  MAX_EVENING_SURCHARGE_PERCENT,
  MAX_FARE_MULTIPLIER,
  MAX_MINIMUM_FARE,
  MIN_AIRPORT_PICKUP_TOLL,
  MIN_EVENING_SURCHARGE_PERCENT,
  MIN_FARE_MULTIPLIER,
  MIN_MINIMUM_FARE,
  SHORT_TRIP_MAX_DISTANCE_KM,
  normalizeAirportPickupToll,
  normalizeEveningSurchargePercent,
  normalizeFareConfig,
  normalizeFareMultiplier,
  normalizeMinimumFare,
} from "@/features/booking/lib/fare-config";

const SAVED_MESSAGE_TIMEOUT = 2200;
const EXAMPLE_FARE = 40;

function formatPercent(multiplier: number) {
  const percent = Math.round((multiplier - 1) * 100);
  if (percent === 0) {
    return "no change";
  }
  return `${percent > 0 ? "+" : ""}${percent}%`;
}

function configsMatch(first: FareConfig, second: FareConfig) {
  return (
    Math.abs(first.fareMultiplier - second.fareMultiplier) < 0.001 &&
    Math.abs(first.shortTripFareMultiplier - second.shortTripFareMultiplier) < 0.001 &&
    Math.abs(first.standardMinimumFare - second.standardMinimumFare) < 0.001 &&
    Math.abs(first.airportPickupMinimumFare - second.airportPickupMinimumFare) < 0.001 &&
    Math.abs(first.airportDropoffMinimumFare - second.airportDropoffMinimumFare) < 0.001 &&
    first.eveningPricingEnabled === second.eveningPricingEnabled &&
    first.eveningSurchargePercent === second.eveningSurchargePercent &&
    first.eveningStartTime === second.eveningStartTime &&
    first.eveningEndTime === second.eveningEndTime &&
    Math.abs(first.airportPickupToll - second.airportPickupToll) < 0.001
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
  const [savedConfig, setSavedConfig] = useState<FareConfig>(DEFAULT_FARE_CONFIG);
  const [draft, setDraft] = useState<FareConfig>(DEFAULT_FARE_CONFIG);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isDirtyRef = useRef(false);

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
        setSavedConfig(config);
        if (!isDirtyRef.current) {
          setDraft(config);
        }
      },
      (snapshotError) => {
        setError(snapshotError.message);
      },
    );
  }, []);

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

    try {
      const updateFareSettings = httpsCallable<FareConfig, FareConfig>(
        getClientFunctions(),
        "updateFareSettings",
      );
      const result = await updateFareSettings(draft);
      const saved = normalizeFareConfig(result.data as unknown as Record<string, unknown>);
      isDirtyRef.current = false;
      setSavedConfig(saved);
      setDraft(saved);
      setSaveMessage("Fare settings updated");
      window.setTimeout(() => setSaveMessage(null), SAVED_MESSAGE_TIMEOUT);
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "Unable to update the fare settings.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  const validationError = getValidationError(draft);
  const hasUnsavedChange = !configsMatch(draft, savedConfig);
  const shortTripExample =
    Math.round(EXAMPLE_FARE * draft.shortTripFareMultiplier * 100) / 100;
  const longTripExample = Math.round(EXAMPLE_FARE * draft.fareMultiplier * 100) / 100;
  const shortTripNightExample = draft.eveningPricingEnabled
    ? Math.round(shortTripExample * (1 + draft.eveningSurchargePercent / 100) * 100) / 100
    : shortTripExample;
  const longTripNightExample = draft.eveningPricingEnabled
    ? Math.round(longTripExample * (1 + draft.eveningSurchargePercent / 100) * 100) / 100
    : longTripExample;

  return (
    <section className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-navy/10 text-navy">
            <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-bold uppercase text-slate-500">Fare control</p>
            <h2 className="mt-1 text-xl font-bold text-navy">Distance fare adjustment</h2>
            <p className="mt-1 text-sm text-slate-500">
              Preview the settings, then save them together for all new bookings.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {saveMessage && (
            <span className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-900">
              {saveMessage}
            </span>
          )}
          <Button
            type="button"
            onClick={handleMakeDefault}
            disabled={isSaving || !hasUnsavedChange || Boolean(validationError)}
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {isSaving ? "Saving..." : "Make Default"}
          </Button>
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="rounded-md border border-slate-200 p-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h3 className="font-bold text-navy">
                Up to {SHORT_TRIP_MAX_DISTANCE_KM.toFixed(1)} km
              </h3>
              <p className="mt-1 text-xs text-slate-500">Includes exactly 12.0 km.</p>
            </div>
            <div className="text-right">
              <span className="block text-2xl font-bold text-navy">
                ×{draft.shortTripFareMultiplier.toFixed(2)}
              </span>
              <span className="text-xs font-bold text-slate-500">
                {formatPercent(draft.shortTripFareMultiplier)}
              </span>
            </div>
          </div>
          <input
            type="range"
            min={MIN_FARE_MULTIPLIER}
            max={MAX_FARE_MULTIPLIER}
            step={FARE_MULTIPLIER_STEP}
            value={draft.shortTripFareMultiplier}
            onChange={(event) =>
              updateDraft({
                shortTripFareMultiplier: normalizeFareMultiplier(event.target.valueAsNumber),
              })
            }
            aria-label={`Fare multiplier for routes up to ${SHORT_TRIP_MAX_DISTANCE_KM} km`}
            className="mt-4 h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
          />
        </div>

        <div className="rounded-md border border-slate-200 p-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h3 className="font-bold text-navy">
                Over {SHORT_TRIP_MAX_DISTANCE_KM.toFixed(1)} km
              </h3>
              <p className="mt-1 text-xs text-slate-500">Uses the full route, including stops.</p>
            </div>
            <div className="text-right">
              <span className="block text-2xl font-bold text-navy">
                ×{draft.fareMultiplier.toFixed(2)}
              </span>
              <span className="text-xs font-bold text-slate-500">
                {formatPercent(draft.fareMultiplier)}
              </span>
            </div>
          </div>
          <input
            type="range"
            min={MIN_FARE_MULTIPLIER}
            max={MAX_FARE_MULTIPLIER}
            step={FARE_MULTIPLIER_STEP}
            value={draft.fareMultiplier}
            onChange={(event) =>
              updateDraft({ fareMultiplier: normalizeFareMultiplier(event.target.valueAsNumber) })
            }
            aria-label={`Fare multiplier for routes over ${SHORT_TRIP_MAX_DISTANCE_KM} km`}
            className="mt-4 h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
          />
        </div>

        <div className="flex justify-between px-1 text-xs font-semibold text-slate-500 lg:col-span-2">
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
            <h3 className="font-bold text-navy">Airport pickup toll</h3>
            <p className="mt-1 text-sm text-slate-500">
              Flat toll added once to every ride that picks up from Sydney Airport.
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

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
        <span>
          ${EXAMPLE_FARE.toFixed(2)} base: up to {SHORT_TRIP_MAX_DISTANCE_KM.toFixed(1)} km →{" "}
          <span className="font-bold text-navy">${shortTripExample.toFixed(2)}</span>
          {draft.eveningPricingEnabled && (
            <> (${shortTripNightExample.toFixed(2)} at night)</>
          )}
          {" · "}over {SHORT_TRIP_MAX_DISTANCE_KM.toFixed(1)} km →{" "}
          <span className="font-bold text-navy">${longTripExample.toFixed(2)}</span>
          {draft.eveningPricingEnabled && (
            <> (${longTripNightExample.toFixed(2)} at night)</>
          )}
        </span>
        <span className="text-slate-400">•</span>
        <span>
          Currently live: ≤{SHORT_TRIP_MAX_DISTANCE_KM.toFixed(1)} km{" "}
          <span className="font-bold text-navy">
            ×{savedConfig.shortTripFareMultiplier.toFixed(2)}
          </span>
          {", >"}{SHORT_TRIP_MAX_DISTANCE_KM.toFixed(1)} km{" "}
          <span className="font-bold text-navy">×{savedConfig.fareMultiplier.toFixed(2)}</span>
          {`, minimums $${savedConfig.standardMinimumFare.toFixed(2)}/$${savedConfig.airportPickupMinimumFare.toFixed(2)}/$${savedConfig.airportDropoffMinimumFare.toFixed(2)}`}
          {savedConfig.eveningPricingEnabled
            ? `, +${savedConfig.eveningSurchargePercent}% at night`
            : ", night pricing off"}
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
