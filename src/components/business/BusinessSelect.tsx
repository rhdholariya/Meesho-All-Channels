"use client";

import { Alert, FormField, Select } from "@/components/ui";
import { businessLabel, canUploadReports, uploadNotSupported } from "@/lib/business";
import { useBusiness } from "./BusinessProvider";

const ADD = "add";

/** Chooses the business an upload is saved under, with a way to add a new one. */
export function BusinessSelect({ value, onChange, disabled }: { value: string; onChange: (id: string) => void; disabled?: boolean }) {
  const { businesses, add } = useBusiness();
  const chosen = businesses.find((b) => b.id === value);

  const change = async (next: string) => {
    if (next !== ADD) return onChange(next);
    const created = await add();
    if (created) onChange(created.id);
  };

  return (
    <div className="space-y-3">
      <FormField label="Upload to business" required className="sm:max-w-sm">
        {(ids) => (
          <Select {...ids} value={value} disabled={disabled} onChange={(e) => change(e.target.value)}>
            {businesses.map((b) => <option key={b.id} value={b.id}>{businessLabel(b)}</option>)}
            <option value={ADD}>+ Add a new business...</option>
          </Select>
        )}
      </FormField>
      {chosen && !canUploadReports(chosen) && <Alert tone="warning">{uploadNotSupported(chosen)}</Alert>}
    </div>
  );
}
