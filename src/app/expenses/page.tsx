"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Eye, FileWarning, HandCoins, Landmark, Paperclip, Pencil, Percent, Plus, ReceiptIndianRupee, RefreshCw, Scale, Table2, Trash2, Wallet } from "lucide-react";
import { KpiCard, KpiGrid } from "@/components/dashboard/KpiCard";
import { ExpenseDetails, expenseTone } from "@/components/expenses/ExpenseDetails";
import { ExpenseForm } from "@/components/expenses/ExpenseForm";
import { SheetImport } from "@/components/expenses/SheetImport";
import { SupplierDialog } from "@/components/expenses/SupplierDialog";
import { callApi } from "@/components/expenses/upload";
import { PageHeader } from "@/components/shell/Header";
import {
  ActiveFilters,
  Alert,
  Button,
  Column,
  ContentSection,
  DataTable,
  DateRangePicker,
  FilterDropdown,
  FilterToolbar,
  IconButton,
  PageContainer,
  Pagination,
  SearchInput,
  StackedCell,
  StatusBadge,
  Tabs,
  Tag,
  useConfirm,
  useToast,
} from "@/components/ui";
import { sumRupees } from "@/lib/expenses";
import { useBusiness } from "@/components/business/BusinessProvider";
import { channelOf } from "@/lib/business";
import { formatCurrency, formatDateOnly, formatNumber } from "@/lib/utils";
import type { ExpenseRecord, SupplierRecord } from "@/services/expense.service";

interface Data {
  expenses: ExpenseRecord[];
  suppliers: SupplierRecord[];
  received: number;
}

const ANY_DATE = { start: "", end: "", period: "all", label: "" };
const unique = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
const payerOf = (p: { paidFrom: string; mode: string }) => (p.paidFrom ? `${p.paidFrom}, ${p.mode}` : p.mode);
const bold = (value: number, tone = "") => <span className={`num font-bold ${tone}`}>{formatCurrency(value)}</span>;

