"use client";

import { ArrowDown, ArrowUp, ChevronsUpDown, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { EmptyState, ProgressLine, SkeletonLoader } from "./feedback";

type Align = "left" | "right" | "center";
export type RowTone = "negative" | "warning" | "positive" | "info";

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  align?: Align;
  /** Sort key sent to the page's sort handler. Makes the header a button. */
  sortKey?: string;
  className?: string;
  /** Subtle background for a column that deserves attention. */
  highlight?: boolean;
  /** Keep the column on the right edge while the table scrolls sideways. */
  pinned?: boolean;
  wrap?: boolean;
}

export interface SortState {
  by: string;
  order: "asc" | "desc";
}

const alignClass: Record<Align, string> = { left: "text-left", right: "text-right", center: "text-center" };

const markers: Record<RowTone, string> = {
  negative: "shadow-[inset_4px_0_0_rgb(var(--negative))]",
  warning: "shadow-[inset_4px_0_0_rgb(var(--warning))]",
  positive: "shadow-[inset_4px_0_0_rgb(var(--positive))]",
  info: "shadow-[inset_4px_0_0_rgb(var(--info))]",
};

const pinnedClass =
  "[&_[data-variant=secondary]]:border-accent-line [&_[data-variant=secondary]]:bg-white [&_[data-variant=secondary]]:text-accent-strong [&_[data-variant=secondary]:hover]:bg-accent [&_[data-variant=secondary]:hover]:text-white lg:sticky lg:right-0 lg:z-[1] lg:border-l lg:border-l-line";

export function TableHeader<T>({
  columns,
  sort,
  onSort,
}: {
  columns: Column<T>[];
  sort?: SortState;
  onSort?: (key: string) => void;
}) {
  return (
    <thead>
      <tr>
        {columns.map((c) => {
          const active = !!c.sortKey && sort?.by === c.sortKey;
          const Icon = active ? (sort!.order === "asc" ? ArrowUp : ArrowDown) : ChevronsUpDown;
          const align = c.align ?? "left";
          return (
            <th
              key={c.key}
              scope="col"
              aria-sort={active ? (sort!.order === "asc" ? "ascending" : "descending") : undefined}
              className={cn(
                "sticky top-0 z-10 whitespace-nowrap border-b-2 border-accent bg-sidebar px-3 py-3 text-sm font-semibold text-white first:pl-4 last:pr-4",
                alignClass[align],
                c.pinned && "lg:right-0 lg:z-20 lg:border-l lg:border-l-sidebar-line",
              )}
            >
              {c.sortKey && onSort ? (
                <button
                  type="button"
                  onClick={() => onSort(c.sortKey!)}
                  className={cn(
                    "focus-ring inline-flex items-center gap-1 rounded text-white hover:text-mango",
                    align === "right" && "flex-row-reverse",
                    active && "text-mango"
                  )}
                >
                  {c.header}
                  <Icon className={cn("h-3.5 w-3.5", active ? "text-mango" : "text-sidebar-muted")} aria-hidden />
                </button>
              ) : (
                c.header
              )}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}

export function TableRow({ children, muted, className }: { children: React.ReactNode; muted?: boolean; className?: string }) {
  return (
    <tr className={cn("group bg-surface transition-colors even:bg-canvas hover:!bg-accent-soft", muted && "text-ink-2", className)}>{children}</tr>
  );
}

export function TableCell({
  children,
  align = "left",
  wrap,
  highlight,
  pinned,
  marker,
  className,
  compact,
}: {
  children: React.ReactNode;
  align?: Align;
  wrap?: boolean;
  highlight?: boolean;
  pinned?: boolean;
  marker?: RowTone;
  compact?: boolean;
  className?: string;
}) {
  return (
    <td
      className={cn(
        "border-b border-line px-3 align-middle text-sm text-ink first:pl-4 last:pr-4 group-last:border-b-0",
        compact ? "py-2" : "py-2.5",
        alignClass[align],
        !wrap && "whitespace-nowrap",
        highlight && "font-semibold",
        pinned && cn(pinnedClass, "bg-inherit"),
        marker && markers[marker],
        className
      )}
    >
      {children}
    </td>
  );
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  sort,
  onSort,
  rowTone,
  rowMuted,
  empty,
  label,
  compact,
  maxHeight = "max-h-[75vh]",
  minWidth,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  loading?: boolean;
  sort?: SortState;
  onSort?: (key: string) => void;
  /** Marks the row's left edge. Use only when the row needs attention. */
  rowTone?: (row: T) => RowTone | undefined;
  rowMuted?: (row: T) => boolean;
  empty: { icon?: LucideIcon; title: string; description?: string; action?: React.ReactNode };
  label: string;
  compact?: boolean;
  /** Tables scroll inside this height so the header stays visible. */
  maxHeight?: string;
  minWidth?: string;
}) {
  const showEmpty = !loading && rows.length === 0;
  return (
    <div
      className={cn("scroll-area relative w-full overflow-auto border-t border-line", maxHeight)}
      tabIndex={0}
      role="region"
      aria-label={label}
      aria-busy={loading || undefined}
    >
      {loading && rows.length > 0 && <ProgressLine />}
      {!showEmpty && (
        <table className={cn("w-full border-separate border-spacing-0", minWidth)}>
          <TableHeader columns={columns} sort={sort} onSort={onSort} />
          <tbody>
            {loading && rows.length === 0
              ? Array.from({ length: 8 }, (_, i) => (
                  <TableRow key={i}>
                    {columns.map((c) => (
                      <TableCell key={c.key} align={c.align} compact={compact}>
                        <SkeletonLoader className={cn("h-4", c.align === "right" ? "ml-auto w-16" : "w-24")} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : rows.map((row, i) => {
                  const tone = rowTone?.(row);
                  return (
                    <TableRow key={rowKey(row, i)} muted={rowMuted?.(row)}>
                      {columns.map((c, ci) => (
                        <TableCell
                          key={c.key}
                          align={c.align}
                          wrap={c.wrap}
                          highlight={c.highlight}
                          pinned={c.pinned}
                          compact={compact}
                          marker={ci === 0 ? tone : undefined}
                          className={c.className}
                        >
                          {c.cell(row)}
                        </TableCell>
                      ))}
                    </TableRow>
                  );
                })}
          </tbody>
        </table>
      )}
      {showEmpty && <EmptyState {...empty} />}
    </div>
  );
}

/** Two-line cell: primary value with supporting text. */
export function StackedCell({ primary, secondary, className }: { primary: React.ReactNode; secondary?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="truncate" title={typeof primary === "string" ? primary : undefined}>{primary}</div>
      {secondary && <div className="truncate text-xs text-ink-2">{secondary}</div>}
    </div>
  );
}
