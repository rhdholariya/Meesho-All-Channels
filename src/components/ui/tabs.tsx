"use client";

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { CountBadge } from "./badge";

export interface TabItem<T extends string = string> {
  id: T;
  label: string;
  icon?: LucideIcon;
  count?: number;
  tag?: string;
}

interface TabsProps<T extends string> {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  className?: string;
}

/** Underlined tabs: switch between views of a page. */
export function Tabs<T extends string>({ items, value, onChange, label, className }: TabsProps<T>) {
  return (
    <div role="tablist" aria-label={label} className={cn("scroll-area flex max-w-full gap-5 overflow-x-auto overflow-y-hidden", className)}>
      {items.map(({ id, label: text, icon: Icon, count }) => {
        const active = id === value;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(id)}
            className={cn(
              "focus-ring motion-ui flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-0.5 py-3 text-sm font-medium transition-colors",
              active ? "border-accent text-ink" : "border-transparent text-ink-2 hover:text-ink"
            )}
          >
            {Icon && <Icon className={cn("h-4 w-4", active ? "text-accent" : "text-ink-3")} aria-hidden />}
            {text}
            {count !== undefined && <CountBadge active={active}>{count}</CountBadge>}
          </button>
        );
      })}
    </div>
  );
}

/** Compact pills: filter the current view by one status. */
export function StatusNav<T extends string>({ items, value, onChange, label, className }: TabsProps<T>) {
  return (
    <div role="group" aria-label={label} className={cn("scroll-area flex max-w-full gap-1 overflow-x-auto", className)}>
      {items.map(({ id, label: text, count, tag }) => {
        const active = id === value;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(id)}
            className={cn(
              "focus-ring motion-ui flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-sm transition-colors",
              active ? "bg-accent-soft font-medium text-accent-strong" : "text-ink-2 hover:bg-canvas hover:text-ink"
            )}
          >
            {text}
            {count !== undefined && <span className="num text-xs opacity-80">{count}</span>}
            {tag && <span className="rounded bg-accent px-1 text-2xs font-medium text-surface">{tag}</span>}
          </button>
        );
      })}
    </div>
  );
}
