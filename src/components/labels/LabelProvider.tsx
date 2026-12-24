"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { LabelUploadModal } from "./LabelUploadModal";
import { LabelViewer } from "./LabelViewer";
import { apiFetch } from "@/lib/api-client";

interface Labels {
  has: (subOrderNo: string) => boolean;
  view: (subOrderNo: string) => void;
  openUpload: () => void;
  /** Reads the list again after labels were saved elsewhere on the page. */
  refresh: () => Promise<void>;
}

const LabelContext = createContext<Labels>({ has: () => false, view: () => {}, openUpload: () => {}, refresh: async () => {} });

export const useLabels = () => useContext(LabelContext);

/** Knows which sub orders have a shipping label, and hosts the label viewer and upload dialogs. */
export function LabelProvider({ children }: { children: React.ReactNode }) {
  const [stored, setStored] = useState<Set<string>>(() => new Set());
  const [viewing, setViewing] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const data = await apiFetch("/api/labels", { cache: "no-store" }).then((r) => r.json());
      if (data.success) setStored(new Set(data.labels.map(([id]: [string, string]) => id)));
    } catch {
      // Without the list, sub order numbers simply show as plain text.
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const value = useMemo<Labels>(
    () => ({ has: (id) => stored.has(id), view: setViewing, openUpload: () => setUploading(true), refresh }),
    [stored, refresh]
  );

  return (
    <LabelContext.Provider value={value}>
      {children}
      <LabelViewer subOrderNo={viewing} onClose={() => setViewing(null)} />
      <LabelUploadModal open={uploading} onClose={() => setUploading(false)} onSaved={refresh} />
    </LabelContext.Provider>
  );
}
