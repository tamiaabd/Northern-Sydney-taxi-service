"use client";

import { useEffect, useState, type FormEvent } from "react";
import { httpsCallable } from "firebase/functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { getClientFunctions } from "@/lib/firebase";
import type { VeloraFareConfig } from "../../../../functions/src/velora-pricing";

export function AdminVeloraFareControl() {
  const [draft, setDraft] = useState<VeloraFareConfig | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!loading) return;
    let active = true;
    async function load() {
      try {
        const read = httpsCallable<void, VeloraFareConfig>(getClientFunctions(), "getVeloraFareSettings");
        const { data } = await read();
        if (active) setDraft(data);
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "Could not load Velora fare settings.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [loading]);

  function update(change: Partial<VeloraFareConfig>) {
    setDraft((current) => current ? { ...current, ...change } : current);
    setMessage("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || saving) return;
    setSaving(true);
    setMessage("");
    try {
      const write = httpsCallable<VeloraFareConfig, VeloraFareConfig>(getClientFunctions(), "updateVeloraFareSettings");
      const { data } = await write(draft);
      setDraft(data);
      setMessage("Velora fare settings saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save Velora fare settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6" aria-labelledby="velora-fare-title">
      <h2 id="velora-fare-title" className="text-xl font-bold text-navy">Velora Hire Cars fare settings</h2>
      {draft ? (
        <form onSubmit={save} className="mt-4 space-y-4">
          <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="velora-fare-multiplier">Fare multiplier</Label>
              <Input id="velora-fare-multiplier" type="number" min=".5" max="1.5" step=".01" required value={draft.fareMultiplier}
                onChange={(event) => update({ fareMultiplier: event.target.valueAsNumber })} />
            </div>
            <div>
              <Label htmlFor="velora-airport-toll">Airport pickup toll (AUD)</Label>
              <Input id="velora-airport-toll" type="number" min="0" max="100" step=".01" required value={draft.airportPickupToll}
                onChange={(event) => update({ airportPickupToll: event.target.valueAsNumber })} />
            </div>
            <div className="flex items-center gap-3">
              <Switch id="velora-night-enabled" checked={draft.eveningPricingEnabled}
                onCheckedChange={(eveningPricingEnabled) => update({ eveningPricingEnabled })} />
              <Label htmlFor="velora-night-enabled">Apply night surcharge</Label>
            </div>
            {draft.eveningPricingEnabled && (
              <>
                <div>
                  <Label htmlFor="velora-night-percent">Night surcharge (%)</Label>
                  <Input id="velora-night-percent" type="number" min="0" max="100" step="1" required value={draft.eveningSurchargePercent}
                    onChange={(event) => update({ eveningSurchargePercent: event.target.valueAsNumber })} />
                </div>
                <div>
                  <Label htmlFor="velora-night-start">Starts (Sydney time)</Label>
                  <Input id="velora-night-start" type="time" required value={draft.eveningStartTime}
                    onChange={(event) => update({ eveningStartTime: event.target.value })} />
                </div>
                <div>
                  <Label htmlFor="velora-night-end">Ends (Sydney time)</Label>
                  <Input id="velora-night-end" type="time" required value={draft.eveningEndTime}
                    onChange={(event) => update({ eveningEndTime: event.target.value })} />
                </div>
              </>
            )}
          </fieldset>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save Velora settings"}</Button>
        </form>
      ) : (
        <Button type="button" variant="outline" className="mt-4" disabled={loading} onClick={() => {
          setMessage("");
          setLoading(true);
        }}>{loading ? "Loading…" : "Load Velora settings"}</Button>
      )}
      {message && <p className="mt-3 text-sm" role="status">{message}</p>}
    </section>
  );
}
