"use client";

import { usePathname } from "next/navigation";
import { LogOut, PanelLeftClose, PanelLeftOpen, UploadCloud, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CopyButton, IconButton, LinkButton } from "@/components/ui";
import { BusinessSwitcher } from "@/components/business/BusinessSwitcher";
import { useBusiness } from "@/components/business/BusinessProvider";
import { NAV_GROUPS, isActivePath } from "./nav";
import { NavigationGroup, NavigationItem } from "./Navigation";

const onDark = "text-sidebar-muted hover:bg-sidebar-2 hover:text-surface";

export function Sidebar({
  collapsed,
  onToggle,
  onNavigate,
  onClose,
}: {
  collapsed?: boolean;
  /** Desktop only: switch between full and icon width. */
  onToggle?: () => void;
  onNavigate?: () => void;
  /** Mobile only: close the drawer. */
  onClose?: () => void;
}) {
  const pathname = usePathname();
  const { business } = useBusiness();

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.assign("/login");
  };

  return (
    <div className="flex h-full flex-col bg-sidebar text-surface">
      <div className={cn("flex h-16 shrink-0 items-center border-b border-sidebar-line", collapsed ? "justify-center" : "justify-between gap-1 px-2")}>
        <BusinessSwitcher collapsed={collapsed} onSwitch={onNavigate} />
        {onToggle && !collapsed && <IconButton icon={PanelLeftClose} label="Collapse sidebar" size="sm" onClick={onToggle} className={onDark} />}
        {onClose && <IconButton icon={X} label="Close menu" size="sm" onClick={onClose} className={onDark} />}
      </div>

      <nav aria-label="Main" className="scroll-area flex-1 overflow-y-auto px-2 pb-3">
        {collapsed && onToggle && (
          <div className="flex justify-center py-2">
            <IconButton icon={PanelLeftOpen} label="Expand sidebar" size="sm" onClick={onToggle} className={onDark} />
          </div>
        )}
        {NAV_GROUPS.map((group) => (
          <NavigationGroup key={group.label} label={group.label} collapsed={collapsed}>
            {group.items.map((item) => (
              <NavigationItem
                key={item.href}
                item={item}
                active={isActivePath(item.href, pathname)}
                collapsed={collapsed}
                onNavigate={onNavigate}
              />
            ))}
          </NavigationGroup>
        ))}
      </nav>

      <div className={cn("space-y-2 border-t border-sidebar-line", collapsed ? "p-2" : "p-3")}>
        <LinkButton
          href="/import"
          variant="primary"
          icon={UploadCloud}
          onClick={onNavigate}
          className="w-full"
          aria-label="Upload Payment Sheet"
          title={collapsed ? "Upload Payment Sheet" : undefined}
        >
          {!collapsed && "Upload Payment Sheet"}
        </LinkButton>

        {!collapsed && business.businessGstin && (
          <div className="px-2.5 pt-1">
            <div className="flex items-center justify-between text-2xs text-sidebar-muted">
              GSTIN
              <span className="inline-flex items-center gap-1.5 text-inverse-positive">
                <span className="h-1.5 w-1.5 rounded-full bg-inverse-positive" aria-hidden />
                Active
              </span>
            </div>
            <p className="num flex items-center justify-between text-xs font-medium">
              {business.businessGstin}
              <CopyButton value={business.businessGstin} label="Copy GSTIN" className="-mr-1.5 text-sidebar-muted hover:bg-sidebar-2 hover:text-surface" />
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={handleLogout}
          aria-label="Log out"
          title={collapsed ? "Log out" : undefined}
          className={cn(
            "focus-ring flex h-8 w-full items-center gap-2.5 rounded-md text-sm text-sidebar-muted transition-colors hover:bg-sidebar-2 hover:text-surface",
            collapsed ? "justify-center" : "px-2.5"
          )}
        >
          <LogOut className="h-4 w-4" aria-hidden />
          {!collapsed && "Log out"}
        </button>
      </div>
    </div>
  );
}
