"use client";

import { CopyButton, CopyId } from "@/components/ui";
import { cn } from "@/lib/utils";
import { useLabels } from "./LabelProvider";

/** A sub order number that opens its shipping label when one has been uploaded. */
export function SubOrderLink({ value, className }: { value: string; className?: string }) {
  const labels = useLabels();
  if (!labels.has(value)) return <span className={cn("num truncate", className)} title={value}>{value}</span>;
  return (
    <button
      type="button"
      onClick={() => labels.view(value)}
      title={`View label for ${value}`}
      className={cn(
        "focus-ring num truncate rounded-sm text-left text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent",
        className
      )}
    >
      {value}
    </button>
  );
}

/** Same as CopyId, with the number linked to its label. */
export function SubOrderId({ value, className }: { value?: string | null; className?: string }) {
  if (!value) return <CopyId value={value} className={className} />;
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1", className)}>
      <SubOrderLink value={value} className="font-medium" />
      <CopyButton value={value} label="Copy Sub Order ID" />
    </span>
  );
}
