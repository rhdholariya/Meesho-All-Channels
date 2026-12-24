import { AlertTriangle, CheckCircle2, Info, Loader2, XCircle, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type AlertTone = "info" | "positive" | "warning" | "negative";

const alertStyles: Record<AlertTone, { box: string; icon: string; Icon: LucideIcon }> = {
  info: { box: "border-info-line bg-info-soft", icon: "text-info", Icon: Info },
  positive: { box: "border-positive-line bg-positive-soft", icon: "text-positive", Icon: CheckCircle2 },
  warning: { box: "border-warning-line bg-warning-soft", icon: "text-warning", Icon: AlertTriangle },
  negative: { box: "border-negative-line bg-negative-soft", icon: "text-negative", Icon: XCircle },
};

export function Alert({
  tone = "info",
  title,
  children,
  action,
  onDismiss,
  loading,
  className,
}: {
  tone?: AlertTone;
  title?: React.ReactNode;
  children?: React.ReactNode;
  action?: React.ReactNode;
  onDismiss?: () => void;
  loading?: boolean;
  className?: string;
}) {
  const s = alertStyles[tone];
  const Icon = loading ? Loader2 : s.Icon;
  return (
    <div
      role={tone === "negative" ? "alert" : "status"}
      className={cn("flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm", s.box, className)}
    >
      <Icon className={cn("h-4 w-4 shrink-0", s.icon, loading && "animate-spin")} aria-hidden />
      <div className="min-w-0 flex-1 basis-48">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? "text-ink-2" : undefined}>{children}</div>}
      </div>
      {action}
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="focus-ring flex h-6 w-6 items-center justify-center rounded text-ink-2 hover:bg-ink/5"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      {Icon && <Icon className="mb-3 h-6 w-6 text-ink-3" strokeWidth={1.5} aria-hidden />}
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="mt-1 max-w-md text-sm text-ink-2">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SkeletonLoader({ className }: { className?: string }) {
  return <span className={cn("block animate-pulse rounded bg-line motion-reduce:animate-none", className)} aria-hidden />;
}

/** Thin moving line at the top of a scrolling area while its content refreshes. Takes no space. */
export function ProgressLine() {
  return (
    <div className="pointer-events-none sticky left-0 top-0 z-30 h-0" role="status" aria-label="Refreshing">
      <div className="h-0.5 overflow-hidden">
        <div className="h-full w-1/3 animate-progress-line bg-accent motion-reduce:w-full motion-reduce:animate-none" />
      </div>
    </div>
  );
}

export function LoadingIndicator({ label = "Loading…", className }: { label?: string; className?: string }) {
  return (
    <div role="status" className={cn("flex items-center justify-center gap-2 py-12 text-sm text-ink-2", className)}>
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      <span>{label}</span>
    </div>
  );
}

/** Text tooltip on hover and keyboard focus. */
export function Tooltip({ text, children, className }: { text: string; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("group/tip relative inline-flex", className)} tabIndex={0}>
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full right-0 z-40 mb-1.5 w-max max-w-[240px] whitespace-normal rounded-md bg-inverse px-2.5 py-1.5 text-left text-xs font-normal text-surface opacity-0 shadow-pop transition-opacity group-hover/tip:opacity-100 group-focus/tip:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}
