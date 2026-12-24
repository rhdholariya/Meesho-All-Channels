import { cn } from "@/lib/utils";

export type Tone = "neutral" | "info" | "positive" | "warning" | "negative";

const STATUS_TONES: Record<Exclude<Tone, "neutral">, string[]> = {
  positive: [
    "received", "delivered", "approved", "paid", "completed", "active", "restocked", "sellable",
    "success", "reconciled", "updated", "restocked",
  ],
  info: [
    "shipped", "open", "scheduled", "in transit", "out for delivery", "processing", "running", "under review", "submitted",
    "partially received", "exchange", "draft",
  ],
  warning: [
    "pending", "unscheduled", "rto", "courier rto", "courier return", "pending inspection", "partially approved", "partial",
    "needs reconciliation", "reconciliation required", "additional information required", "missing", "expired",
  ],
  negative: ["customer return", "return", "cancelled", "lost", "rejected", "damaged", "failed"],
};

const toneByStatus = new Map<string, Tone>(
  Object.entries(STATUS_TONES).flatMap(([tone, names]) => names.map((n) => [n, tone as Tone] as const))
);

/** One lookup for the whole app, so a status always has the same colour everywhere. */
export function statusTone(status?: string | null): Tone {
  return toneByStatus.get((status || "").trim().toLowerCase()) ?? "neutral";
}

const badgeTones: Record<Tone, string> = {
  neutral: "border-slate-500 bg-slate-500 text-white",
  info: "border-blue-700 bg-blue-700 text-white",
  positive: "border-green-700 bg-green-700 text-white",
  warning: "border-amber-700 bg-amber-700 text-white",
  negative: "border-red-700 bg-red-700 text-white",
};

export function StatusBadge({
  status,
  tone,
  dot = true,
  className,
  children,
}: {
  status?: string | null;
  tone?: Tone;
  dot?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const t = tone ?? statusTone(status);
  return (
    <span
      className={cn(
        "inline-flex max-w-[220px] items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-0.5 text-xs font-semibold",
        badgeTones[t],
        className
      )}
      title={status || undefined}
    >
      {dot && <span className={"h-1.5 w-1.5 shrink-0 rounded-full bg-white"} aria-hidden />}
      <span className="truncate">{children ?? status}</span>
    </span>
  );
}

/** SKU label. */
export function Tag({ children, className, title }: { children: React.ReactNode; className?: string; title?: string }) {
  return (
    <span
      title={title}
      className={cn(
        "num inline-flex max-w-[220px] items-center gap-1.5 whitespace-nowrap rounded border border-accent-line bg-accent-soft px-2 py-0.5 align-middle text-xs font-semibold text-accent-strong",
        className
      )}
    >
      <span className="truncate">{children}</span>
    </span>
  );
}

export function CountBadge({ children, active }: { children: React.ReactNode; active?: boolean }) {
  return (
    <span
      className={cn(
        "num inline-flex min-w-[20px] items-center justify-center rounded px-1.5 text-2xs font-medium",
        active ? "bg-accent-soft text-accent-strong" : "bg-canvas text-ink-2"
      )}
    >
      {children}
    </span>
  );
}
