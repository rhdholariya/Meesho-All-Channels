"use client";

import { useEffect, useState } from "react";
import { CalendarDays, Eye } from "lucide-react";
import { Alert, Button, Column, ContentSection, CurrencyDisplay, DataTable, LinkButton, MetricCard, MetricGroup, StackedCell, StatusBadge } from "@/components/ui";
import { indiaToday, PAYOUT_STATUSES, type PayoutStatus } from "@/lib/payout-status";
import { cn, formatCurrency, formatDateOnly, formatNumber } from "@/lib/utils";
import type { Payout } from "@/services/payout.service";
import { useBusiness } from "@/components/business/BusinessProvider";
import { channelOf } from "@/lib/business";
import { apiFetch } from "@/lib/api-client";

const DESCRIPTIONS: Record<PayoutStatus, string> = {
  Completed: "Paid, with a NEFT ID",
  Scheduled: "A payment date has been set",
  Unscheduled: "No payment date yet",
};

const payoutHref = (p: Payout) => `/payments/${p.date ?? "unscheduled"}?status=${p.status}`;

/** Next payouts first, then money without a date, then past payouts from the newest. */
function inOrder(a: Payout, b: Payout) {
  const rank = { Scheduled: 0, Unscheduled: 1, Completed: 2 };
  if (a.status !== b.status) return rank[a.status] - rank[b.status];
  const byDate = (a.date ?? "").localeCompare(b.date ?? "");
  return a.status === "Completed" ? -byDate : byDate;
}

/** Payouts from the channel, one row per payment date. */
export function PayoutList() {
  // Labels follow the channel of the business on screen.
  const { business } = useBusiness();
  const channel = channelOf(business.platform);
  const [payouts, setPayouts] = useState<Payout[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<PayoutStatus | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setError(null);
    apiFetch("/api/payments/payouts", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!current) return;
        if (d.success) setPayouts(d.payouts);
        else setError(d.error);
      })
      .catch(() => current && setError("Payouts could not be loaded. Check your connection and try again."));
    return () => {
      current = false;
    };
  }, [attempt]);

  const today = indiaToday();
  const overdue = payouts?.some((p) => p.status === "Scheduled" && p.date! < today);
  const rows = (payouts ?? []).filter((p) => !status || p.status === status).sort(inOrder);

  const columns: Column<Payout>[] = [
    {
      key: "date",
      header: "Payment Date",
      cell: (p) => <span className="num font-medium">{p.date ? formatDateOnly(p.date) : "Not scheduled"}</span>,
    },
    { key: "status", header: "Status", cell: (p) => <StatusBadge status={p.status} tone={p.status === "Unscheduled" ? "warning" : undefined} /> },
    {
      key: "orders",
      header: "Sub Orders",
      align: "right",
      cell: (p) => <span className="num">{formatNumber(p.orders)}</span>,
    },
    { key: "delivered", header: "Delivered", align: "right", cell: (p) => <Count value={p.delivered} tone="positive" /> },
    { key: "returns", header: "Returns", align: "right", cell: (p) => <Count value={p.returns} tone="negative" /> },
    { key: "rto", header: "RTO", align: "right", cell: (p) => <Count value={p.rto} tone="warning" /> },
    { key: "other", header: "Shipped / Other", align: "right", cell: (p) => <Count value={p.other} tone="info" /> },
    {
      key: "amount",
      header: "Order Amount / NEFT ID",
      align: "right",
      cell: (p) => <StackedCell primary={<CurrencyDisplay value={p.amount} className="font-semibold" />} secondary={<span className="num">{p.neftIds.join(", ")}</span>} />,
    },
    {
      key: "action",
      header: "Action",
      align: "right",
      pinned: true,
      cell: (p) => <LinkButton href={payoutHref(p)} size="sm" icon={Eye}>View Details</LinkButton>,
    },
  ];

  return (
    <div className="space-y-4">
      <MetricGroup columns={3}>
        {PAYOUT_STATUSES.map((s) => {
          const group = (payouts ?? []).filter((p) => p.status === s);
          const amount = group.reduce((sum, p) => sum + p.amount, 0);
          const orders = group.reduce((sum, p) => sum + p.orders, 0);
          return (
            <MetricCard
              key={s}
              label={s}
              loading={!payouts && !error}
              tone={s === "Completed" ? "positive" : s === "Unscheduled" ? "warning" : "default"}
              value={formatCurrency(amount)}
              description={`${formatNumber(orders)} sub orders. ${DESCRIPTIONS[s]}`}
              active={status === s}
              onClick={() => setStatus(status === s ? null : s)}
            />
          );
        })}
      </MetricGroup>

      {error && (
        <Alert tone="negative" title="Payouts not available">
          {error} <Button size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
        </Alert>
      )}
      {overdue && (
        <Alert tone="warning" title="Some scheduled dates have passed">
          Upload the channel&apos;s latest payment report to confirm them and add their NEFT IDs.
        </Alert>
      )}

      <ContentSection
        title={status ? `${status} payments` : "Payments by date"}
        description={`Amounts come from your uploaded ${channel.name} reports`}
        actions={status && <Button size="sm" onClick={() => setStatus(null)}>Show all</Button>}
      >
        <DataTable
          label="Payments by date"
          columns={columns}
          rows={rows}
          rowKey={(p) => p.key}
          rowTone={(p) => (p.status === "Scheduled" && p.date! < today ? "warning" : undefined)}
          loading={!payouts && !error}
          empty={{ icon: CalendarDays, title: "No payments found", description: `Upload a ${channel.name} payment report to see payments by date.` }}
        />
      </ContentSection>
    </div>
  );
}

const COUNT_TONES = {
  positive: "text-green-800",
  negative: "text-red-700",
  warning: "text-amber-800",
  info: "text-blue-800",
};

function Count({ value, tone }: { value: number; tone: keyof typeof COUNT_TONES }) {
  return (
    <span className={cn("num", value ? cn("font-bold", COUNT_TONES[tone]) : "text-ink-3")}>
      {formatNumber(value)}
    </span>
  );
}
