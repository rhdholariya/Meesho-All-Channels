"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn, formatNumber } from "@/lib/utils";
import { Button } from "./button";
import { Select } from "./form";

export function Pagination({
  page,
  pageSize,
  total,
  onPage,
  onPageSize,
  noun = "records",
  className,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
  onPageSize?: (size: number) => void;
  noun?: string;
  className?: string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  const numbers = Array.from({ length: Math.min(5, pages) }, (_, i) => start + i);

  return (
    <nav
      aria-label="Pagination"
      className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-line px-4 py-3 text-sm text-ink-2", className)}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span>
          <span className="num font-medium text-ink">
            {total > 0 ? formatNumber((page - 1) * pageSize + 1) : 0}-{formatNumber(Math.min(page * pageSize, total))}
          </span>{" "}
          of <span className="num font-medium text-ink">{formatNumber(total)}</span> {noun}
        </span>
        {onPageSize && (
          <label className="flex items-center gap-2">
            <span className="hidden sm:inline">Rows</span>
            <Select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => onPageSize(Number(e.target.value))}
              wrapperClassName="w-[72px]"
              className="h-8"
            >
              {[25, 50, 100].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </Select>
          </label>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <span className="num mr-1.5">Page {page} of {pages}</span>
        <Button size="sm" icon={ChevronLeft} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <span className="hidden sm:inline">Prev</span>
        </Button>
        <span className="hidden items-center gap-1 md:flex">
          {numbers.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => onPage(n)}
              aria-current={n === page ? "page" : undefined}
              className={cn(
                "focus-ring num h-8 min-w-[32px] rounded-md px-1.5 text-xs font-medium transition-colors",
                n === page ? "bg-accent-soft text-accent-strong" : "text-ink-2 hover:bg-canvas hover:text-ink"
              )}
            >
              {n}
            </button>
          ))}
        </span>
        <Button size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    </nav>
  );
}

/** Title row above a table: result count and current page. */
export function TableSummary({
  total,
  noun,
  page,
  pageSize,
  children,
}: {
  total: number;
  noun: string;
  page?: number;
  pageSize?: number;
  children?: React.ReactNode;
}) {
  const pages = pageSize ? Math.max(1, Math.ceil(total / pageSize)) : null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-sm">
      <span className="font-semibold">
        <span className="num">{formatNumber(total)}</span> {noun}
      </span>
      <span className="flex flex-wrap items-center gap-3 text-ink-2">
        {children}
        {pages && <span className="num">Page {page} of {pages}</span>}
      </span>
    </div>
  );
}
