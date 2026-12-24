import Link from "next/link";
import { cn } from "@/lib/utils";
import type { NavItem } from "./nav";

export function NavigationItem({
  item,
  active,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? item.name : undefined}
      title={collapsed ? item.name : undefined}
      className={cn(
        "focus-ring motion-ui relative flex h-9 items-center gap-2.5 rounded-md text-sm transition-colors",
        collapsed ? "justify-center" : "px-2.5",
        active ? "bg-sidebar-2 font-medium text-surface" : "text-sidebar-muted hover:bg-sidebar-2/60 hover:text-surface"
      )}
    >
      {active && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-mango" aria-hidden />}
      <Icon className={cn("h-4 w-4 shrink-0", active && "text-mango")} strokeWidth={1.75} aria-hidden />
      {!collapsed && <span className="truncate">{item.name}</span>}
    </Link>
  );
}

export function NavigationGroup({ label, collapsed, children }: { label: string; collapsed?: boolean; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="space-y-0.5">
      {collapsed ? (
        <div className="mx-2 my-2 border-t border-sidebar-line first:hidden" aria-hidden />
      ) : (
        <p className="px-2.5 pb-1 pt-3 text-2xs font-medium text-sidebar-muted">{label}</p>
      )}
      {children}
    </div>
  );
}

export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex min-w-0 items-center gap-1.5 text-xs text-ink-2">
        {items.map((item, i) => (
          <li key={item.label} className="flex min-w-0 items-center gap-1.5">
            {i > 0 && <span aria-hidden className="text-ink-3">/</span>}
            {item.href ? (
              <Link href={item.href} className="focus-ring rounded hover:text-ink hover:underline">{item.label}</Link>
            ) : (
              <span aria-current="page" className="truncate text-ink">{item.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
