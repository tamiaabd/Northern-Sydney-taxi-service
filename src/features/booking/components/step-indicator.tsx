"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const stepLabels = ["Booking details", "Contact details", "Driver instruction", "Payment"];

interface StepIndicatorProps {
  step: number;
}

export function StepIndicator({ step }: StepIndicatorProps) {
  const progress = ((step - 1) / (stepLabels.length - 1)) * 100;

  return (
    <div className="space-y-4 border-b border-slate-200 px-4 py-4 sm:px-5 sm:py-5">
      <div>
        <p className="text-xs font-semibold uppercase text-slate-500">
          Step {step} of {stepLabels.length}
        </p>
        <h1 className="mt-1 text-xl font-bold text-navy">{stepLabels[step - 1]}</h1>
      </div>

      <div aria-hidden="true" className="relative">
        <div className="absolute left-0 right-0 top-4 h-1 rounded-full bg-slate-200" />
        <div
          className="absolute left-0 top-4 h-1 rounded-full bg-gold transition-all"
          style={{ width: `${progress}%` }}
        />
        <div className="relative flex justify-between">
          {stepLabels.map((label, index) => {
            const itemStep = index + 1;
            const isComplete = itemStep < step;
            const isCurrent = itemStep === step;

            return (
              <div
                key={label}
                className={cn(
                  "flex h-9 w-9 items-center justify-center rounded-full border-2 bg-white text-xs font-bold transition",
                  isComplete && "border-gold bg-gold text-navy",
                  isCurrent && "border-navy bg-navy text-white",
                  !isComplete && !isCurrent && "border-slate-200 text-slate-400",
                )}
              >
                {isComplete ? <Check className="h-4 w-4" /> : itemStep}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
