"use client";

import { useState } from "react";
import { Alert, Button, FormField, Input, Modal, OverlayForm, Textarea, useToast } from "@/components/ui";
import type { SupplierRecord } from "@/services/expense.service";
import { callApi, sendJson } from "./upload";

export function SupplierDialog({ supplier, onClose, onSaved }: { supplier: SupplierRecord | null; onClose: () => void; onSaved: (supplier: SupplierRecord) => void }) {
  const toast = useToast();
  const [form, setForm] = useState({
    name: supplier?.name ?? "",
    phone: supplier?.phone ?? "",
    gstin: supplier?.gstin ?? "",
    address: supplier?.address ?? "",
    notes: supplier?.notes ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const result = await callApi(supplier ? `/api/expenses/suppliers/${supplier.id}` : "/api/expenses/suppliers", sendJson(supplier ? "PUT" : "POST", form));
      toast.success("Supplier saved.");
      onSaved(result.supplier);
    } catch (failure: any) {
      setError(failure.message);
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={() => !saving && onClose()} size="md" title={supplier ? "Edit supplier" : "Add supplier"}>
      <OverlayForm
        onSubmit={submit}
        footer={
          <>
            <Button onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="primary" loading={saving}>Save supplier</Button>
          </>
        }
      >
        {error && <Alert tone="negative" title="Not saved">{error}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Name" required>{(ids) => <Input {...ids} required value={form.name} onChange={set("name")} />}</FormField>
          <FormField label="Phone">{(ids) => <Input {...ids} value={form.phone} onChange={set("phone")} />}</FormField>
          <FormField label="GSTIN">{(ids) => <Input {...ids} value={form.gstin} maxLength={15} className="uppercase" onChange={set("gstin")} />}</FormField>
          <FormField label="Address">{(ids) => <Input {...ids} value={form.address} onChange={set("address")} />}</FormField>
        </div>
        <FormField label="Notes">{(ids) => <Textarea {...ids} rows={2} value={form.notes} onChange={set("notes")} />}</FormField>
      </OverlayForm>
    </Modal>
  );
}
