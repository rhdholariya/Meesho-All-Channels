"use client";

import { useEffect, useState, useMemo } from "react";
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  FileClock,
  Hourglass,
  Landmark,
  Minus,
  PackageCheck,
  PackageX,
  RotateCcw,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Truck,
  Wallet,
} from "lucide-react";
import { KpiCard, KpiGrid } from "@/components/dashboard/KpiCard";
import { RateScale } from "@/components/dashboard/RateScale";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { SubOrderId } from "@/components/labels/SubOrderId";
import { PageHeader } from "@/components/shell/Header";
import {
  Button,
  Column,
  ContentSection,
  CurrencyDisplay,
  DataTable,
  DateCell,
  EmptyState,
  FilterDropdown,
  FilterToolbar,
  IconButton,
  LinkButton,
  MetricCard,
  MetricGroup,
  Modal,
  OverlayFooter,
  PageContainer,
  Pagination,
  ProfitIndicator,
  SearchInput,
  Select,
  SkeletonLoader,
  StatusBadge,
  Tag,
  Alert,
} from "@/components/ui";
import { useBusiness } from "@/components/business/BusinessProvider";
import { channelOf } from "@/lib/business";
import { cn, formatCurrency, formatNumber } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Recharts needs literal paint values, so it reads the design tokens directly. */
const CHART = {
  bar: "rgb(var(--accent))",
  grid: "rgb(var(--line))",
  cursor: "rgb(var(--canvas))",
  label: "rgb(var(--ink-2))",
  tick: { fontSize: 11, fill: "rgb(var(--ink-2))" },
};

function OrdersProfitTooltip({ active, payload, titleKey, fallbackKey, subtitleKey }: any) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  const title = item[titleKey] || item[fallbackKey];
  const subtitle = subtitleKey && item[subtitleKey] !== title ? item[subtitleKey] : null;
  return (
    <div className="min-w-[180px] max-w-[260px] rounded-md border border-line bg-surface px-3 py-2.5 text-xs shadow-pop">
      <p className="font-semibold">{title}</p>
      {subtitle && <p className="truncate text-ink-2">{subtitle}</p>}
      <dl className="mt-1.5 space-y-1">
        <div className="flex justify-between gap-4">
          <dt className="text-ink-2">Orders</dt>
          <dd className="num font-medium">{formatNumber(item.orders)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-ink-2">Net profit</dt>
          <dd>
            <ProfitIndicator value={item.profit} signed={false} />
          </dd>
        </div>
      </dl>
    </div>
  );
}

function SkuTick({ x, y, payload }: any) {
  const text = String(payload?.value ?? "");
  return (
    <text x={x} y={y} dy={4} textAnchor="end" fontSize={12} fill={CHART.label}>
      <title>{text}</title>
      {text.length > 14 ? `${text.slice(0, 13)}…` : text}
    </text>
  );
}

function ProfitTrend({ trend }: { trend: string }) {
  const Icon = trend === "up" ? ArrowUp : trend === "down" ? ArrowDown : Minus;
  return (
    <span
      title="Compared to previous day"
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2.5 py-0.5 text-xs font-semibold",
        trend === "up" ? "border-green-700 bg-green-700 text-white" : trend === "down" ? "border-red-700 bg-red-700 text-white" : "border-line bg-canvas text-ink-2"
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {trend === "up" ? "Up" : trend === "down" ? "Down" : "No change"}
    </span>
  );
}

