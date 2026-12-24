"use client";

import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Store } from "lucide-react";
import { Alert, Button, LoadingIndicator } from "@/components/ui";
import { apiFetch, setActiveBusinessId } from "@/lib/api-client";
import type { Business } from "@/lib/business";
import { AddBusinessModal, BusinessForm } from "./BusinessForm";

const STORAGE_KEY = "selected-business";

interface Businesses {
  /** The account whose data is on screen. */
  business: Business;
  businesses: Business[];
  select: (id: string) => void;
  /** Opens the form. Resolves to the new business, or null when it is closed. */
  add: () => Promise<Business | null>;
  /** Reads names and details again after they were edited. */
  refresh: () => Promise<void>;
}

const BusinessContext = createContext<Businesses | null>(null);

export function useBusiness() {
  const value = useContext(BusinessContext);
  if (!value) throw new Error("useBusiness needs a BusinessProvider");
  return value;
}

/** This tab's choice first, then the last one made in any tab. */
function readChoice() {
  try {
    return sessionStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveChoice(id: string) {
  try {
    sessionStorage.setItem(STORAGE_KEY, id);
    localStorage.setItem(STORAGE_KEY, id);
  } catch {}
}

export function BusinessProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [businesses, setBusinesses] = useState<Business[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const resolver = useRef<(business: Business | null) => void>();

  const activate = useCallback((id: string) => {
    // Set before the pages render, so their first request already uses it.
    setActiveBusinessId(id);
    saveChoice(id);
    setActiveId(id);
  }, []);

  const refresh = useCallback(async () => {
    const data = await apiFetch("/api/businesses", { cache: "no-store" })
      .then((r) => r.json())
      .catch(() => null);
    if (!data?.success) throw new Error(data?.error || "Could not reach the server.");
    setBusinesses(data.businesses);
    return data.businesses;
  }, []);

  const load = useCallback(async () => {
    setError("");
    try {
      const list: Business[] = await refresh();
      const choice = readChoice();
      const first = list.find((b) => b.id === choice) ?? list[0];
      if (first) activate(first.id);
    } catch (e: any) {
      setError(e.message);
    }
  }, [activate, refresh]);

  useEffect(() => {
    load();
  }, [load]);

  const select = useCallback(
    (id: string) => {
      if (id === activeId) return;
      activate(id);
      // One order or payout, and filters in the address, belong to the previous business.
      const [section, ...rest] = pathname.split("/").filter(Boolean);
      if (rest.length || window.location.search) router.push(`/${section ?? ""}`);
    },
    [activate, activeId, pathname, router]
  );

  const add = useCallback(
    () =>
      new Promise<Business | null>((resolve) => {
        resolver.current = resolve;
        setAdding(true);
      }),
    []
  );

  const added = (business: Business | null) => {
    if (business) setBusinesses((list) => [...(list ?? []), business]);
    setAdding(false);
    resolver.current?.(business);
  };

  const business = businesses?.find((b) => b.id === activeId);
  const value = useMemo(
    () => (business && businesses ? { business, businesses, select, add, refresh: async () => void (await refresh()) } : null),
    [business, businesses, select, add, refresh]
  );

  if (error && !businesses) {
    return (
      <Centered>
        <Alert tone="negative" title="Your businesses could not be loaded">{error}</Alert>
        <Button onClick={load} className="mt-4">Try again</Button>
      </Centered>
    );
  }
  if (!businesses || (businesses.length > 0 && !value)) {
    return <Centered><LoadingIndicator label="Loading your businesses..." /></Centered>;
  }
  if (!value) {
    return (
      <Centered>
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand text-mango">
            <Store className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h1 className="text-md font-semibold leading-5">Add your first business</h1>
            <p className="text-sm text-ink-2">Each business keeps its own orders, payments, products and expenses.</p>
          </div>
        </div>
        <div className="flex flex-col rounded-lg border border-line bg-surface">
          <BusinessForm
            onSaved={(b) => {
              setBusinesses([b]);
              activate(b.id);
            }}
          />
        </div>
      </Centered>
    );
  }

  return (
    <BusinessContext.Provider value={value}>
      {/* The key starts every page afresh, so nothing from the previous business stays on screen. */}
      <Fragment key={value.business.id}>{children}</Fragment>
      <AddBusinessModal open={adding} onClose={() => added(null)} onSaved={added} />
    </BusinessContext.Provider>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-lg">{children}</div>
    </main>
  );
}
