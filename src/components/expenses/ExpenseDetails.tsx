"use client";

import { Pencil, Trash2 } from "lucide-react";
import { Button, Column, DataTable, DetailList, Drawer, FinancialSummary, OverlayBody, OverlayFooter, StatusBadge, SubHeading, useConfirm } from "@/components/ui";
import type { ExpenseStatus } from "@/lib/expenses";
import { formatCurrency, formatDateOnly, formatNumber } from "@/lib/utils";
import type { ExpenseRecord } from "@/services/expense.service";
import { FileLink } from "./FilePicker";

export const expenseTone = (status: ExpenseStatus) => (status === "Paid" ? "positive" : status === "Unpaid" ? "negative" : "warning") as "positive" | "negative" | "warning";

const itemColumns: Column<ExpenseRecord["items"][number]>[] = [
  {
    key: "name",
    header: "Item",
    wrap: true,
    cell: (i) => (
      <>
        <span className="font-medium">{i.name}</span>
        {i.size && <span className="block text-xs text-ink-2">Size {i.size}</span>}
      </>
    ),
  },
  { key: "qty", header: "Quantity", align: "right", cell: (i) => <span className="num">{formatNumber(i.quantity)} {i.unit}</span> },
  { key: "rate", header: "Rate", align: "right", cell: (i) => <span className="num">{formatCurrency(i.rate)}</span> },
  { key: "gst", header: "GST", align: "right", cell: (i) => <span className="num">{i.gstPercent}%</span> },
  { key: "amount", header: "Amount", align: "right", cell: (i) => <span className="num font-semibold">{formatCurrency(i.amount)}</span> },
];

export function ExpenseDetails({ expense, onClose, onEdit, onDelete }: { expense: ExpenseRecord; onClose: () => void; onEdit: () => void; onDelete: () => Promise<void> }) {
  const confirm = useConfirm();
  const remove = async () => {
    const files = expense.bills.length + expense.payments.reduce((n, p) => n + p.files.length, 0);
    const ok = await confirm({
      title: "Delete this expense?",
      message: `${formatCurrency(expense.total)} on ${formatDateOnly(expense.date)}, with ${expense.payments.length} payment(s) and ${files} file(s), will be deleted for good. This cannot be undone.`,
      confirmLabel: "Delete expense",
    });
    if (ok) await onDelete();
  };

  return (
    <Drawer
      open
      onClose={onClose}
      title={expense.supplier?.name ?? expense.items[0]?.name ?? expense.category}
      description={`${expense.category}, ${formatDateOnly(expense.date)}${expense.billNo ? `, bill ${expense.billNo}` : ""}`}
      footer={
        <OverlayFooter className="justify-between">
          <Button variant="danger" icon={Trash2} onClick={remove}>Delete</Button>
          <span className="flex gap-2">
            <Button onClick={onClose}>Close</Button>
            <Button variant="primary" icon={Pencil} onClick={onEdit}>Edit or add payment</Button>
          </span>
        </OverlayFooter>
      }
    >
      <OverlayBody className="space-y-6">
        <div className="flex items-center justify-between gap-3 rounded-lg border border-line bg-subtle p-4">
          <span className="num text-2xl font-bold">{formatCurrency(expense.total)}</span>
          <StatusBadge status={expense.status} tone={expenseTone(expense.status)} />
        </div>
        <FinancialSummary
          className="rounded-lg border border-line px-4 py-1"
          rows={[
            { label: "Before GST", value: formatCurrency(expense.subtotal) },
            { label: "GST", value: formatCurrency(expense.gstAmount) },
            ...(expense.otherCharges ? [{ label: "Freight, loading or round off", value: formatCurrency(expense.otherCharges) }] : []),
            { label: "Total", value: formatCurrency(expense.total), strong: true },
            { label: "Paid", value: <span className="text-green-800">{formatCurrency(expense.paid)}</span> },
            { label: "Balance to pay", value: <span className={expense.balance > 0 ? "font-semibold text-red-700" : undefined}>{formatCurrency(expense.balance)}</span>, strong: true },
          ]}
        />
        <section className="space-y-2">
          <SubHeading>Items</SubHeading>
          <div className="overflow-hidden rounded-lg border border-line">
            <DataTable compact label="Items" columns={itemColumns} rows={expense.items} rowKey={(_, i) => String(i)} empty={{ title: "No items" }} />
          </div>
        </section>
        <section className="space-y-2">
          <SubHeading>Payments</SubHeading>
          {expense.payments.length === 0 ? (
            <p className="text-sm text-ink-2">Nothing has been paid yet.</p>
          ) : (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {expense.payments.map((p) => (
                <li key={p.id} className="space-y-1.5 px-4 py-3 text-sm">
                  <div className="flex justify-between gap-3">
                    <span className="font-medium">{[p.paidFrom, p.mode].filter(Boolean).join(", ")}</span>
                    <span className="num font-semibold text-green-800">{formatCurrency(p.amount)}</span>
                  </div>
                  <p className="num text-xs text-ink-2">
                    {formatDateOnly(p.date)}
                    {p.reference && `, ref ${p.reference}`}
                    {p.notes && `, ${p.notes}`}
                  </p>
                  {p.files.length > 0 && <div className="flex flex-wrap gap-2">{p.files.map((f) => <FileLink key={f.id} file={f} />)}</div>}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="space-y-2">
          <SubHeading>Bill copy</SubHeading>
          {expense.bills.length ? (
            <div className="flex flex-wrap gap-2">{expense.bills.map((f) => <FileLink key={f.id} file={f} />)}</div>
          ) : (
            <p className="text-sm text-ink-2">{expense.gstBill ? "The GST bill has not been uploaded yet." : "No bill uploaded."}</p>
          )}
        </section>
        <DetailList
          items={[
            { label: "Supplier", value: expense.supplier?.name ?? "Not selected" },
            { label: "Supplier GSTIN", value: expense.supplier?.gstin || "-" },
            { label: "Bill number", value: expense.billNo || "-" },
            { label: "GST bill", value: expense.gstBill ? (expense.ratesIncludeGst ? "Yes, rates include GST" : "Yes, GST added to rates") : "No" },
            ...(expense.notes ? [{ label: "Notes", value: expense.notes, wide: true }] : []),
          ]}
        />
      </OverlayBody>
    </Drawer>
  );
}
