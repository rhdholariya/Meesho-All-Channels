"use client";

import { useMemo, useState } from "react";
import { Alert, Button, Column, DataTable, FormField, Input, Modal, OverlayForm, Select, Textarea, useToast } from "@/components/ui";
import { CATEGORIES, parseSheet, PAYMENT_MODES, sumRupees, type SheetRow } from "@/lib/expenses";
import { indiaToday } from "@/lib/payout-status";
import { formatCurrency, formatNumber } from "@/lib/utils";
import { callApi, sendJson } from "./upload";

/** Brings the old Amount and Details sheet into the app. */
export function SheetImport({ payers, onClose, onSaved }: { payers: string[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [date, setDate] = useState(indiaToday());
  const [mode, setMode] = useState("UPI");
  const [paidFrom, setPaidFrom] = useState("");
  const [changed, setChanged] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { rows, skipped } = useMemo(() => parseSheet(text), [text]);
  const total = sumRupees(rows.map((r) => r.amount));
  const categoryOf = (r: SheetRow) => changed[r.line] ?? r.category;

  const columns: Column<SheetRow>[] = [
    { key: "details", header: "Details", wrap: true, cell: (r) => r.details },
    {
      key: "category",
      header: "Category",
      cell: (r) => (
        <Select aria-label={`Category of ${r.details}`} className="h-8" value={categoryOf(r)} onChange={(e) => setChanged((c) => ({ ...c, [r.line]: e.target.value }))}>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </Select>
      ),
    },
    { key: "amount", header: "Amount", align: "right", cell: (r) => <span className="num font-semibold">{formatCurrency(r.amount)}</span> },
  ];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rows.length || saving) return;
    setSaving(true);
    setError(null);
    try {
      const body = { date, mode, paidFrom, rows: rows.map((r) => ({ amount: r.amount, details: r.details, category: categoryOf(r) })) };
      const { added } = await callApi("/api/expenses/bulk", sendJson("POST", body));
      toast.success(`${added} expenses added.`);
      onSaved();
    } catch (failure: any) {
      setError(failure.message);
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={() => !saving && onClose()} size="lg" title="Add from your old sheet" description="Copy the Amount and Details columns in your sheet and paste them here. Check the total before saving.">
      <OverlayForm
        onSubmit={submit}
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <span className="num text-sm">{formatNumber(rows.length)} rows, <strong>{formatCurrency(total)}</strong></span>
            <span className="flex gap-2">
              <Button onClick={onClose} disabled={saving}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={!rows.length} loading={saving}>Add {rows.length || ""} expenses</Button>
            </span>
          </div>
        }
      >
        {error && <Alert tone="negative" title="Nothing was added">{error}</Alert>}
        <FormField label="Rows from your sheet" required>
          {(ids) => (
            <Textarea
              {...ids}
              rows={6}
              className="num"
              value={text}
              placeholder={"1710\tdiaper\n22680\tnew diaper 12 bora\n260\trapido tempo"}
              onChange={(e) => {
                setText(e.target.value);
                setChanged({});
              }}
            />
          )}
        </FormField>
        <div className="grid gap-3 sm:grid-cols-3">
          <FormField label="Date for all rows" required hint="Your sheet has no dates; edit any row later">
            {(ids) => <Input {...ids} type="date" required value={date} onChange={(e) => setDate(e.target.value)} />}
          </FormField>
          <FormField label="Method for all rows">
            {(ids) => (
              <Select {...ids} value={mode} onChange={(e) => setMode(e.target.value)}>
                {PAYMENT_MODES.map((m) => <option key={m}>{m}</option>)}
              </Select>
            )}
          </FormField>
          <FormField label="Paid by">{(ids) => <Input {...ids} list="sheet-payers" value={paidFrom} placeholder="Leave empty if mixed" onChange={(e) => setPaidFrom(e.target.value)} />}</FormField>
          <datalist id="sheet-payers">{payers.map((p) => <option key={p} value={p} />)}</datalist>
        </div>
        {skipped.length > 0 && (
          <Alert tone="warning" title={`${skipped.length} rows will be skipped`}>
            {skipped.slice(0, 5).map((s) => `Line ${s.line}: ${s.text.slice(0, 40)}`).join("; ")}
          </Alert>
        )}
        {rows.length > 0 && (
          <div className="overflow-hidden rounded-lg border border-line">
            <DataTable compact label="Rows to add" columns={columns} rows={rows} rowKey={(r) => String(r.line)} maxHeight="max-h-72" empty={{ title: "No rows" }} />
          </div>
        )}
      </OverlayForm>
    </Modal>
  );
}
