"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft, CreditCard, ExternalLink } from "lucide-react";
import { SubOrderId } from "@/components/labels/SubOrderId";
import { PageHeader } from "@/components/shell/Header";
import {
  Alert,
  Column,
  ContentSection,
  CurrencyDisplay,
  DataTable,
  DateCell,
  FilterDropdown,
  LinkButton,
  MetricCard,
  MetricGroup,
  PageContainer,
  Pagination,
  ProfitIndicator,
  SearchInput,
  StackedCell,
  StatusBadge,
  Tag,
} from "@/components/ui";
import { formatCurrency, formatDateOnly, formatNumber } from "@/lib/utils";
import type { PayoutOrder } from "@/services/payout.service";
import { apiFetch } from "@/lib/api-client";

const sum = (rows: PayoutOrder[], key: "sale" | "saleReturn" | "shipping" | "returnShipping" | "tax" | "claims" | "otherAdjustments" | "settlement") =>
  rows.reduce((total, r) => total + r[key], 0);

const unique = (values: string[]) => [...new Set(values)].sort();

function PayoutDetails() {
  const { date } = useParams<{ date: string }>();
  const status = useSearchParams().get("status") ?? "";
  const [orders, setOrders] = useState<PayoutOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [orderStatus, setOrderStatus] = useState("ALL");
  const [sku, setSku] = useState("ALL");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);

  useEffect(() => {
    let current = true;
    apiFetch(`/api/payments/payouts?${new URLSearchParams({ date, status })}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!current) return;
        if (d.success) setOrders(d.orders);
        else setError(d.error);
      })
      .catch(() => current && setError("The payment could not be loaded. Check your connection and try again."));
    return () => {
      current = false;
    };
  }, [date, status]);

  const all = useMemo(() => orders ?? [], [orders]);
  const shown = useMemo(() => {
    const text = search.trim().toLowerCase();
    return all.filter(
      (o) =>
        (orderStatus === "ALL" || o.orderStatus === orderStatus) &&
        (sku === "ALL" || o.supplierSku === sku) &&
        (!text || [o.subOrderNo, o.supplierSku, o.productName].some((v) => v.toLowerCase().includes(text)))
    );
  }, [all, search, orderStatus, sku]);

  const neftIds = unique(all.flatMap((o) => o.neftId ?? []));
  const title = date === "unscheduled" ? "Unscheduled payments" : `Payment on ${formatDateOnly(date)}`;
  const filtered = shown.length !== all.length;
  const loading = !orders && !error;
  const onFilter = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };

  const columns: Column<PayoutOrder>[] = [
    { key: "date", header: "Order Date", cell: (o) => <DateCell value={o.orderDate} /> },
    { key: "id", header: "Sub Order ID", cell: (o) => <SubOrderId value={o.subOrderNo} className="max-w-[240px]" /> },
    { key: "sku", header: "SKU", cell: (o) => <Tag title={o.productName}>{o.supplierSku}</Tag> },
    { key: "qty", header: "Qty", align: "right", cell: (o) => <span className="num">{o.quantity}</span> },
    { key: "status", header: "Order Status", cell: (o) => <StatusBadge status={o.orderStatus} tone={o.orderStatus === "Return" ? "negative" : o.orderStatus === "RTO" ? "warning" : undefined} /> },
    {
      key: "settlement",
      header: "Settlement",
      align: "right",
      highlight: true,
      cell: (o) => (
        <StackedCell
          primary={<ProfitIndicator bold value={o.settlement} signed={false} />}
          secondary={
            o.otherPayments.length > 0 && (
              <span title={o.otherPayments.map((p) => `${p.status} ${p.date ? formatDateOnly(p.date) : "no date"}: ${formatCurrency(p.amount)}${p.neftId ? `, NEFT ID ${p.neftId}` : ""}`).join("\n")}>
                + {o.otherPayments.length} other {o.otherPayments.length === 1 ? "payment" : "payments"} ({formatCurrency(o.otherPayments.reduce((t, p) => t + p.amount, 0))})
              </span>
            )
          }
        />
      ),
    },
    { key: "sale", header: "Sale Amount", align: "right", cell: (o) => <CurrencyDisplay value={o.sale} muteZero /> },
    { key: "saleReturn", header: "Sale Return", align: "right", cell: (o) => <CurrencyDisplay value={o.saleReturn} muteZero /> },
    { key: "shipping", header: "Shipping", align: "right", cell: (o) => <CurrencyDisplay value={o.shipping} muteZero /> },
    { key: "returnShipping", header: "Return Shipping", align: "right", cell: (o) => <CurrencyDisplay value={o.returnShipping} muteZero /> },
    { key: "tax", header: "TCS + TDS", align: "right", cell: (o) => <CurrencyDisplay value={o.tax} muteZero /> },
    ...(all.some((o) => o.claims)
      ? [{ key: "claims", header: "Claims / Compensation", align: "right" as const, cell: (o: PayoutOrder) => <CurrencyDisplay value={o.claims} muteZero /> }]
      : []),
    ...(all.some((o) => o.otherAdjustments)
      ? [{ key: "other", header: "Other / Not Itemised", align: "right" as const, cell: (o: PayoutOrder) => <CurrencyDisplay value={o.otherAdjustments} muteZero /> }]
      : []),
    {
      key: "action",
      header: "Action",
      align: "right",
      pinned: true,
      cell: (o) => <LinkButton href={`/orders/${o.subOrderNo}`} size="sm" icon={ExternalLink}>Order</LinkButton>,
    },
  ];

  return (
    <>
      <PageHeader title={title} description={neftIds.length ? `NEFT ID ${neftIds.join(", ")}` : "Every sub order in this payment"} />
      <PageContainer>
        <div className="flex flex-wrap items-center gap-3">
          <LinkButton href="/payments" size="sm" icon={ArrowLeft}>All payments</LinkButton>
          <StatusBadge status={status} tone={status === "Unscheduled" ? "warning" : undefined} />
          {neftIds.length > 0 && <span className="num text-sm text-ink-2">NEFT ID {neftIds.join(", ")}</span>}
        </div>

        {error && <Alert tone="negative" title="Payment not available">{error}</Alert>}

        <MetricGroup columns={4}>
          <MetricCard label="Order Amount" loading={loading} tone="accent" value={formatCurrency(sum(all, "settlement"))} description={`${formatNumber(all.length)} sub orders`} />
          <MetricCard label="Net Sales" loading={loading} value={formatCurrency(sum(all, "sale") + sum(all, "saleReturn"))} description="Sale amount less sale returns" />
          <MetricCard label="Shipping Charges" loading={loading} tone="negative" value={formatCurrency(sum(all, "shipping") + sum(all, "returnShipping"))} description={`Includes return shipping ${formatCurrency(sum(all, "returnShipping"))}`} />
          <MetricCard
            label="Taxes, Claims and Other"
            loading={loading}
            value={formatCurrency(sum(all, "tax") + sum(all, "claims") + sum(all, "otherAdjustments"))}
            description={`TCS + TDS ${formatCurrency(sum(all, "tax"))}, claims ${formatCurrency(sum(all, "claims"))}`}
          />
        </MetricGroup>

        <ContentSection>
          <div className="flex flex-wrap items-center gap-2 px-4 py-3">
            <SearchInput
              label="Search sub orders"
              placeholder="Search Sub Order ID, SKU, product..."
              value={search}
              onChange={onFilter(setSearch)}
              onClear={() => onFilter(setSearch)("")}
              className="min-w-0 flex-1 basis-64 sm:max-w-sm"
            />
            <FilterDropdown
              label="Order status"
              value={orderStatus}
              onChange={onFilter(setOrderStatus)}
              allLabel="All Order Statuses"
              options={unique(all.map((o) => o.orderStatus)).map((s) => ({ value: s, label: `${s} (${all.filter((o) => o.orderStatus === s).length})` }))}
            />
            <FilterDropdown
              label="SKU"
              value={sku}
              onChange={onFilter(setSku)}
              allLabel="All SKUs"
              options={unique(all.map((o) => o.supplierSku)).map((s) => ({ value: s, label: s }))}
            />
            {filtered && (
              <span className="num text-sm text-ink-2">
                {formatNumber(shown.length)} shown, <span className="font-medium text-ink">{formatCurrency(sum(shown, "settlement"))}</span>
              </span>
            )}
          </div>
          <DataTable
            label="Sub orders in this payment"
            columns={columns}
            rows={shown.slice((page - 1) * limit, page * limit)}
            rowKey={(o) => o.id}
            rowTone={(o) => (o.settlement < 0 ? "negative" : undefined)}
            loading={loading}
            empty={{ icon: CreditCard, title: "No sub orders found", description: "Try a different search or filter." }}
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
            noun="sub orders"
          />
        </ContentSection>
      </PageContainer>
    </>
  );
}

export default function PayoutPage() {
  return (
    <Suspense>
      <PayoutDetails />
    </Suspense>
  );
}
