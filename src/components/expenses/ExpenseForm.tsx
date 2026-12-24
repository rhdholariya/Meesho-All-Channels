"use client";

import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Alert, Button, Checkbox, CurrencyInput, FormField, IconButton, Input, Modal, OverlayForm, Select, SubHeading, Textarea, useToast } from "@/components/ui";
import { calculateBill, CATEGORIES, PAYMENT_MODES, paymentState, UNITS } from "@/lib/expenses";
import { indiaToday } from "@/lib/payout-status";
import { formatCurrency } from "@/lib/utils";
import type { ExpenseRecord, SupplierRecord } from "@/services/expense.service";
import { FilePicker, type SavedFile } from "./FilePicker";
import { callApi, sendJson, uploadFile } from "./upload";

interface ItemRow {
  name: string;
  size: string;
  quantity: string;
  unit: string;
  rate: string;
  gstPercent: string;
}

interface PaymentRow {
  id?: string;
  date: string;
  amount: string;
  mode: string;
  paidFrom: string;
  reference: string;
  notes: string;
  saved: SavedFile[];
  added: File[];
}

const newItem = (): ItemRow => ({ name: "", size: "", quantity: "1", unit: "Pcs", rate: "", gstPercent: "0" });
const newPayment = (amount = ""): PaymentRow => ({ date: indiaToday(), amount, mode: "UPI", paidFrom: "", reference: "", notes: "", saved: [], added: [] });

const ITEM_GRID = "grid grid-cols-2 gap-2 rounded-lg border border-line bg-subtle p-3 sm:grid-cols-4 lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_90px_110px_130px_90px_120px_36px] lg:items-end";
const PAYMENT_GRID = "grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-[130px_150px_140px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_36px] lg:items-end";

