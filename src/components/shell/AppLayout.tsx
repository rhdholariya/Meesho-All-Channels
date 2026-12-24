"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { ConfirmationProvider, ToastProvider } from "@/components/ui";
import { BusinessProvider } from "@/components/business/BusinessProvider";
import { LabelProvider } from "@/components/labels/LabelProvider";
import { Sidebar } from "./Sidebar";

const STORAGE_KEY = "sidebar-collapsed";
const MenuContext = createContext<() => void>(() => {});

/** Opens the mobile navigation drawer. */
export const useOpenMenu = () => useContext(MenuContext);

export function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(STORAGE_KEY) === "1");
    } catch {}
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const toggle = () =>
    setCollapsed((value) => {
      try {
        localStorage.setItem(STORAGE_KEY, value ? "0" : "1");
      } catch {}
      return !value;
    });

  const providers = (content: React.ReactNode) => (
    <ToastProvider>
      <ConfirmationProvider>{content}</ConfirmationProvider>
    </ToastProvider>
  );

  if (pathname === "/login") return providers(children);

  return providers(
    <BusinessProvider>
      <LabelProvider>
        <MenuContext.Provider value={() => setMenuOpen(true)}>
          <div className="flex min-h-screen">
            <aside
              className={cn(
                "motion-ui sticky top-0 z-40 hidden h-screen shrink-0 transition-[width] lg:block",
                collapsed ? "w-16" : "w-[232px]"
              )}
            >
              <Sidebar collapsed={collapsed} onToggle={toggle} />
            </aside>

            {menuOpen && (
              <div className="motion-ui fixed inset-0 z-50 animate-fade-in bg-ink/40 lg:hidden" onClick={() => setMenuOpen(false)}>
                <aside
                  role="dialog"
                  aria-modal="true"
                  aria-label="Menu"
                  onClick={(e) => e.stopPropagation()}
                  className="motion-ui h-full w-[264px] max-w-[85vw] animate-slide-in-left shadow-overlay"
                >
                  <Sidebar onNavigate={() => setMenuOpen(false)} onClose={() => setMenuOpen(false)} />
                </aside>
              </div>
            )}

            <div className="flex min-w-0 flex-1 flex-col">{children}</div>
          </div>
        </MenuContext.Provider>
      </LabelProvider>
    </BusinessProvider>
  );
}
