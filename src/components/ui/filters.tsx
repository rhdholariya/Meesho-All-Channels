"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Select } from "./form";

/** Wrapping row of filters that stacks to two columns on phones. */
export function FilterToolbar({
  children,
  trailing,
  className,
}: {
  children: React.ReactNode;
  trailing?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2 px-4 py-3", className)}>
      <span className="mr-1 hidden items-center gap-1.5 text-xs font-medium text-ink-2 sm:inline-flex">
        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
        Filters
      </span>
      <div className="grid w-full grid-cols-2 gap-2 sm:contents">{children}</div>
      {trailing && <div className="flex w-full items-center gap-3 sm:ml-auto sm:w-auto">{trailing}</div>}
    </div>
  );
}

export interface FilterOption {
  value: string;
  label: string;
}

export function FilterDropdown({
  label,
  value,
  onChange,
  options,
  allLabel,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: FilterOption[];
  /** Text of the "ALL" option. Omit when the list has its own default. */
  allLabel?: string;
  className?: string;
}) {
  const active = value !== "ALL" && value !== "all";
  return (
    <Select
      aria-label={label}
      title={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      wrapperClassName={cn("min-w-0 sm:max-w-[220px]", className)}
      className={cn(active && "border-accent-line bg-accent-soft font-medium text-accent-strong hover:border-accent")}
    >
      {allLabel && <option value="ALL">{allLabel}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}

export interface FilterChip {
  id: string;
  label: string;
  onRemove: () => void;
}

export function ActiveFilters({ chips, onReset }: { chips: FilterChip[]; onReset: () => void }) {
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
      <span className="text-xs text-ink-2">
        {chips.length} active {chips.length === 1 ? "filter" : "filters"}
      </span>
      {chips.map((chip) => (
        <span
          key={chip.id}
          className="inline-flex max-w-full items-center gap-1 rounded border border-accent-line bg-accent-soft py-0.5 pl-2 pr-1 text-xs font-medium text-accent-strong"
        >
          <span className="truncate">{chip.label}</span>
          <button
            type="button"
            onClick={chip.onRemove}
            aria-label={`Remove filter ${chip.label}`}
            className="focus-ring flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-accent-line"
          >
            <X className="h-3 w-3" aria-hidden />
          </button>
        </span>
      ))}
      <button type="button" onClick={onReset} className="focus-ring rounded px-1 text-xs font-medium text-accent hover:underline">
        Clear all
      </button>
    </div>
  );
}