export function ExpenseForm({
  expense,
  suppliers,
  payers,
  onClose,
  onSaved,
  onSupplierAdded,
}: {
  expense: ExpenseRecord | null;
  suppliers: SupplierRecord[];
  payers: string[];
  onClose: () => void;
  onSaved: () => void;
  onSupplierAdded: (supplier: SupplierRecord) => void;
}) {
  const toast = useToast();
  const [date, setDate] = useState(expense?.date ?? indiaToday());
  const [category, setCategory] = useState<string>(expense?.category ?? "Diapers");
  const [supplierId, setSupplierId] = useState(expense?.supplierId ?? "");
  const [supplierName, setSupplierName] = useState("");
  const [billNo, setBillNo] = useState(expense?.billNo ?? "");
  const [gstBill, setGstBill] = useState(expense?.gstBill ?? false);
  const [ratesIncludeGst, setRatesIncludeGst] = useState(expense?.ratesIncludeGst ?? false);
  const [otherCharges, setOtherCharges] = useState(expense?.otherCharges ? String(expense.otherCharges) : "");
  const [notes, setNotes] = useState(expense?.notes ?? "");
  const [items, setItems] = useState<ItemRow[]>(
    expense?.items.map((i) => ({ name: i.name, size: i.size, quantity: String(i.quantity), unit: i.unit, rate: String(i.rate), gstPercent: String(i.gstPercent) })) ?? [newItem()]
  );
  const [payments, setPayments] = useState<PaymentRow[]>(
    expense?.payments.map((p) => ({ id: p.id, date: p.date, amount: String(p.amount), mode: p.mode, paidFrom: p.paidFrom, reference: p.reference, notes: p.notes, saved: p.files, added: [] })) ?? []
  );
  const [billsSaved, setBillsSaved] = useState<SavedFile[]>(expense?.bills ?? []);
  const [billsAdded, setBillsAdded] = useState<File[]>([]);
  const [removedFiles, setRemovedFiles] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bill = useMemo(
    () => calculateBill(items.map((i) => ({ quantity: Number(i.quantity) || 0, rate: Number(i.rate) || 0, gstPercent: Number(i.gstPercent) || 0 })), ratesIncludeGst, Number(otherCharges) || 0),
    [items, ratesIncludeGst, otherCharges]
  );
  const state = paymentState(bill.total, payments.map((p) => ({ amount: Number(p.amount) || 0 })));
  const categories: string[] = CATEGORIES.includes(category as never) ? [...CATEGORIES] : [...CATEGORIES, category];

  const setItem = (index: number, change: Partial<ItemRow>) => setItems((rows) => rows.map((r, i) => (i === index ? { ...r, ...change } : r)));
  const setPayment = (index: number, change: Partial<PaymentRow>) => setPayments((rows) => rows.map((r, i) => (i === index ? { ...r, ...change } : r)));

  const addSupplier = async () => {
    const name = supplierName.trim();
    if (!name) return;
    setError(null);
    try {
      const { supplier } = await callApi("/api/expenses/suppliers", sendJson("POST", { name }));
      onSupplierAdded(supplier);
      setSupplierId(supplier.id);
      setSupplierName("");
    } catch (failure: any) {
      setError(failure.message);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    if (supplierName.trim()) return setError("Press Add to save the new supplier first, or clear the name");
    setSaving(true);
    try {
      const body = {
        date,
        category,
        supplierId: supplierId || null,
        billNo,
        gstBill,
        ratesIncludeGst,
        otherCharges: Number(otherCharges) || 0,
        notes,
        items: items.map((i) => ({ name: i.name, size: i.size, unit: i.unit, quantity: Number(i.quantity), rate: Number(i.rate), gstPercent: Number(i.gstPercent) || 0 })),
        payments: payments.map(({ saved: _saved, added: _added, amount, ...p }) => ({ ...p, amount: Number(amount) })),
      };
      const { expense: record } = await callApi<{ expense: ExpenseRecord }>(expense ? `/api/expenses/${expense.id}` : "/api/expenses", sendJson(expense ? "PUT" : "POST", body));

      // The expense is saved from here on, so a failed file must not look like a failed expense.
      const problems: string[] = [];
      const attempt = async (work: () => Promise<unknown>) => {
        try {
          await work();
        } catch (failure: any) {
          problems.push(failure.message);
        }
      };
      for (const id of removedFiles) await attempt(() => callApi(`/api/expenses/files/${id}`, { method: "DELETE" }));
      for (const file of billsAdded) await attempt(() => uploadFile(file, record.id));
      const open = [...record.payments];
      for (const row of payments) {
        const at = open.findIndex((p) =>
          row.id ? p.id === row.id : p.date === row.date && p.amount === Number(row.amount) && p.mode === row.mode && p.paidFrom === row.paidFrom.trim() && p.reference === row.reference.trim()
        );
        const saved = at >= 0 ? open.splice(at, 1)[0] : undefined;
        for (const file of row.added) {
          if (saved) await attempt(() => uploadFile(file, record.id, saved.id));
          else problems.push(`${file.name} could not be matched to its payment`);
        }
      }
      if (problems.length) toast.error(`The expense is saved, but some files are not: ${problems.join("; ")}. Open it and add them again.`);
      else toast.success(expense ? "Expense updated." : "Expense saved.");
      onSaved();
    } catch (failure: any) {
      setError(failure.message);
      setSaving(false);
    }
  };

  const footer = (
    <div className="flex w-full flex-wrap items-center justify-between gap-3">
      <div className="num flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span>Total <strong>{formatCurrency(bill.total)}</strong></span>
        <span>Paid <strong className="text-green-800">{formatCurrency(state.paid)}</strong></span>
        <span>
          {state.balance < 0 ? "Overpaid" : "Balance"}{" "}
          <strong className={state.balance ? "text-red-700" : "text-green-800"}>{formatCurrency(Math.abs(state.balance))}</strong>
        </span>
      </div>
      <div className="flex gap-2">
        <Button onClick={onClose} disabled={saving}>Cancel</Button>
        <Button type="submit" variant="primary" loading={saving}>{saving ? "Saving..." : "Save expense"}</Button>
      </div>
    </div>
  );

  return (
    <Modal open onClose={() => !saving && onClose()} size="xl" title={expense ? "Edit expense" : "Add expense"} description="Add the bill, its items and every payment you made for it.">
      <OverlayForm onSubmit={submit} footer={footer}>
        {error && <Alert tone="negative" title="Not saved">{error}</Alert>}

        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <FormField label="Bill date" required>{(ids) => <Input {...ids} type="date" required value={date} onChange={(e) => setDate(e.target.value)} />}</FormField>
          <FormField label="Category" required>
            {(ids) => (
              <Select {...ids} value={category} onChange={(e) => setCategory(e.target.value)}>
                {categories.map((c) => <option key={c}>{c}</option>)}
              </Select>
            )}
          </FormField>
          <FormField label="Supplier or transporter">
            {(ids) => (
              <Select {...ids} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                <option value="">Not selected</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            )}
          </FormField>
          <FormField label="New supplier">
            {(ids) => (
              <span className="flex gap-2">
                <Input
                  {...ids}
                  value={supplierName}
                  placeholder="Type a new name"
                  onChange={(e) => setSupplierName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    addSupplier();
                  }}
                />
                <Button onClick={addSupplier} disabled={!supplierName.trim()}>Add</Button>
              </span>
            )}
          </FormField>
          <FormField label="Bill number">{(ids) => <Input {...ids} value={billNo} maxLength={60} onChange={(e) => setBillNo(e.target.value)} />}</FormField>
          <div className="flex flex-col justify-center gap-2 pt-1">
            <Checkbox label="This is a GST bill" checked={gstBill} onChange={setGstBill} />
            <Checkbox label="Rates already include GST" checked={ratesIncludeGst} onChange={setRatesIncludeGst} />
          </div>
          <FormField label="Freight, loading or round off" hint="Use minus for a discount">
            {(ids) => <CurrencyInput {...ids} value={otherCharges} placeholder="0.00" onChange={(e) => setOtherCharges(e.target.value)} />}
          </FormField>
          <div>
            <p className="mb-1.5 text-sm font-medium">Bill copy</p>
            <FilePicker
              label="Upload bill"
              saved={billsSaved}
              added={billsAdded}
              onAdd={(f) => setBillsAdded((rows) => [...rows, ...f])}
              onRemoveAdded={(i) => setBillsAdded((rows) => rows.filter((_, n) => n !== i))}
              onRemoveSaved={(id) => {
                setBillsSaved((rows) => rows.filter((f) => f.id !== id));
                setRemovedFiles((ids) => [...ids, id]);
              }}
            />
          </div>
        </section>

        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <SubHeading>Items</SubHeading>
            <Button size="sm" icon={Plus} onClick={() => setItems((rows) => [...rows, newItem()])}>Add item</Button>
          </div>
          {items.map((item, i) => (
            <div key={i} className={ITEM_GRID}>
              <FormField label="Item" required className="col-span-2 sm:col-span-1">
                {(ids) => <Input {...ids} required value={item.name} placeholder="Baby diaper, packing bag..." onChange={(e) => setItem(i, { name: e.target.value })} />}
              </FormField>
              <FormField label="Size">{(ids) => <Input {...ids} value={item.size} placeholder="L, XXL, 10x14" onChange={(e) => setItem(i, { size: e.target.value })} />}</FormField>
              <FormField label="Quantity" required>
                {(ids) => <Input {...ids} type="number" min="0.001" step="0.001" required value={item.quantity} onChange={(e) => setItem(i, { quantity: e.target.value })} />}
              </FormField>
              <FormField label="Unit">
                {(ids) => (
                  <Select {...ids} value={item.unit} onChange={(e) => setItem(i, { unit: e.target.value })}>
                    {(UNITS.includes(item.unit as never) ? [...UNITS] : [...UNITS, item.unit]).map((u) => <option key={u}>{u}</option>)}
                  </Select>
                )}
              </FormField>
              <FormField label="Rate" required>{(ids) => <CurrencyInput {...ids} min="0" required value={item.rate} onChange={(e) => setItem(i, { rate: e.target.value })} />}</FormField>
              <FormField label="GST %">
                {(ids) => <Input {...ids} type="number" min="0" max="100" step="0.01" list="gst-rates" value={item.gstPercent} onChange={(e) => setItem(i, { gstPercent: e.target.value })} />}
              </FormField>
              <div className="lg:text-right">
                <p className="mb-1.5 text-sm font-medium">Amount</p>
                <p className="num flex h-9 items-center font-semibold lg:justify-end">{formatCurrency(bill.lines[i]?.amount)}</p>
              </div>
              <IconButton icon={Trash2} label="Remove item" tone="danger" disabled={items.length === 1} onClick={() => setItems((rows) => rows.filter((_, n) => n !== i))} />
            </div>
          ))}
          <datalist id="gst-rates">{["0", "5", "12", "18", "28"].map((r) => <option key={r} value={r} />)}</datalist>
          <p className="num text-right text-sm text-ink-2">
            Before GST {formatCurrency(bill.subtotal)}, GST {formatCurrency(bill.gst)}
            {bill.other !== 0 && `, other ${formatCurrency(bill.other)}`}
          </p>
        </section>

        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <SubHeading>Payments</SubHeading>
            <Button size="sm" icon={Plus} onClick={() => setPayments((rows) => [...rows, newPayment(state.balance > 0 ? String(state.balance) : "")])}>Add payment</Button>
          </div>
          {payments.length === 0 && (
            <p className="rounded-lg border border-dashed border-line-strong px-4 py-3 text-sm text-ink-2">
              Not paid yet. Add one payment for each person or method, for example Rahul&apos;s UPI, Archana&apos;s UPI and cash.
            </p>
          )}
          {payments.map((p, i) => (
            <div key={p.id ?? `new-${i}`} className="space-y-2 rounded-lg border border-line bg-subtle p-3">
              <div className={PAYMENT_GRID}>
                <FormField label="Amount" required>{(ids) => <CurrencyInput {...ids} min="0.01" required value={p.amount} onChange={(e) => setPayment(i, { amount: e.target.value })} />}</FormField>
                <FormField label="Paid on" required>{(ids) => <Input {...ids} type="date" required value={p.date} onChange={(e) => setPayment(i, { date: e.target.value })} />}</FormField>
                <FormField label="Method">
                  {(ids) => (
                    <Select {...ids} value={p.mode} onChange={(e) => setPayment(i, { mode: e.target.value })}>
                      {PAYMENT_MODES.map((m) => <option key={m}>{m}</option>)}
                    </Select>
                  )}
                </FormField>
                <FormField label="Paid by">{(ids) => <Input {...ids} list="payers" value={p.paidFrom} placeholder="Rahul, Archana..." onChange={(e) => setPayment(i, { paidFrom: e.target.value })} />}</FormField>
                <FormField label="UTR or reference">{(ids) => <Input {...ids} value={p.reference} onChange={(e) => setPayment(i, { reference: e.target.value })} />}</FormField>
                <FormField label="Note">{(ids) => <Input {...ids} value={p.notes} onChange={(e) => setPayment(i, { notes: e.target.value })} />}</FormField>
                <IconButton icon={Trash2} label="Remove payment" tone="danger" onClick={() => setPayments((rows) => rows.filter((_, n) => n !== i))} />
              </div>
              <FilePicker
                label="Screenshot (optional)"
                saved={p.saved}
                added={p.added}
                onAdd={(f) => setPayment(i, { added: [...p.added, ...f] })}
                onRemoveAdded={(n) => setPayment(i, { added: p.added.filter((_, x) => x !== n) })}
                onRemoveSaved={(id) => {
                  setPayment(i, { saved: p.saved.filter((f) => f.id !== id) });
                  setRemovedFiles((ids) => [...ids, id]);
                }}
              />
            </div>
          ))}
          <datalist id="payers">{payers.map((name) => <option key={name} value={name} />)}</datalist>
          {state.balance < 0 && <p className="text-sm font-medium text-red-700">Payments are {formatCurrency(-state.balance)} more than the bill total.</p>}
        </section>

        <FormField label="Notes">{(ids) => <Textarea {...ids} rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />}</FormField>
      </OverlayForm>
    </Modal>
  );
}
