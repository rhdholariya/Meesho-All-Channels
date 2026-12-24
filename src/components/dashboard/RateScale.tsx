import type { LucideIcon } from "lucide-react";
import { rateLevels } from "@/lib/rate-levels";
import { cn, formatNumber } from "@/lib/utils";

const COLORS = {
  red: { card: "border-red-200 bg-red-50", solid: "bg-red-600 border-red-600", cell: "border-red-200", text: "text-red-800" },
  orange: { card: "border-orange-200 bg-orange-50", solid: "bg-orange-700 border-orange-700", cell: "border-orange-200", text: "text-orange-800" },
} as const;

/** How many orders each percentage means, with the level nearest to yours highlighted. */
export function RateScale({
  title,
  icon: Icon,
  color,
  delivered,
  count,
  rate,
  from,
  to,
  columns,
}: {
  title: string;
  icon: LucideIcon;
  color: keyof typeof COLORS;
  delivered: number;
  count: number;
  rate: number;
  from: number;
  to: number;
  columns: string;
}) {
  const c = COLORS[color];
  const { levels, position } = rateLevels(delivered, rate, from, to);
  return (
    <section className={cn("min-w-0 rounded-lg border px-4 py-3 shadow-raised", c.card)} aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
        <h2 className="flex items-center gap-1.5 font-semibold text-ink">
          <Icon className={cn("h-4 w-4", c.text)} aria-hidden />
          {title}
        </h2>
        <span className="num text-slate-700">
          Now <strong className={c.text}>{formatNumber(count)}, {rate.toFixed(2)}%</strong> of {formatNumber(delivered)}
        </span>
      </div>
      <ul className={cn("mt-2.5 grid gap-1.5", columns)}>
        {levels.map((l) => (
          <li
            key={l.percent}
            aria-current={l.current || undefined}
            title={`${l.percent}% is ${formatNumber(l.orders)} orders${l.current ? ", nearest to yours" : ""}`}
            className={cn("rounded-md border py-1.5 text-center", l.current ? cn(c.solid, "text-white") : cn("bg-surface text-ink", c.cell))}
          >
            <span className="num block text-xs">{l.percent}%</span>
            <span className="num block text-md font-bold leading-5">{formatNumber(l.orders)}</span>
          </li>
        ))}
      </ul>
      {position === "below" && <p className="mt-1 text-xs font-medium text-green-800">You are below {from}%.</p>}
      {position === "above" && <p className={cn("mt-1 text-xs font-medium", c.text)}>You are above {to}%.</p>}
    </section>
  );
}