export default function DashboardPage() {
  // Every label below names the channel of the business on screen.
  const { business } = useBusiness();
  const channel = channelOf(business.platform);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Global filters
  const [period, setPeriod] = useState("all");
  const [category, setCategory] = useState("ALL");
  const [sku, setSku] = useState("ALL");
  const [categories, setCategories] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);

  // Month & Year state for Daily Chart & Day-wise Profit Summary table
  const [selectedMonth, setSelectedMonth] = useState<number>(11); // 1-12
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [availableYears, setAvailableYears] = useState<number[]>([2026]);

  // Expand state for SKU pills in table
  const [expandedDays, setExpandedDays] = useState<Record<string, boolean>>({});
  // Ascending sort state for Day-wise Profit Summary table (default: ascending 1 Nov -> 30 Nov)
  const [tableSortAsc, setTableSortAsc] = useState<boolean>(true);

  // Day-wise Detail View Modal State
  const [detailModalDate, setDetailModalDate] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<any>(null);
  const [detailSearch, setDetailSearch] = useState("");
  const [detailSku, setDetailSku] = useState("ALL");
  const [detailOrderStatus, setDetailOrderStatus] = useState("ALL");
  const [detailPaymentStatus, setDetailPaymentStatus] = useState("ALL");
  const [detailReturnStatus, setDetailReturnStatus] = useState("ALL");
  const [detailPage, setDetailPage] = useState(1);

  // Fetch filter options once
  useEffect(() => {
    apiFetch("/api/categories")
      .then((res) => res.json())
      .then((json) => {
        if (json.success) setCategories(json.categories);
      });
    apiFetch("/api/products")
      .then((res) => res.json())
      .then((json) => {
        if (json.success) setProducts(json.products);
      });
  }, []);

  // Fetch dashboard data whenever filters, month, or year changes
  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (period) params.append("period", period);
    if (category && category !== "ALL") params.append("categoryId", category);
    if (sku && sku !== "ALL") params.append("sku", sku);
    if (selectedMonth) params.append("month", selectedMonth.toString());
    if (selectedYear) params.append("year", selectedYear.toString());

    setLoadFailed(false);
    apiFetch(`/api/dashboard?${params.toString()}`)
      .then((res) => res.json())
      .then((json) => {
        if (json.success) {
          setData(json.data);
          if (json.data.availableYears?.length) {
            setAvailableYears(json.data.availableYears);
          }
          if (json.data.selectedMonth) {
            setSelectedMonth(json.data.selectedMonth);
          }
          if (json.data.selectedYear) {
            setSelectedYear(json.data.selectedYear);
          }
        } else {
          setLoadFailed(true);
        }
      })
      .catch(() => setLoadFailed(true))
      .finally(() => setLoading(false));
  }, [period, category, sku, selectedMonth, selectedYear, attempt]);

  // Fetch Day-wise detail orders when modal is open
  const fetchDayOrders = (dateStr: string) => {
    setDetailLoading(true);
    const params = new URLSearchParams();
    params.append("date", dateStr);
    if (detailSearch) params.append("search", detailSearch);
    if (detailSku && detailSku !== "ALL") params.append("sku", detailSku);
    if (detailOrderStatus && detailOrderStatus !== "ALL") params.append("orderStatus", detailOrderStatus);
    if (detailPaymentStatus && detailPaymentStatus !== "ALL") params.append("paymentStatus", detailPaymentStatus);
    if (detailReturnStatus && detailReturnStatus !== "ALL") params.append("returnStatus", detailReturnStatus);
    params.append("page", detailPage.toString());
    params.append("limit", "15");

    apiFetch(`/api/dashboard/day-orders?${params.toString()}`)
      .then((res) => res.json())
      .then((json) => {
        if (json.success) {
          setDetailData(json.data);
        }
      })
      .finally(() => setDetailLoading(false));
  };

  useEffect(() => {
    if (detailModalDate) {
      fetchDayOrders(detailModalDate);
    }
  }, [
    detailModalDate,
    detailSearch,
    detailSku,
    detailOrderStatus,
    detailPaymentStatus,
    detailReturnStatus,
    detailPage,
  ]);

  const kpis = data?.kpis || {};
  const charts = data?.charts || {};
  const dailyChart = charts?.dailyChart || [];
  const skuSalesChart = charts?.skuSalesChart || [];
  const categoryChart = charts?.categoryChart || [];
  const rawDayWiseSummary = data?.dayWiseSummary || [];
  const dayWiseSummary = useMemo(() => {
    const list = [...rawDayWiseSummary];
    return tableSortAsc ? list : list.reverse();
  }, [rawDayWiseSummary, tableSortAsc]);

  // Month navigation helpers
  const handlePrevMonth = () => {
    if (selectedMonth === 1) {
      setSelectedMonth(12);
      setSelectedYear((prev) => prev - 1);
    } else {
      setSelectedMonth((prev) => prev - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 12) {
      setSelectedMonth(1);
      setSelectedYear((prev) => prev + 1);
    } else {
      setSelectedMonth((prev) => prev + 1);
    }
  };

  const handleCurrentMonth = () => {
    const now = new Date();
    setSelectedMonth(now.getMonth() + 1);
    setSelectedYear(now.getFullYear());
  };

  // Toggle show more SKUs in a day row
  const toggleExpandDay = (date: string) => {
    setExpandedDays((prev) => ({
      ...prev,
      [date]: !prev[date],
    }));
  };

  // Open day detail modal
  const openDayDetail = (date: string) => {
    setDetailSearch("");
    setDetailSku("ALL");
    setDetailOrderStatus("ALL");
    setDetailPaymentStatus("ALL");
    setDetailReturnStatus("ALL");
    setDetailPage(1);
    setDetailModalDate(date);
  };

  const closeDayDetail = () => {
    setDetailModalDate(null);
    setDetailData(null);
  };

  const formatModalTitleDate = (dStr: string | null) => {
    if (!dStr) return "";
    try {
      const match = dStr.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
      if (!match) return dStr;
      const y = parseInt(match[1], 10);
      const m = parseInt(match[2], 10);
      const d = parseInt(match[3], 10);
      const date = new Date(y, m - 1, d);
      const monthShort = MONTH_NAMES[m - 1]?.slice(0, 3) || "";
      const weekday = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][date.getDay()];
      return `${String(d).padStart(2, "0")} ${monthShort} ${y} • ${weekday}`;
    } catch {
      return dStr;
    }
  };

  const hasFilters = period !== "all" || category !== "ALL" || sku !== "ALL";
  const clearFilters = () => {
    setPeriod("all");
    setCategory("ALL");
    setSku("ALL");
  };
  const firstLoad = !data; // never show zeros for figures that have not loaded
  const monthLabel = `${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`;

  const dayColumns: Column<any>[] = [
    {
      key: "date",
      header: "Date",
      sortKey: "date",
      cell: (d) => (
        <>
          <div className="num font-medium">{d.formattedDate}</div>
          <div className="text-xs text-ink-2">{d.dayOfWeek}</div>
        </>
      ),
    },
    {
      key: "orders",
      header: "Total orders and SKU breakdown",
      wrap: true,
      className: "min-w-[260px]",
      cell: (d) => {
        const skus = d.skuBreakdown || [];
        const expanded = !!expandedDays[d.date];
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={cn("num mr-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold", d.totalOrders ? "bg-accent text-white" : "text-ink-2")}>{formatNumber(d.totalOrders)} orders</span>
            {(expanded ? skus : skus.slice(0, 3)).map((s: any) => (
              <Tag key={s.sku}>
                <span className="font-medium">{s.sku}</span> <strong>{formatNumber(s.count)}</strong>
              </Tag>
            ))}
            {skus.length > 3 && (
              <button
                type="button"
                onClick={() => toggleExpandDay(d.date)}
                aria-expanded={expanded}
                className="focus-ring rounded px-1 text-xs font-medium text-accent hover:underline"
              >
                {expanded ? "Show less" : `+${skus.length - 3} more`}
              </button>
            )}
          </div>
        );
      },
    },
    {
      key: "trend",
      header: "Vs previous day",
      cell: (d) =>
        d.profitTrend && d.totalOrders > 0 ? <ProfitTrend trend={d.profitTrend} /> : <span className="text-ink-2">-</span>,
    },
    {
      key: "profit",
      header: "Total net profit",
      align: "right",
      cell: (d) => <ProfitIndicator bold value={d.totalNetProfit} />,
    },
    {
      key: "avg",
      header: "Average profit per order",
      align: "right",
      cell: (d) => <ProfitIndicator value={d.avgProfitPerOrder} signed={false} />,
    },
    {
      key: "action",
      header: "Action",
      align: "right",
      pinned: true,
      cell: (d) => (
        <Button size="sm" icon={Eye} onClick={() => openDayDetail(d.date)} aria-label={`View orders for ${d.formattedDate}`}>
          View
        </Button>
      ),
    },
  ];

  const detailColumns: Column<any>[] = [
    { key: "date", header: "Order date", cell: (o) => <DateCell value={o.orderDate} /> },
    { key: "id", header: channel.orderIdLabel, cell: (o: any) => <SubOrderId value={o.subOrderNo} /> },
    {
      key: "product",
      header: "Product details",
      cell: (o) => <div className="max-w-[200px] truncate" title={o.productName}>{o.productName}</div>,
    },
    { key: "sku", header: "SKU", cell: (o) => <Tag>{o.sku}</Tag> },
    { key: "qty", header: "Qty", align: "right", cell: (o) => <span className="num">{o.quantity}</span> },
    { key: "status", header: "Order status", cell: (o) => <StatusBadge status={o.orderStatus} /> },
    { key: "payment", header: "Payment", cell: (o) => <StatusBadge status={o.paymentStatus} /> },
    {
      key: "return",
      header: "Return",
      cell: (o) =>
        o.returnStatus && o.returnStatus !== "None" ? <StatusBadge status={o.returnStatus} /> : <span className="text-ink-2">None</span>,
    },
    { key: "expected", header: "Expected", align: "right", cell: (o) => <CurrencyDisplay value={o.expectedSettlement} className="font-medium" /> },
    { key: "received", header: "Received", align: "right", cell: (o) => <CurrencyDisplay value={o.actualSettlement} muteZero /> },
    { key: "profit", header: "Net profit", align: "right", cell: (o) => <ProfitIndicator bold value={o.profit} /> },
    {
      key: "action",
      header: "Action",
      align: "right",
      pinned: true,
      cell: (o) => (
        <LinkButton size="sm" href={`/orders/${o.subOrderNo}`} target="_blank" icon={ExternalLink}>
          View
        </LinkButton>
      ),
    },
  ];

  const detailFiltered =
    detailSearch || detailSku !== "ALL" || detailOrderStatus !== "ALL" || detailPaymentStatus !== "ALL" || detailReturnStatus !== "ALL";

  const onDetail = (set: (value: string) => void) => (value: string) => {
    set(value);
    setDetailPage(1);
  };

  const monthNav = (
    <>
      <div className="flex items-center rounded-md border border-line-strong">
        <IconButton icon={ChevronLeft} label="Previous month" size="sm" onClick={handlePrevMonth} />
        <span className="num min-w-[120px] text-center text-sm font-medium">{monthLabel}</span>
        <IconButton icon={ChevronRight} label="Next month" size="sm" onClick={handleNextMonth} />
      </div>
      <Button size="sm" onClick={handleCurrentMonth}>Current Month</Button>
    </>
  );

  return (
    <>
      <PageHeader
        title="Seller Dashboard"
        description="Real-time business performance, order dispatch, settlement reconciliation and net profit"
      />

      <PageContainer>
        <ContentSection>
          <FilterToolbar
            trailing={
              <>
                {hasFilters && (
                  <Button size="sm" variant="ghost" onClick={clearFilters}>Clear filters</Button>
                )}
                <span className="text-sm text-ink-2" aria-live="polite">
                  Showing <span className="num font-semibold text-ink">{formatNumber(kpis.totalOrders || 0)}</span> orders
                </span>
              </>
            }
          >
            <FilterDropdown
              label="Filter by time period"
              value={period}
              onChange={setPeriod}
              options={[
                { value: "all", label: "All Time" },
                { value: "today", label: "Today" },
                { value: "yesterday", label: "Yesterday" },
                { value: "last7", label: "Last 7 Days" },
                { value: "last30", label: "Last 30 Days" },
                { value: "thisMonth", label: "This Month" },
                { value: "lastMonth", label: "Last Month" },
              ]}
            />
            <FilterDropdown
              label="Filter by product category"
              value={category}
              onChange={setCategory}
              allLabel="All Categories"
              options={categories.map((c) => ({ value: c.id, label: c.name }))}
            />
            <FilterDropdown
              label="Filter by SKU"
              value={sku}
              onChange={setSku}
              allLabel="All SKUs"
              className="col-span-2"
              options={products.map((p) => ({ value: p.sku, label: `${p.sku} - ${p.name.slice(0, 30)}` }))}
            />
          </FilterToolbar>
        </ContentSection>

        {loadFailed && (
          <Alert tone="negative" title={data ? "The dashboard could not be refreshed" : "The dashboard could not be loaded"}>
            The database did not answer. {data && "The figures below are from the last successful load. "}
            <Button size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
          </Alert>
        )}

        <div className="space-y-3">
        <KpiGrid>
          <KpiCard
            label="Total Orders"
            icon={ShoppingBag}
            color="blue"
            loading={firstLoad}
            value={formatNumber(kpis.totalOrders)}
            description="Unique sub orders"
          />
          <KpiCard
            label="Expected Settlement"
            icon={Wallet}
            color="indigo"
            loading={firstLoad}
            value={formatCurrency(kpis.totalExpectedSettlement)}
            description={`${channel.name} net reported payout`}
          />
          <KpiCard
            label="Actual Bank Received"
            icon={Landmark}
            color="teal"
            loading={firstLoad}
            value={formatCurrency(kpis.totalActualReceived)}
            description={`Paid by ${channel.name} by NEFT`}
          />
          <KpiCard
            label="Pending Amount"
            icon={Hourglass}
            color="amber"
            loading={firstLoad}
            value={formatCurrency(kpis.pendingSettlement)}
            description="Scheduled and unscheduled"
          />
          <KpiCard
            label="Estimated Net Profit"
            icon={(kpis.estimatedNetProfit ?? 0) < 0 ? TrendingDown : TrendingUp}
            color={(kpis.estimatedNetProfit ?? 0) < 0 ? "red" : "green"}
            loading={firstLoad}
            value={`${(kpis.estimatedNetProfit ?? 0) > 0 ? "+" : ""}${formatCurrency(kpis.estimatedNetProfit)}`}
            description={`Avg ${formatCurrency(kpis.avgProfitPerOrder)} per order`}
          />
          <KpiCard
            label="Concluded"
            icon={PackageCheck}
            color="cyan"
            loading={firstLoad}
            value={formatNumber(kpis.totalDelivered)}
            // Not deliveries: this is every order that has finished its journey, whichever
            // way it ended. Returns and RTOs are in here, so the return rates below divide
            // by it. Calling it "Delivered" read as plain deliveries and made the rates
            // look wrong when they were not.
            description={`Reached an end, returns and RTO included. ${formatNumber(
              (kpis.totalDelivered ?? 0) - (kpis.totalCustomerReturns ?? 0) - (kpis.totalCourierRto ?? 0) - (kpis.totalUntypedReturns ?? 0)
            )} of them stayed sold.`}
          />
          <KpiCard
            label="Customer Returns"
            icon={RotateCcw}
            color="red"
            loading={firstLoad}
            value={formatNumber(kpis.totalCustomerReturns)}
            description={
              kpis.totalUntypedReturns
                ? `Of delivered, ${formatCurrency(kpis.customerReturnFee)} fee. ${formatNumber(kpis.totalUntypedReturns)} more came back with no report yet saying which kind.`
                : `Of delivered, ${formatCurrency(kpis.customerReturnFee)} fee`
            }
            rate={kpis.returnRate ?? 0}
            note={{
              label: "Total Return Loss",
              value: formatCurrency(-(kpis.totalCustomerReturns ?? 0) * (kpis.customerReturnFee ?? 0) || 0),
              detail: `${formatNumber(kpis.totalCustomerReturns)} × ₹${kpis.customerReturnFee ?? 0}`,
            }}
          />
          <KpiCard
            label="Courier RTO"
            icon={Truck}
            color="orange"
            loading={firstLoad}
            value={formatNumber(kpis.totalCourierRto)}
            description={`Of delivered, ${formatCurrency(kpis.courierRtoFee)} fee`}
            rate={kpis.rtoRate ?? 0}
          />
          <KpiCard
            label="Pending Claims"
            icon={FileClock}
            color="violet"
            loading={firstLoad}
            value={formatNumber(kpis.pendingClaimsCount)}
            description={kpis.pendingClaimsAmount > 0 ? `${formatCurrency(kpis.pendingClaimsAmount)} in review` : "In review"}
          />
          <KpiCard
            label="Lost / Transit Lost"
            icon={PackageX}
            color="slate"
            loading={firstLoad}
            value={formatNumber(kpis.totalLost)}
            description={kpis.totalLostValue > 0 ? `${formatCurrency(kpis.totalLostValue)} claimable` : "Courier claimable"}
          />
        </KpiGrid>

        {!firstLoad && (
          <div className="grid gap-3 lg:grid-cols-2">
            <RateScale
              title="Customer return levels"
              icon={RotateCcw}
              color="red"
              delivered={kpis.totalDelivered ?? 0}
              count={kpis.totalCustomerReturns ?? 0}
              rate={kpis.returnRate ?? 0}
              from={4}
              to={10}
              columns="grid-cols-7"
            />
            <RateScale
              title="Courier RTO levels"
              icon={Truck}
              color="orange"
              delivered={kpis.totalDelivered ?? 0}
              count={kpis.totalCourierRto ?? 0}
              rate={kpis.rtoRate ?? 0}
              from={10}
              to={18}
              columns="grid-cols-9"
            />
          </div>
        )}
        </div>

        <ContentSection
          title="Daily Orders & Sales Trend"
          description="Daily order volume and profit performance"
          actions={monthNav}
        >
          <div className="h-72 px-2 pb-2 pt-5 sm:h-80 sm:px-4">
            {firstLoad ? (
              <SkeletonLoader className="h-full w-full" />
            ) : dailyChart.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyChart} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={CHART.grid} />
                  <XAxis dataKey="date" interval="preserveStartEnd" minTickGap={12} tick={CHART.tick} tickLine={false} axisLine={{ stroke: CHART.grid }} />
                  <YAxis allowDecimals={false} tick={CHART.tick} tickLine={false} axisLine={false} />
                  <Tooltip content={<OrdersProfitTooltip titleKey="tooltipDate" fallbackKey="date" />} cursor={{ fill: CHART.cursor }} />
                  <Bar dataKey="orders" fill={CHART.bar} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState icon={BarChart3} title={`No order data for ${monthLabel}`} description="Choose another month or clear the filters." />
            )}
          </div>
        </ContentSection>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <ContentSection title="Top SKU Performance" description="Order volume across top SKUs" className="xl:col-span-2">
            <div className="px-2 py-4 sm:px-4" style={{ height: Math.max(200, skuSalesChart.length * 34 + 40) }}>
              {firstLoad ? (
                <SkeletonLoader className="h-full w-full" />
              ) : skuSalesChart.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={skuSalesChart} layout="vertical" margin={{ top: 0, right: 36, left: 8, bottom: 0 }}>
                    <XAxis type="number" hide allowDecimals={false} />
                    <YAxis type="category" dataKey="sku" width={104} interval={0} tickLine={false} axisLine={false} tick={<SkuTick />} />
                    <Tooltip content={<OrdersProfitTooltip titleKey="sku" subtitleKey="name" />} cursor={{ fill: CHART.cursor }} />
                    <Bar
                      dataKey="orders"
                      fill={CHART.bar}
                      radius={[0, 4, 4, 0]}
                      maxBarSize={14}
                      isAnimationActive={false}
                      label={{ position: "right", fontSize: 12, fill: CHART.label }}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <EmptyState icon={BarChart3} title="No SKU data available" />
              )}
            </div>
          </ContentSection>

          <ContentSection title="Category Share" description="Volume distribution by category">
            {categoryChart.length > 0 ? (
              <ul className="space-y-4 px-5 py-5">
                {categoryChart.map((cat: any) => (
                  <li key={cat.category}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="truncate font-medium" title={cat.category}>{cat.category}</span>
                      <span className="num shrink-0">
                        <span className="text-ink-2">{formatNumber(cat.orders)} orders</span>{" "}
                        <span className="ml-1 font-semibold">{cat.percentage}%</span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 rounded-full bg-canvas" aria-hidden>
                      <div className="h-2 min-w-[2px] rounded-full bg-accent" style={{ width: `${cat.percentage}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : firstLoad ? (
              <div className="space-y-4 p-5">
                <SkeletonLoader className="h-8" />
                <SkeletonLoader className="h-8" />
              </div>
            ) : (
              <EmptyState icon={BarChart3} title="No category data available" />
            )}
          </ContentSection>
        </div>

        <ContentSection
          title="Day-wise Profit Summary"
          description="Daily order volume and estimated net profit"
          actions={
            <>
              <IconButton icon={ChevronLeft} label="Previous month" size="sm" tone="outline" onClick={handlePrevMonth} />
              <Select
                aria-label="Select month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(parseInt(e.target.value, 10))}
                wrapperClassName="w-[124px]"
                className="h-8"
              >
                {MONTH_NAMES.map((name, idx) => (
                  <option key={name} value={idx + 1}>{name}</option>
                ))}
              </Select>
              <Select
                aria-label="Select year"
                value={selectedYear}
                onChange={(e) => setSelectedYear(parseInt(e.target.value, 10))}
                wrapperClassName="w-[84px]"
                className="h-8"
              >
                {(availableYears.includes(selectedYear) ? availableYears : [...availableYears, selectedYear]).map((yr) => (
                  <option key={yr} value={yr}>{yr}</option>
                ))}
              </Select>
              <IconButton icon={ChevronRight} label="Next month" size="sm" tone="outline" onClick={handleNextMonth} />
              <Button size="sm" onClick={handleCurrentMonth}>Current Month</Button>
            </>
          }
        >
          <DataTable
            label="Day-wise profit summary"
            columns={dayColumns}
            rows={dayWiseSummary}
            rowKey={(d) => d.date}
            loading={loading}
            sort={{ by: "date", order: tableSortAsc ? "asc" : "desc" }}
            onSort={() => setTableSortAsc(!tableSortAsc)}
            rowMuted={(d) => d.totalOrders === 0}
            empty={{ icon: BarChart3, title: `No day records found for ${monthLabel}` }}
          />
        </ContentSection>
      </PageContainer>

      <Modal
        open={!!detailModalDate}
        onClose={closeDayDetail}
        size="xl"
        title={`Orders for ${formatModalTitleDate(detailData?.date || detailModalDate)}`}
        description="Individual order performance and settlement verification"
        footer={
          <OverlayFooter>
            <Button onClick={closeDayDetail}>Close</Button>
          </OverlayFooter>
        }
      >
        {detailData?.summary && (
          <MetricGroup columns="4c" className="shrink-0 rounded-none border-x-0 border-t-0">
            <MetricCard compact label="Total Orders" value={formatNumber(detailData.summary.totalOrders)} />
            <MetricCard compact label="Expected Settlement" value={formatCurrency(detailData.summary.totalExpectedSettlement)} />
            <MetricCard compact label="Bank Received" value={formatCurrency(detailData.summary.totalActualReceived)} />
            <MetricCard
              compact
              label="Net Profit"
              tone={detailData.summary.totalNetProfit < 0 ? "negative" : "positive"}
              value={formatCurrency(detailData.summary.totalNetProfit)}
            />
          </MetricGroup>
        )}
        <div className="flex shrink-0 flex-wrap items-center gap-2 px-4 py-3">
          <SearchInput
            label="Search orders"
            placeholder={`Search ${channel.orderIdLabel}, product...`}
            value={detailSearch}
            onChange={onDetail(setDetailSearch)}
            className="w-full sm:w-64"
          />
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
            <FilterDropdown
              label="Filter orders by SKU"
              value={detailSku}
              onChange={onDetail(setDetailSku)}
              allLabel="All SKUs"
              options={(detailData?.availableSkus || []).map((s: string) => ({ value: s, label: s }))}
            />
            <FilterDropdown
              label="Filter by order status"
              value={detailOrderStatus}
              onChange={onDetail(setDetailOrderStatus)}
              allLabel="All Order Statuses"
              options={["Shipped", "Delivered", "Cancelled"].map((v) => ({ value: v, label: v }))}
            />
            <FilterDropdown
              label="Filter by payment status"
              value={detailPaymentStatus}
              onChange={onDetail(setDetailPaymentStatus)}
              allLabel="All Payments"
              options={["Pending", "Scheduled", "Partially Received", "Received"].map((v) => ({ value: v, label: v }))}
            />
            <FilterDropdown
              label="Filter by return status"
              value={detailReturnStatus}
              onChange={onDetail(setDetailReturnStatus)}
              allLabel="All Returns"
              options={["None", "Customer Return", "Courier RTO"].map((v) => ({ value: v, label: v }))}
            />
          </div>
          {detailFiltered && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setDetailSearch("");
                setDetailSku("ALL");
                setDetailOrderStatus("ALL");
                setDetailPaymentStatus("ALL");
                setDetailReturnStatus("ALL");
                setDetailPage(1);
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
        <div className="flex min-h-[200px] flex-1 flex-col overflow-hidden">
          <DataTable
            compact
            label="Orders for the selected day"
            columns={detailColumns}
            rows={detailData?.orders || []}
            rowKey={(o) => o.id}
            loading={detailLoading || !detailData}
            maxHeight="max-h-full"
            empty={{ icon: ShoppingBag, title: "No orders match the selected filters for this day" }}
          />
        </div>
        {detailData && detailData.totalPages > 1 && (
          <Pagination
            className="shrink-0"
            page={detailData.page}
            pageSize={detailData.limit}
            total={detailData.total}
            onPage={setDetailPage}
            noun="orders"
          />
        )}
      </Modal>
    </>
  );
}
