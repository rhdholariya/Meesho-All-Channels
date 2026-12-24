"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronsUpDown, Plus, Store } from "lucide-react";
import { cn } from "@/lib/utils";
import { PLATFORM_NAMES } from "@/lib/business";
import { useBusiness } from "./BusinessProvider";

const item = "focus-ring flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left hover:bg-sidebar-line";

/** The account name at the top of the sidebar. Everything in the app shows the account chosen here. */
export function BusinessSwitcher({ collapsed, onSwitch }: { collapsed?: boolean; onSwitch?: () => void }) {
  const { business, businesses, select, add } = useBusiness();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const choose = (id: string) => {
    setOpen(false);
    onSwitch?.();
    select(id);
  };
  const addNew = async () => {
    setOpen(false);
    const created = await add();
    if (created) choose(created.id);
  };

  return (
    <div ref={ref} className={cn("relative min-w-0", !collapsed && "flex-1")}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={`Switch business, now ${business.businessName} on ${PLATFORM_NAMES[business.platform]}`}
        title={collapsed ? business.businessName : undefined}
        className={cn("focus-ring flex min-w-0 items-center gap-2.5 rounded-md text-left hover:bg-sidebar-2", collapsed ? "p-1" : "w-full px-2 py-1.5")}
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-brand text-mango">
          <Store className="h-4 w-4" aria-hidden />
        </span>
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold" title={business.businessName}>{business.businessName}</span>
              <span className="block truncate text-2xs text-sidebar-muted">{PLATFORM_NAMES[business.platform]} account</span>
            </span>
            <ChevronsUpDown className="h-4 w-4 shrink-0 text-sidebar-muted" aria-hidden />
          </>
        )}
      </button>

      {open && (
        <div
          role="group"
          aria-label="Businesses"
          className={cn(
            "motion-ui absolute z-50 w-56 animate-pop-in rounded-lg border border-sidebar-line bg-sidebar-2 p-1 shadow-overlay",
            collapsed ? "left-full top-0 ml-2" : "left-0 top-full mt-1"
          )}
        >
          <div className="scroll-area max-h-72 overflow-y-auto">
            {businesses.map((b) => (
              <button key={b.id} type="button" onClick={() => choose(b.id)} aria-current={b.id === business.id || undefined} className={item}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium" title={b.businessName}>{b.businessName}</span>
                  <span className="block text-2xs text-sidebar-muted">{PLATFORM_NAMES[b.platform]}</span>
                </span>
                {b.id === business.id && <Check className="h-4 w-4 shrink-0 text-mango" aria-hidden />}
              </button>
            ))}
          </div>
          <div className="mt-1 border-t border-sidebar-line pt-1">
            <button type="button" onClick={addNew} className={cn(item, "text-sm")}>
              <Plus className="h-4 w-4 text-sidebar-muted" aria-hidden />
              Add business
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