export default function ExpensesPage() {
  // Every label below names the channel of the business on screen.
  const { business } = useBusiness();
  const channel = channelOf(business.platform);
  const toast = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"all" | "category" | "suppliers" | "payers">("all");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("ALL");
  const [supplier, setSupplier] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [payer, setPayer] = useState("ALL");
  const [range, setRange] = useState(ANY_DATE);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [form, setForm] = useState<{ expense: ExpenseRecord | null } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [supplierForm, setSupplierForm] = useState<{ supplier: SupplierRecord | null } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await callApi<Data>("/api/expenses"));
    } catch (failure: any) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const all = useMemo(() => data?.expenses ?? [], [data]);
  const suppliers = data?.suppliers ?? [];
  const shown = useMemo(() => {
    const text = search.trim().toLowerCase();
    const words = (e: ExpenseRecord) => [e.category, e.supplier?.name, e.billNo, e.notes, ...e.items.flatMap((i) => [i.name, i.size]), ...e.payments.flatMap((p) => [p.paidFrom, p.reference])];
    return all.filter(
      (e) =>
        (category === "ALL" || e.category === category) &&
        (supplier === "ALL" || (e.supplierId ?? "NONE") === supplier) &&
        (status === "ALL" || e.status === status) &&
        (payer === "ALL" || e.payments.some((p) => payerOf(p) === payer)) &&
        (!range.start || e.date >= range.start) &&
        (!range.end || e.date <= range.end) &&
        (!text || words(e).some((v) => v?.toLowerCase().includes(text)))
    );
  }, [all, search, category, supplier, status, payer, range]);

  const payers = useMemo(() => unique(all.flatMap((e) => e.payments.map((p) => p.paidFrom))), [all]);
  const accounts = useMemo(() => unique(all.flatMap((e) => e.payments.map(payerOf))), [all]);
  const total = sumRupees(shown.map((e) => e.total));
  const paid = sumRupees(shown.map((e) => e.paid));
  const gst = sumRupees(shown.filter((e) => e.gstBill).map((e) => e.gstAmount));
  const missingBills = shown.filter((e) => e.gstBill && e.bills.length === 0).length;
  const cash = sumRupees([data?.received ?? 0, -sumRupees(all.map((e) => e.paid))]);
  const open = all.find((e) => e.id === openId) ?? null;
  const firstLoad = !data;

  const filter = (set: (v: string) => void) => (v: string) => {
    set(v);
    setPage(1);
  };
  const setDates = (next: typeof ANY_DATE) => {
    setRange(next);
    setPage(1);
  };
  const reset = () => {
    setSearch("");
    setCategory("ALL");
    setSupplier("ALL");
    setStatus("ALL");
    setPayer("ALL");
    setDates(ANY_DATE);
  };
  const chips = [
    ...(category !== "ALL" ? [{ id: "category", label: category, onRemove: () => filter(setCategory)("ALL") }] : []),
    ...(supplier !== "ALL" ? [{ id: "supplier", label: suppliers.find((s) => s.id === supplier)?.name ?? "No supplier", onRemove: () => filter(setSupplier)("ALL") }] : []),
    ...(status !== "ALL" ? [{ id: "status", label: status, onRemove: () => filter(setStatus)("ALL") }] : []),
    ...(payer !== "ALL" ? [{ id: "payer", label: payer, onRemove: () => filter(setPayer)("ALL") }] : []),
    ...(range.start ? [{ id: "date", label: range.label || "Dates", onRemove: () => setDates(ANY_DATE) }] : []),
  ];

  const columns: Column<ExpenseRecord>[] = [
    { key: "date", header: "Bill Date", cell: (e) => <span className="num font-medium">{formatDateOnly(e.date)}</span> },
    { key: "category", header: "Category", cell: (e) => <Tag>{e.category}</Tag> },
    { key: "supplier", header: "Supplier / Bill No.", cell: (e) => <StackedCell className="max-w-[200px]" primary={e.supplier?.name ?? "Not selected"} secondary={e.billNo && `Bill ${e.billNo}`} /> },
    {
      key: "items",
      header: "Items",
      cell: (e) => {
        const [first] = e.items;
        if (!first) return "-";
        const more = e.items.length > 1 ? `, +${e.items.length - 1} more` : "";
        return <StackedCell className="max-w-[240px]" primary={[first.name, first.size].filter(Boolean).join(", ")} secondary={`${formatNumber(first.quantity)} ${first.unit}${more}`} />;
      },
    },
    { key: "status", header: "Status", cell: (e) => <StatusBadge status={e.status} tone={expenseTone(e.status)} /> },
    { key: "gst", header: "GST", align: "right", cell: (e) => <span className="num">{formatCurrency(e.gstAmount)}</span> },
    { key: "total", header: "Total", align: "right", cell: (e) => bold(e.total) },
    { key: "paid", header: "Paid", align: "right", cell: (e) => bold(e.paid, "text-green-800") },
    { key: "balance", header: "Balance", align: "right", cell: (e) => bold(e.balance, e.balance > 0 ? "text-red-700" : "text-ink-3") },
    {
      key: "by",
      header: "Paid By",
      cell: (e) => (
        <StackedCell
          className="max-w-[200px]"
          primary={e.payments[0] ? payerOf(e.payments[0]) : "-"}
          secondary={e.payments.length > 1 && `+${e.payments.length - 1} more ${e.payments.length === 2 ? "payment" : "payments"}`}
        />
      ),
    },
    {
      key: "bill",
      header: "Bill",
      cell: (e) => {
        if (e.bills.length) {
          return (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-green-800">
              <Paperclip className="h-3.5 w-3.5" aria-hidden />
              Uploaded
            </span>
          );
        }
        return e.gstBill ? <span className="text-xs font-medium text-red-700">Missing</span> : <span className="text-ink-3">-</span>;
      },
    },
    {
      key: "action",
      header: "Action",
      align: "right",
      pinned: true,
      cell: (e) => (
        <span className="inline-flex gap-1.5">
          <Button size="sm" icon={Eye} onClick={() => setOpenId(e.id)}>View</Button>
          <Button size="sm" icon={Pencil} onClick={() => setForm({ expense: e })}>Edit</Button>
        </span>
      ),
    },
  ];

  const group = (keys: string[], match: (e: ExpenseRecord, key: string) => boolean) =>
    keys
      .map((key) => {
        const rows = shown.filter((e) => match(e, key));
        return {
          key,
          count: rows.length,
          total: sumRupees(rows.map((e) => e.total)),
          gst: sumRupees(rows.map((e) => e.gstAmount)),
          paid: sumRupees(rows.map((e) => e.paid)),
          balance: sumRupees(rows.map((e) => e.balance)),
        };
      })
      .sort((a, b) => b.total - a.total);
  type Group = ReturnType<typeof group>[number];
  const moneyColumns: Column<Group>[] = [
    { key: "count", header: "Bills", align: "right", cell: (g) => <span className="num">{formatNumber(g.count)}</span> },
    { key: "gst", header: "GST", align: "right", cell: (g) => <span className="num">{formatCurrency(g.gst)}</span> },
    { key: "total", header: "Total", align: "right", cell: (g) => bold(g.total) },
    { key: "paid", header: "Paid", align: "right", cell: (g) => bold(g.paid, "text-green-800") },
    { key: "balance", header: "Balance", align: "right", cell: (g) => bold(g.balance, g.balance > 0 ? "text-red-700" : "text-ink-3") },
  ];
  const supplierOf = (g: Group) => suppliers.find((s) => s.id === g.key)!;
  const supplierColumns: Column<Group>[] = [
    { key: "name", header: "Supplier", cell: (g) => <StackedCell primary={<span className="font-medium">{supplierOf(g).name}</span>} secondary={supplierOf(g).phone} /> },
    { key: "gstin", header: "GSTIN", cell: (g) => <span className="num">{supplierOf(g).gstin || "-"}</span> },
    ...moneyColumns,
    {
      key: "action",
      header: "Action",
      align: "right",
      pinned: true,
      cell: (g) => {
        const s = supplierOf(g);
        return (
          <span className="inline-flex items-center gap-1.5">
            <Button
              size="sm"
              icon={Eye}
              onClick={() => {
                filter(setSupplier)(s.id);
                setView("all");
              }}
            >
              Bills
            </Button>
            <Button size="sm" icon={Pencil} onClick={() => setSupplierForm({ supplier: s })}>Edit</Button>
            <IconButton size="sm" icon={Trash2} tone="danger" label={`Delete ${s.name}`} onClick={() => removeSupplier(s)} />
          </span>
        );
      },
    },
  ];

  const payments = shown.flatMap((e) => e.payments).filter((p) => payer === "ALL" || payerOf(p) === payer);
  const payerRows = unique(payments.map(payerOf))
    .map((key) => {
      const rows = payments.filter((p) => payerOf(p) === key);
      return { key, count: rows.length, total: sumRupees(rows.map((p) => p.amount)), last: rows.map((p) => p.date).sort().pop()! };
    })
    .sort((a, b) => b.total - a.total);
  const payerColumns: Column<(typeof payerRows)[number]>[] = [
    { key: "key", header: "Paid By", cell: (p) => <span className="font-medium">{p.key}</span> },
    { key: "count", header: "Payments", align: "right", cell: (p) => <span className="num">{formatNumber(p.count)}</span> },
    { key: "last", header: "Last Payment", cell: (p) => <span className="num">{formatDateOnly(p.last)}</span> },
    { key: "total", header: "Total Paid", align: "right", cell: (p) => bold(p.total, "text-green-800") },
  ];

  const removeSupplier = async (s: SupplierRecord) => {
    const ok = await confirm({ title: `Delete ${s.name}?`, message: "A supplier with saved bills cannot be deleted. This cannot be undone.", confirmLabel: "Delete supplier" });
    if (!ok) return;
    try {
      await callApi(`/api/expenses/suppliers/${s.id}`, { method: "DELETE" });
      toast.success("Supplier deleted.");
      load();
    } catch (failure: any) {
      toast.error(failure.message);
    }
  };

  const removeExpense = async (id: string) => {
    try {
      await callApi(`/api/expenses/${id}`, { method: "DELETE" });
      setOpenId(null);
      toast.success("Expense deleted.");
      load();
    } catch (failure: any) {
      toast.error(failure.message);
    }
  };

  const keepSupplier = (s: SupplierRecord) =>
    setData((d) => d && { ...d, suppliers: [...d.suppliers.filter((x) => x.id !== s.id), s].sort((a, b) => a.name.localeCompare(b.name)) });

  return (
    <>
      <PageHeader title="Expenses & Purchases" description="Track every bill, GST, supplier and payment in one place" />
      <PageContainer>
        {error && (
          <Alert tone="negative" title={data ? "Expenses could not be refreshed" : "Expenses could not be loaded"} action={<Button size="sm" onClick={load}>Try again</Button>}>
            {error}
          </Alert>
        )}

        <KpiGrid>
          <KpiCard label="Total Expenses" icon={ReceiptIndianRupee} color="red" loading={firstLoad} value={formatCurrency(total)} description={`${formatNumber(shown.length)} bills`} />
          <KpiCard label="Paid" icon={Wallet} color="green" loading={firstLoad} value={formatCurrency(paid)} description="All people and methods" />
          <KpiCard label="Balance to Pay" icon={HandCoins} color="amber" loading={firstLoad} value={formatCurrency(sumRupees([total, -paid]))} description={`${formatNumber(shown.filter((e) => e.balance > 0).length)} bills not fully paid`} />
          <KpiCard label="GST on Bills" icon={Percent} color="indigo" loading={firstLoad} value={formatCurrency(gst)} description={missingBills ? `${missingBills} GST bills not uploaded` : "GST bills only"} />
          <KpiCard label="Received - Paid" icon={cash < 0 ? Scale : Landmark} color={cash < 0 ? "red" : "teal"} loading={firstLoad} value={`${cash > 0 ? "+" : ""}${formatCurrency(cash)}`} description={`${channel.name} paid ${formatCurrency(data?.received)}`} />
        </KpiGrid>

        <ContentSection>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <SearchInput label="Search expenses" placeholder="Search supplier, item, bill no., payer, UTR..." value={search} onChange={filter(setSearch)} className="min-w-0 flex-1 basis-64 sm:max-w-md" />
            <div className="flex flex-wrap gap-2">
              <Button icon={Table2} onClick={() => setSheet(true)} disabled={firstLoad}>Add from sheet</Button>
              <Button variant="primary" icon={Plus} onClick={() => setForm({ expense: null })} disabled={firstLoad}>Add expense</Button>
              <IconButton icon={RefreshCw} label="Refresh" tone="outline" spin={loading} onClick={load} />
            </div>
          </div>
          <FilterToolbar>
            <DateRangePicker startDate={range.start} endDate={range.end} period={range.period} onApply={(start, end, period, label) => setDates({ start, end, period, label })} onClear={() => setDates(ANY_DATE)} />
            <FilterDropdown label="Category" value={category} onChange={filter(setCategory)} allLabel="All Categories" options={unique(all.map((e) => e.category)).map((c) => ({ value: c, label: c }))} />
            <FilterDropdown label="Supplier" value={supplier} onChange={filter(setSupplier)} allLabel="All Suppliers" options={[...suppliers.map((s) => ({ value: s.id, label: s.name })), { value: "NONE", label: "No supplier" }]} />
            <FilterDropdown label="Status" value={status} onChange={filter(setStatus)} allLabel="All Statuses" options={["Paid", "Partially Paid", "Unpaid"].map((s) => ({ value: s, label: s }))} />
            <FilterDropdown label="Paid by" value={payer} onChange={filter(setPayer)} allLabel="Paid by anyone" options={accounts.map((a) => ({ value: a, label: a }))} />
          </FilterToolbar>
          <ActiveFilters chips={chips} onReset={reset} />
          <Tabs
            label="Expense views"
            className="border-t border-line px-4"
            value={view}
            onChange={setView}
            items={[
              { id: "all", label: "All Bills", count: shown.length },
              { id: "category", label: "By Category" },
              { id: "suppliers", label: "Suppliers", count: suppliers.length },
              { id: "payers", label: "Paid By" },
            ]}
          />

          {view === "all" && (
            <>
              <DataTable
                label="Expenses"
                columns={columns}
                rows={shown.slice((page - 1) * limit, page * limit)}
                rowKey={(e) => e.id}
                rowTone={(e) => (e.status === "Unpaid" ? "negative" : e.status === "Partially Paid" ? "warning" : undefined)}
                loading={loading}
                empty={{
                  icon: ReceiptIndianRupee,
                  title: firstLoad ? "Expenses are not loaded" : all.length ? "No expenses match" : "No expenses yet",
                  description: firstLoad ? "Use Try again above." : all.length ? "Try a different search or filter." : "Add your first bill, or paste your old sheet.",
                }}
              />
              <Pagination
                page={page}
                pageSize={limit}
                total={shown.length}
                onPage={setPage}
                onPageSize={(n) => {
                  setLimit(n);
                  setPage(1);
                }}
                noun="bills"
              />
            </>
          )}
          {view === "category" && (
            <DataTable
              label="Expenses by category"
              columns={[{ key: "key", header: "Category", cell: (g: Group) => <Tag>{g.key}</Tag> }, ...moneyColumns]}
              rows={group(unique(shown.map((e) => e.category)), (e, k) => e.category === k)}
              rowKey={(g) => g.key}
              loading={firstLoad && !error}
              empty={{ icon: ReceiptIndianRupee, title: "No expenses" }}
            />
          )}
          {view === "suppliers" && (
            <>
              <div className="flex justify-end px-4 py-3">
                <Button size="sm" icon={Plus} onClick={() => setSupplierForm({ supplier: null })} disabled={firstLoad}>Add supplier</Button>
              </div>
              <DataTable
                label="Suppliers"
                columns={supplierColumns}
                rows={group(suppliers.map((s) => s.id), (e, k) => e.supplierId === k)}
                rowKey={(g) => g.key}
                loading={firstLoad && !error}
                empty={{ icon: FileWarning, title: "No suppliers yet", description: "Add the people you buy from and your transporters." }}
              />
            </>
          )}
          {view === "payers" && (
            <DataTable label="Payments by person" columns={payerColumns} rows={payerRows} rowKey={(p) => p.key} loading={firstLoad && !error} empty={{ icon: Wallet, title: "No payments yet" }} />
          )}
        </ContentSection>
      </PageContainer>

      {open && !form && <ExpenseDetails expense={open} onClose={() => setOpenId(null)} onEdit={() => setForm({ expense: open })} onDelete={() => removeExpense(open.id)} />}
      {form && data && (
        <ExpenseForm
          expense={form.expense}
          suppliers={suppliers}
          payers={payers}
          onClose={() => setForm(null)}
          onSupplierAdded={keepSupplier}
          onSaved={() => {
            setForm(null);
            load();
          }}
        />
      )}
      {sheet && (
        <SheetImport
          payers={payers}
          onClose={() => setSheet(false)}
          onSaved={() => {
            setSheet(false);
            load();
          }}
        />
      )}
      {supplierForm && (
        <SupplierDialog
          supplier={supplierForm.supplier}
          onClose={() => setSupplierForm(null)}
          onSaved={(s) => {
            setSupplierForm(null);
            keepSupplier(s);
            load();
          }}
        />
      )}
    </>
  );
}
