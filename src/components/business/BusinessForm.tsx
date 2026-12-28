"use client";

import { useState } from "react";
import { Alert, Button, FormField, Input, Modal, OverlayForm, Select } from "@/components/ui";
import { apiFetch } from "@/lib/api-client";
import { CHANNELS, PLATFORMS, PLATFORM_NAMES, type Business, type Platform } from "@/lib/business";

export const SUPPLIER_ID_HINT =
  "The number at the start of your Meesho report file names. Files from any other supplier are refused.";

export function BusinessForm({ onSaved, onCancel }: { onSaved: (business: Business) => void; onCancel?: () => void }) {
  const [form, setForm] = useState({ businessName: "", platform: "MEESHO" as Platform, supplierId: "", ownerName: "", city: "", businessGstin: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    const data = await apiFetch("/api/businesses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, supplierId: form.platform === "MEESHO" ? form.supplierId : "" }),
    })
      .then((r) => r.json())
      .catch(() => null);
    setSaving(false);
    if (data?.success) onSaved(data.business);
    else setError(data?.error || "Could not reach the server. Please try again.");
  };

  return (
    <OverlayForm
      onSubmit={save}
      footer={
        <>
          {onCancel && <Button onClick={onCancel} disabled={saving}>Cancel</Button>}
          <Button type="submit" variant="primary" loading={saving}>Add Business</Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField label="Business Name" required>
          {(ids) => <Input {...ids} data-autofocus required maxLength={120} value={form.businessName} onChange={set("businessName")} placeholder="Aruhi Traders" />}
        </FormField>
        <FormField label="Platform" required hint="Cannot be changed later">
          {(ids) => (
            <Select {...ids} value={form.platform} onChange={set("platform")}>
              {PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_NAMES[p]}</option>)}
            </Select>
          )}
        </FormField>
        {form.platform === "MEESHO" && (
          <FormField label={`${PLATFORM_NAMES[form.platform]} ${CHANNELS[form.platform].sellerIdLabel}`} hint={SUPPLIER_ID_HINT} className="sm:col-span-2">
            {(ids) => <Input {...ids} inputMode="numeric" className="num" value={form.supplierId} onChange={set("supplierId")} placeholder="Leave empty to take it from the first report" />}
          </FormField>
        )}
        <FormField label="Owner Name">{(ids) => <Input {...ids} maxLength={120} value={form.ownerName} onChange={set("ownerName")} />}</FormField>
        <FormField label="City">{(ids) => <Input {...ids} maxLength={80} value={form.city} onChange={set("city")} />}</FormField>
        <FormField label="GSTIN" className="sm:col-span-2">{(ids) => <Input {...ids} className="num uppercase" maxLength={15} value={form.businessGstin} onChange={set("businessGstin")} />}</FormField>
      </div>
      {error && <Alert tone="negative">{error}</Alert>}
    </OverlayForm>
  );
}

export function AddBusinessModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (business: Business) => void }) {
  return (
    <Modal open={open} onClose={onClose} size="md" title="Add Business" description="It starts empty. Its orders, payments, products and expenses are kept apart from your other businesses.">
      <BusinessForm onSaved={onSaved} onCancel={onClose} />
    </Modal>
  );
}
