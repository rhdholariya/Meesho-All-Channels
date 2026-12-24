import { cn, formatCurrency } from "@/lib/utils";

export function CurrencyDisplay({
  value,
  muted,
  muteZero,
  className,
}: {
  value: number | null | undefined;
  muted?: boolean;
  /** Grey out ₹0.00 so real amounts stand out in a column. */
  muteZero?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("num whitespace-nowrap", (muted || (muteZero && !value)) && "font-normal text-ink-2", className)}>
      {formatCurrency(value)}
    </span>
  );
}

/** Profit or loss. Colour always means positive or negative, and the sign repeats it. */
export function ProfitIndicator({
  value,
  signed = true,
  bold,
  className,
}: {
  value: number | null | undefined;
  signed?: boolean;
  /** Bold, for a column that should be read at a glance. */
  bold?: boolean;
  className?: string;
}) {
  const v = value ?? 0;
  return (
    <span
      className={cn(
        "num whitespace-nowrap font-medium",
        v > 0 ? "text-positive" : v < 0 ? "text-negative" : "text-ink-2",
        bold && "font-bold",
        bold && (v > 0 ? "text-green-800" : v < 0 ? "text-red-700" : ""),
        className
      )}
    >
      {signed && v > 0 ? "+" : ""}
      {formatCurrency(v)}
    </span>
  );
}

/** Amount with its percentage underneath. */
export function MarginBadge({
  value,
  percent,
  emphasis,
}: {
  value: number;
  percent: number | string;
  emphasis?: boolean;
}) {
  return (
    <span className="inline-flex flex-col items-end">
      {emphasis ? (
        <ProfitIndicator value={value} signed={false} className="font-semibold" />
      ) : (
        <CurrencyDisplay value={value} className={cn("font-medium", value < 0 && "text-negative")} />
      )}
      <span className="num text-xs text-ink-2">{percent}%</span>
    </span>
  );
}
