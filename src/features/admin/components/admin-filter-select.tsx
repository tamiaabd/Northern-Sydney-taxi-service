"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface AdminFilterOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

interface AdminFilterSelectProps<T extends string> {
  label: string;
  value: T;
  options: AdminFilterOption<T>[];
  onChange: (value: T) => void;
}

function getOptionText({ label, count }: AdminFilterOption<string>) {
  return count === undefined ? label : `${label} (${count})`;
}

/** A compact filter dropdown. The first option is the unfiltered one. */
export function AdminFilterSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: AdminFilterSelectProps<T>) {
  const isFiltered = value !== options[0]?.value;

  return (
    <Select value={value} onValueChange={(next) => onChange(next as T)}>
      <SelectTrigger
        aria-label={label}
        className={cn(
          "min-w-0 gap-1.5 px-2.5 font-bold lg:h-9 lg:text-xs [&>span]:min-w-0 [&>span]:truncate",
          isFiltered ? "border-navy bg-navy/5 text-navy" : "text-slate-600",
        )}
      >
        <SelectValue />
      </SelectTrigger>
      {/* Above the mobile bottom navigation, which sits at z-[80]. */}
      <SelectContent className="z-[90] min-w-[var(--radix-select-trigger-width)]">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {getOptionText(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
