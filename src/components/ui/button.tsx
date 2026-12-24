import Link from "next/link";
import { forwardRef } from "react";
import { Loader2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const base =
  "focus-ring motion-ui inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border font-medium transition-colors disabled:pointer-events-none disabled:opacity-50";

const variants: Record<Variant, string> = {
  primary: "border-accent bg-accent text-surface hover:border-accent-strong hover:bg-accent-strong",
  secondary: "border-line-strong bg-surface text-ink hover:bg-subtle",
  ghost: "border-transparent text-ink-2 hover:bg-canvas hover:text-ink",
  danger: "border-negative bg-negative text-surface hover:border-negative-strong hover:bg-negative-strong",
};

const sizes: Record<Size, string> = { sm: "h-8 px-2.5 text-xs", md: "h-9 px-3.5 text-sm" };

interface Common {
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, Common {
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", icon: Icon, loading, disabled, className, children, type = "button", ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-variant={variant}
      className={cn(base, variants[variant], sizes[size], className)}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      ) : (
        Icon && <Icon className="h-4 w-4" aria-hidden />
      )}
      {children}
    </button>
  );
});

export function LinkButton({
  variant = "secondary",
  size = "md",
  icon: Icon,
  className,
  children,
  ...props
}: React.ComponentProps<typeof Link> & Common) {
  return (
    <Link data-variant={variant} className={cn(base, variants[variant], sizes[size], className)} {...props}>
      {Icon && <Icon className="h-4 w-4" aria-hidden />}
      {children}
    </Link>
  );
}

/** Square icon-only button. `label` is the accessible name and the native tooltip. */
export function IconButton({
  icon: Icon,
  label,
  tone = "default",
  spin,
  className,
  size = "md",
  type = "button",
  ...props
}: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  icon: LucideIcon;
  label: string;
  tone?: "default" | "outline" | "danger";
  size?: Size;
  spin?: boolean;
}) {
  return (
    <button type={type} aria-label={label} title={label} className={cn(iconButtonClass(tone, size), className)} {...props}>
      <Icon className={cn("h-4 w-4", spin && "animate-spin")} aria-hidden />
    </button>
  );
}

export function iconButtonClass(tone: "default" | "outline" | "danger" = "default", size: Size = "md") {
  return cn(
    "focus-ring motion-ui inline-flex shrink-0 items-center justify-center rounded-md text-ink-2 transition-colors disabled:pointer-events-none disabled:opacity-40",
    size === "sm" ? "h-8 w-8" : "h-9 w-9",
    tone === "outline" && "border border-line-strong bg-surface hover:bg-subtle hover:text-ink",
    tone === "default" && "hover:bg-canvas hover:text-ink",
    tone === "danger" && "hover:bg-negative-soft hover:text-negative"
  );
}
