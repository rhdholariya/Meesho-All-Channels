"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

export function CopyButton({ value, label = "Copy", className }: { value?: string | null; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!value) return null;

  const copy = () => {
    navigator.clipboard?.writeText(value);
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? "Copied" : label}
      title={copied ? "Copied" : label}
      className={cn(
        "focus-ring inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-ink-3 transition-colors hover:bg-canvas hover:text-ink",
        className
      )}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-positive" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
    </button>
  );
}

/** An identifier with a copy action, e.g. a Sub Order ID. */
export function CopyId({ value, className, label }: { value?: string | null; className?: string; label?: string }) {
  if (!value) return <span className="text-ink-2">N/A</span>;
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1", className)}>
      <span className="num truncate font-medium" title={value}>{value}</span>
      <CopyButton value={value} label={label} />
    </span>
  );
}
