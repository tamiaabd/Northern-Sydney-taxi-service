"use client";

import { MapPin, Navigation } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  hasGoogleMapsKey,
  loadGoogleMapsLibrary,
} from "@/features/booking/lib/google-maps";
import {
  AUSTRALIAN_PLACE_PRESETS,
  resolveLocationFromText,
} from "@/features/booking/lib/locations";
import type { Location, LocationKind } from "@/features/booking/types/booking";

interface LocationInputProps {
  kind: LocationKind;
  label: string;
  placeholder: string;
  location: Location | null;
  inputId?: string;
  /** Emphasise this field as the active/next input without adding weight. */
  prominent?: boolean;
  onGoogleMapsIntent?: () => void;
  onLocationChange: (location: Location | null) => void;
}

export function LocationInput({
  kind,
  label,
  placeholder,
  location,
  inputId,
  prominent = false,
  onGoogleMapsIntent,
  onLocationChange,
}: LocationInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const autocompleteRef = useRef<google.maps.places.Autocomplete | null>(null);
  const autocompleteListenerRef = useRef<google.maps.MapsEventListener | null>(null);
  const autocompleteLoadingRef = useRef(false);
  const mountedRef = useRef(false);
  const resolveRequestRef = useRef(0);
  const datalistId = useId();
  const fieldId = inputId ?? `${kind}-location`;
  const Icon = kind === "pickup" ? Navigation : MapPin;

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.value = location?.address ?? "";
    }
  }, [location?.address]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      autocompleteListenerRef.current?.remove();
      autocompleteListenerRef.current = null;
    };
  }, []);

  async function attachAutocomplete() {
    onGoogleMapsIntent?.();

    if (
      autocompleteRef.current ||
      autocompleteLoadingRef.current ||
      !inputRef.current ||
      !hasGoogleMapsKey()
    ) {
      return;
    }

    autocompleteLoadingRef.current = true;

    try {
      const loaded = await loadGoogleMapsLibrary("places");

      if (!loaded || !mountedRef.current || !inputRef.current || autocompleteRef.current) {
        return;
      }

      autocompleteRef.current = new google.maps.places.Autocomplete(inputRef.current, {
        componentRestrictions: { country: "au" },
        fields: ["formatted_address", "geometry", "name", "place_id"],
        types: ["geocode", "establishment"],
      });

      autocompleteListenerRef.current = autocompleteRef.current.addListener("place_changed", () => {
        resolveRequestRef.current += 1;
        const place = autocompleteRef.current?.getPlace();
        const geometry = place?.geometry?.location;
        const address = place?.formatted_address || place?.name || inputRef.current?.value || "";

        if (!geometry || !address) {
          onLocationChange(resolveLocationFromText(address, kind));
          return;
        }

        onLocationChange({
          id: place.place_id || `${kind}-${address}`,
          label: place.name || address,
          address,
          lat: geometry.lat(),
          lng: geometry.lng(),
          placeId: place.place_id,
          source: "places",
        });
      });
    } catch {
      autocompleteRef.current = null;
    } finally {
      autocompleteLoadingRef.current = false;
    }
  }

  function handleChange(nextValue: string) {
    resolveRequestRef.current += 1;
    onLocationChange(resolveLocationFromText(nextValue, kind));
  }

  function handleBlur() {
    const address = inputRef.current?.value ?? "";
    const fallbackLocation = resolveLocationFromText(address, kind);

    onLocationChange(fallbackLocation);

    if (!fallbackLocation || !hasGoogleMapsKey()) {
      return;
    }

    const requestId = resolveRequestRef.current + 1;
    resolveRequestRef.current = requestId;

    void resolveGoogleLocation(address, requestId);
  }

  async function resolveGoogleLocation(address: string, requestId: number) {
    try {
      onGoogleMapsIntent?.();
      const loaded = await loadGoogleMapsLibrary("geocoding");

      if (!loaded) {
        return;
      }

      const geocoder = new google.maps.Geocoder();
      const response = await geocoder.geocode({
        address,
        componentRestrictions: { country: "AU" },
      });

      if (resolveRequestRef.current !== requestId) {
        return;
      }

      const result = response.results[0];
      const geometry = result?.geometry?.location;

      if (!geometry) {
        return;
      }

      onLocationChange({
        id: result.place_id || `${kind}-${address}`,
        label: result.formatted_address?.split(",")[0] || address,
        address: result.formatted_address || address,
        lat: geometry.lat(),
        lng: geometry.lng(),
        placeId: result.place_id,
        source: "places",
      });
    } catch {
      if (resolveRequestRef.current === requestId) {
        onLocationChange(resolveLocationFromText(address, kind));
      }
    }
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={fieldId} className={prominent ? "text-navy" : undefined}>
        {label}
      </Label>
      <div className="relative">
        <Icon
          className={cn(
            "pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2",
            prominent ? "text-navy" : "text-slate-400",
          )}
        />
        <Input
          ref={inputRef}
          id={fieldId}
          list={datalistId}
          defaultValue={location?.address ?? ""}
          onChange={(event) => handleChange(event.target.value)}
          onBlur={handleBlur}
          onFocus={() => {
            void attachAutocomplete();
          }}
          placeholder={placeholder}
          className={cn("pl-10", prominent && "border-navy bg-navy/5")}
          autoComplete="off"
        />
      </div>
      <datalist id={datalistId}>
        {AUSTRALIAN_PLACE_PRESETS.map((place) => (
          <option key={`${kind}-${place.id}`} value={place.address} />
        ))}
      </datalist>
    </div>
  );
}
