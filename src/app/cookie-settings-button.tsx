"use client";

import { resetMeasurementConsent } from "@/lib/google-ads";
import { cn } from "@/lib/utils";

export function CookieSettingsButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={resetMeasurementConsent}
      className={cn(
        "text-left underline-offset-4 transition-colors hover:underline",
        className,
      )}
    >
      Cookie settings
    </button>
  );
}
