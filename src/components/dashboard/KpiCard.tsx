import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** One colour per meaning, so a figure is recognised before it is read. */
const COLORS = {
  blue: { card: "border-blue-200 bg-blue-50", chip: "bg-blue-600", text: "text-blue-800" },
  indigo: { card: "border-indigo-200 bg-indigo-50", chip: "bg-indigo-600", text: "text-indigo-800" },
  green: { card: "border-green-200 bg-green-50", chip: "bg-green-700", text: "text-green-800" },
  amber: { card: "border-amber-200 bg-amber-50", chip: "bg-amber-700", text: "text-amber-800" },
  teal: { card: "border-teal-200 bg-teal-50", chip: "bg-teal-700", text: "text-teal-800" },
  cyan: { card: "border-cyan-200 bg-cyan-50", chip: "bg-cyan-700", text: "text-cyan-800" },
  red: { card: "border-red-200 bg-red-50", chip: "bg-red-600", text: "text-red-800" },
  orange: { card: "border-orange-200 bg-orange-50", chip: "bg-orange-700", text: "text-orange-800" },
  violet: { card: "border-violet-200 bg-violet-50", chip: "bg-violet-600", text: "text-violet-800" },
  slate: { card: "border-slate-300 bg-slate-100", chip: "bg-slate-600", text: "text-slate-800" },
} as const;

export type KpiColor = keyof typeof COLORS;

export function KpiCard({
  label,
  value,
  description,
  icon: Icon,
  color,
  rate,
  note,
  loading,
}: {
  label: string;
  value: string;
  description: string;
  icon: LucideIcon;
  color: KpiColor;
  /** Percentage shown as a solid badge beside the value. */
  rate?: number;
  /** A total loss and how it is worked out, shown in place of the description. */
  note?: { label: string; value: string; detail: string };
  loading?: boolean;
}) {
  const c = COLORS[color];
  return (
    <div className={cn("min-w-0 rounded-lg border px-4 py-3 shadow-raised", c.card)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium leading-5 sm:truncate text-ink" title={label}>{label}</span>
        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-white", c.chip)}>
          <Icon className="h-[18px] w-[18px]" aria-hidden />
        </span>
      </div>
      {loading ? (
        <span className="my-1.5 block h-6 w-24 animate-pulse rounded bg-line-strong" />
      ) : (
        <div className="mt-0.5 flex items-center gap-2 whitespace-nowrap">
          <span className={cn("num text-xl font-bold leading-8 sm:text-2xl tracking-tight", c.text)}>{value}</span>
          {rate !== undefined && (
            <span className={cn("num rounded-md px-2 text-sm font-semibold leading-6 text-white", c.chip)}>{rate.toFixed(2)}%</span>
          )}
        </div>
      )}
      {note && !loading ? (
        <p className="num mt-0.5 text-xs sm:truncate text-slate-700" title={`${note.label}: ${note.detail} = ${note.value}`}>
          Loss {note.detail} = <strong className={c.text}>{note.value}</strong>
        </p>
      ) : (
        <p className="mt-0.5 text-xs sm:truncate text-slate-700" title={description}>{description}</p>
      )}
    </div>
  );
}

export function KpiGrid({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
      {children}
    </div>
  );
}
