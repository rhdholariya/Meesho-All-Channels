import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type ValueTone = "default" | "positive" | "negative" | "warning" | "accent";

const valueTones: Record<ValueTone, string> = {
  default: "text-ink",
  positive: "text-positive",
  negative: "text-negative",
  warning: "text-warning",
  accent: "text-accent",
};

export interface MetricCardProps {
  label: string;
  value: React.ReactNode;
  description?: React.ReactNode;
  icon?: LucideIcon;
  tone?: ValueTone;
  compact?: boolean;
  onClick?: () => void;
  active?: boolean;
  loading?: boolean;
}

/** A cell inside MetricGroup. Becomes a button when it filters the page. */
export function MetricCard({
  label,
  value,
  description,
  icon: Icon,
  tone = "default",
  compact,
  onClick,
  active,
  loading,
}: MetricCardProps) {
  const Root = onClick ? "button" : "div";
  return (
    <Root
      {...(onClick ? { type: "button" as const, onClick, "aria-pressed": !!active } : {})}
      className={cn(
        "motion-ui relative flex min-w-0 flex-col justify-start bg-surface text-left outline-none transition-colors",
        compact ? "px-4 py-3" : "px-4 py-3 sm:px-5 sm:py-4",
        onClick && "hover:bg-subtle focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/40",
        active && "bg-accent-soft hover:bg-accent-soft"
      )}
    >
      {active && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" aria-hidden />}
      <span className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-medium text-ink-2" title={label}>{label}</span>
        {Icon && <Icon className="h-4 w-4 shrink-0 text-ink-3" aria-hidden />}
      </span>
      {loading ? (
        <span className={cn("mt-1.5 block animate-pulse rounded bg-line", compact ? "h-6 w-16" : "h-7 w-28")} />
      ) : (
        <span
          className={cn(
            "num mt-1 block truncate font-semibold tracking-tight",
            compact ? "text-lg sm:text-xl" : "text-lg sm:text-2xl",
            valueTones[tone]
          )}
        >
          {value}
        </span>
      )}
      {description && <span className="mt-0.5 block text-xs text-ink-2">{description}</span>}
    </Root>
  );
}

const columnClasses = {
  2: "grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-2 xl:grid-cols-4",
  5: "grid-cols-2 xl:grid-cols-5 [&>*:last-child]:col-span-2 [&>*:last-child]:xl:col-span-1",
  8: "grid-cols-2 md:grid-cols-4 2xl:grid-cols-8",
  "4c": "grid-cols-2 lg:grid-cols-4",
} as const;

/** One surface split by hairlines, instead of a row of separate cards. */
export function MetricGroup({
  columns,
  className,
  children,
}: {
  columns: keyof typeof columnClasses;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("grid gap-px overflow-hidden rounded-lg border border-line bg-line", columnClasses[columns], className)}>
      {children}
    </div>
  );
}

export interface SummaryRow {
  label: React.ReactNode;
  value: React.ReactNode;
  strong?: boolean;
}

/** Label/value statement used for P&L, settlement and loss breakdowns. */
export function FinancialSummary({ rows, className }: { rows: SummaryRow[]; className?: string }) {
  return (
    <dl className={cn("text-sm", className)}>
      {rows.map((row, i) => (
        <div
          key={i}
          className={cn(
            "flex items-baseline justify-between gap-4 border-b border-line py-2 last:border-b-0",
            row.strong && "border-t border-t-line-strong font-semibold"
          )}
        >
          <dt className={row.strong ? "text-ink" : "text-ink-2"}>{row.label}</dt>
          <dd className="num text-right font-medium">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Two-column grid of facts. */
export function DetailList({ items, className }: { items: { label: string; value: React.ReactNode; wide?: boolean }[]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2", className)}>
      {items.map((item) => (
        <div key={item.label} className={cn("min-w-0", item.wide && "sm:col-span-2")}>
          <dt className="text-xs text-ink-2">{item.label}</dt>
          <dd className="mt-0.5 break-words font-medium">{item.value ?? "-"}</dd>
        </div>
      ))}
    </dl>
  );
}
