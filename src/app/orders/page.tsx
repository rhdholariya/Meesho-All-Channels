"use client";

import { useEffect, useState, useMemo } from "react";
import { Coins, Eye, Package, RefreshCw, RotateCcw, Search, TrendingUp } from "lucide-react";
import { SubOrderId } from "@/components/labels/SubOrderId";
import { PageHeader } from "@/components/shell/Header";
import {
  ActiveFilters,
  Button,
  Column,
  ContentSection,
  CurrencyDisplay,
  DataTable,
  DateCell,
  DateRangePicker,
  FilterDropdown,
  FilterToolbar,
  LinkButton,
  MetricCard,
  MetricGroup,
  PageContainer,
  Pagination,
  ProfitIndicator,
  RowTone,
  SearchInput,
  StackedCell,
  StatusBadge,
  TableSummary,
  Tag,
} from "@/components/ui";
import { useBusiness } from "@/components/business/BusinessProvider";
import { channelOf } from "@/lib/business";
import type { Channel } from "@/lib/channels";
import { formatCurrency, formatNumber } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";

/** Customer return, then RTO, then a scheduled payout: the first that applies marks the row. */
function rowTone(o: any): RowTone | undefined {
  const status = (o.returnStatus || "").toLowerCase();
  if (status.includes("customer return")) return "negative";
  if (status.includes("courier rto") || status.includes("courier return")) return "warning";
  if (o.paymentStatus === "Scheduled") return "info";
}

const buildColumns = (channel: Channel): Column<any>[] => [
  { key: "date", header: "Order Date", sortKey: "orderDate", cell: (o) => <DateCell value={o.orderDate} /> },
  {
    key: "id",
    header: channel.orderIdLabel,
    sortKey: "subOrderId",
    cell: (o) => <SubOrderId value={o.subOrderNo} className="max-w-[240px]" />,
  },
  {
    key: "courier",
    header: "Courier Partner",
    sortKey: "courierPartner",
    cell: (o) => o.courierName || <span className="text-ink-2">N/A</span>,
  },
  { key: "sku", header: "SKU", sortKey: "sku", cell: (o) => <Tag title={o.supplierSku}>{o.supplierSku}</Tag> },
  { key: "status", header: "Order Status", sortKey: "orderStatus", cell: (o) => <StatusBadge status={o.liveOrderStatus} /> },
  {
    key: "expected",
    header: "Expected Payment",
    sortKey: "expectedPayment",
    align: "right",
    // An order the channel has not priced yet shows what its SKU usually settles for,
    // marked, so this column can never disagree with the profit beside it.
    cell: (o) =>
      o.expectedPaymentEstimated ? (
        <span title="Not reported yet. Estimated from this SKU's Bank Settlement Amount." className="text-ink-2">
          ~<CurrencyDisplay value={o.expectedPayment} muted />
        </span>
      ) : (
        <CurrencyDisplay value={o.expectedPayment ?? o.expectedSettlement} className="font-medium" />
      ),
  },
  {
    key: "padtar",
    header: "Padtar Price",
    sortKey: "totalPadtarPrice",
    align: "right",
    cell: (o) => <CurrencyDisplay value={o.totalOrderCost} muted />,
  },
  { key: "profit", header: "Net Profit", sortKey: "netProfit", align: "right", cell: (o) => <ProfitIndicator bold value={o.profit} /> },
  {
    key: "payment",
    header: "Payment Status",
    sortKey: "paymentStatus",
    cell: (o) => <StatusBadge status={o.paymentStatus || "Pending"} />,
  },
  {
    key: "return",
    header: "Return Status",
    sortKey: "returnStatus",
    cell: (o) =>
      o.returnStatus && o.returnStatus !== "None" ? <StatusBadge status={o.returnStatus} /> : <span className="text-ink-2">None</span>,
  },
  {
    key: "product",
    header: "Product Name",
    sortKey: "productDetails",
    cell: (o) => (
      <StackedCell className="w-[240px]" primary={o.productName} secondary={<span className="num">Qty {o.quantity}, ₹{o.listingPrice}</span>} />
    ),
  },
  {
    key: "view",
    header: "View",
    align: "right",
    pinned: true,
    cell: (o) => (
      <LinkButton size="sm" href={`/orders/${o.subOrderNo}`} icon={Eye}>
        View
      </LinkButton>
    ),
  },
];

export default function OrdersPage() {
  // Every label below names the channel of the business on screen.
  const { business } = useBusiness();
  const channel = channelOf(business.platform);
  const [orders, setOrders] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  // Summary stats (calculated dynamically from backend for current filters)
  const [summary, setSummary] = useState({
    totalOrders: 0,
    totalReturnOrders: 0,
    totalNetProfit: 0,
    avgProfitPerOrder: 0,
  });

  // Filter States
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [period, setPeriod] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [dateLabel, setDateLabel] = useState("");

  const [orderStatus, setOrderStatus] = useState("ALL");
  const [paymentStatus, setPaymentStatus] = useState("ALL");
  const [returnStatus, setReturnStatus] = useState("ALL");
  const [sku, setSku] = useState("ALL");
  const [category, setCategory] = useState("ALL");
  const [courierPartner, setCourierPartner] = useState("ALL");

  // Metadata dropdown options
  const [categories, setCategories] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [availableCouriers, setAvailableCouriers] = useState<string[]>([]);

  // Sorting
  const [sortBy, setSortBy] = useState("orderDate");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  // Pagination
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  const [summaryLoaded, setSummaryLoaded] = useState(false);

  // Fetch metadata options on load
  useEffect(() => {
    apiFetch("/api/categories")
      .then((res) => res.json())
      .then((data) => {
        if (data.success) setCategories(data.categories || []);
      })
      .catch(() => {});

    apiFetch("/api/products")
      .then((res) => res.json())
      .then((data) => {
        if (data.success) setProducts(data.products || []);
      })
      .catch(() => {});
  }, []);

  // Fetch orders from API
  const fetchOrders = () => {
    setLoading(true);
    const params = new URLSearchParams();

    if (search.trim()) params.append("search", search.trim());
    if (period !== "all") params.append("period", period);
    if (startDate) params.append("startDate", startDate);
    if (endDate) params.append("endDate", endDate);

    if (orderStatus !== "ALL") params.append("orderStatus", orderStatus);
    if (paymentStatus !== "ALL") params.append("paymentStatus", paymentStatus);
    if (returnStatus !== "ALL") params.append("returnStatus", returnStatus);
    if (sku !== "ALL") params.append("sku", sku);
    if (category !== "ALL") params.append("categoryId", category);
    if (courierPartner !== "ALL") params.append("courierPartner", courierPartner);

    params.append("sortBy", sortBy);
    params.append("sortOrder", sortOrder);
    params.append("limit", String(limit));
    params.append("offset", String((page - 1) * limit));

    apiFetch(`/api/orders?${params.toString()}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setOrders(data.orders || []);
          setTotal(data.total || 0);
          if (data.summary) {
            setSummary(data.summary);
            setSummaryLoaded(true);
          }
          if (data.availableCouriers && Array.isArray(data.availableCouriers)) {
            setAvailableCouriers(data.availableCouriers);
          }
        }
      })
      .catch((err) => console.error("Error fetching orders:", err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchOrders();
  }, [
    page,
    limit,
    search,
    period,
    startDate,
    endDate,
    orderStatus,
    paymentStatus,
    returnStatus,
    sku,
    category,
    courierPartner,
    sortBy,
    sortOrder,
  ]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearch(searchInput.trim());
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearch("");
    setSearchInput("");
    setPeriod("all");
    setStartDate("");
    setEndDate("");
    setDateLabel("");
    setOrderStatus("ALL");
    setPaymentStatus("ALL");
    setReturnStatus("ALL");
    setSku("ALL");
    setCategory("ALL");
    setCourierPartner("ALL");
    setSortBy("orderDate");
    setSortOrder("desc");
    setPage(1);
  };

  const handleDateApply = (start: string, end: string, periodKey: string, label: string) => {
    setPeriod(periodKey);
    setStartDate(start);
    setEndDate(end);
    setDateLabel(label);
    setPage(1);
  };

  const handleDateClear = () => {
    setPeriod("all");
    setStartDate("");
    setEndDate("");
    setDateLabel("");
    setPage(1);
  };

  const handleSort = (columnKey: string) => {
    if (sortBy === columnKey) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortBy(columnKey);
      if (["orderDate", "expectedPayment", "totalPadtarPrice", "netProfit"].includes(columnKey)) {
        setSortOrder("desc");
      } else {
        setSortOrder("asc");
      }
    }
    setPage(1);
  };

  // Compute Active Filter Chips list
  const activeChips = useMemo(() => {
    const list: Array<{ id: string; label: string; onRemove: () => void }> = [];

    if (search.trim()) {
      list.push({
        id: "search",
        label: `Search: "${search.trim()}"`,
        onRemove: () => {
          setSearch("");
          setSearchInput("");
          setPage(1);
        },
      });
    }

    if (period !== "all" && (startDate || endDate)) {
      list.push({
        id: "date",
        label: `Date: ${dateLabel || `${startDate} - ${endDate}`}`,
        onRemove: () => {
          handleDateClear();
        },
      });
    }

    if (orderStatus !== "ALL") {
      list.push({
        id: "orderStatus",
        label: `Order Status: ${orderStatus}`,
        onRemove: () => {
          setOrderStatus("ALL");
          setPage(1);
        },
      });
    }

    if (paymentStatus !== "ALL") {
      list.push({
        id: "paymentStatus",
        label: `Payment: ${paymentStatus}`,
        onRemove: () => {
          setPaymentStatus("ALL");
          setPage(1);
        },
      });
    }

    if (returnStatus !== "ALL") {
      list.push({
        id: "returnStatus",
        label: `Return: ${returnStatus}`,
        onRemove: () => {
          setReturnStatus("ALL");
          setPage(1);
        },
      });
    }

    if (sku !== "ALL") {
      list.push({
        id: "sku",
        label: `SKU: ${sku}`,
        onRemove: () => {
          setSku("ALL");
          setPage(1);
        },
      });
    }

    if (category !== "ALL") {
      const catObj = categories.find((c) => c.id === category);
      list.push({
        id: "category",
        label: `Category: ${catObj ? catObj.name : category}`,
        onRemove: () => {
          setCategory("ALL");
          setPage(1);
        },
      });
    }

    if (courierPartner !== "ALL") {
      list.push({
        id: "courier",
        label: `Courier: ${courierPartner}`,
        onRemove: () => {
          setCourierPartner("ALL");
          setPage(1);
        },
      });
    }

    return list;
  }, [
    search,
    period,
    startDate,
    endDate,
    dateLabel,
    orderStatus,
    paymentStatus,
    returnStatus,
    sku,
    category,
    categories,
    courierPartner,
  ]);

  const returnRate =
    summary.totalOrders > 0
      ? ((summary.totalReturnOrders / summary.totalOrders) * 100).toFixed(1)
      : "0.0";

  const onFilter = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title="Orders Management"
        description={`Track, search, filter, sort and inspect all ${channel.name} orders by ${channel.orderIdLabel}`}
      />

      <PageContainer>
        <MetricGroup columns={4}>
          <MetricCard
            label="Total Orders"
            icon={Package}
            loading={loading && !summaryLoaded}
            value={formatNumber(summary.totalOrders)}
            description={period === "all" ? "All recorded orders" : "Filtered orders"}
          />
          <MetricCard
            label="Total Return Orders"
            icon={RotateCcw}
            loading={loading && !summaryLoaded}
            value={formatNumber(summary.totalReturnOrders)}
            description={`${returnRate}% return rate (RTO + Customer)`}
          />
          <MetricCard
            label="Total Net Profit"
            icon={TrendingUp}
            tone={summary.totalNetProfit >= 0 ? "positive" : "negative"}
            loading={loading && !summaryLoaded}
            value={formatCurrency(summary.totalNetProfit)}
            description="Calculated on Net Margin formula"
          />
          <MetricCard
            label="Avg Net Profit / Order"
            icon={Coins}
            tone={summary.avgProfitPerOrder >= 0 ? "default" : "negative"}
            loading={loading && !summaryLoaded}
            value={formatCurrency(summary.avgProfitPerOrder)}
            description="Across dispatched orders"
          />
        </MetricGroup>

        <ContentSection>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <form onSubmit={handleSearchSubmit} className="flex min-w-0 flex-1 basis-64 items-center gap-2 sm:max-w-xl">
              <SearchInput
                label="Search orders"
                placeholder={`Search ${channel.orderIdLabel}, SKU, Catalog ID, AWB, Product, Courier...`}
                value={searchInput}
                onChange={setSearchInput}
                onClear={() => {
                  setSearchInput("");
                  setSearch("");
                  setPage(1);
                }}
                className="flex-1"
              />
              <Button type="submit" variant="primary" icon={Search}>Search</Button>
            </form>
            <Button variant="ghost" icon={RefreshCw} onClick={handleResetFilters}>Reset Filters</Button>
          </div>

          <FilterToolbar>
            <DateRangePicker startDate={startDate} endDate={endDate} period={period} onApply={handleDateApply} onClear={handleDateClear} />
            <FilterDropdown
              label="Order status"
              value={orderStatus}
              onChange={onFilter(setOrderStatus)}
              allLabel="All Order Statuses"
              options={["Shipped", "Delivered", "Cancelled"].map((v) => ({ value: v, label: v }))}
            />
            <FilterDropdown
              label="Payment status"
              value={paymentStatus}
              onChange={onFilter(setPaymentStatus)}
              allLabel="All Payment Statuses"
              options={[
                { value: "Scheduled", label: "Scheduled" },
                { value: "Pending", label: "Pending" },
                { value: "Partially Received", label: "Partially Received" },
                { value: "Received", label: "Received in Bank" },
                { value: "Reconciliation Required", label: "Reconciliation Required" },
              ]}
            />
            <FilterDropdown
              label="Return status"
              value={returnStatus}
              onChange={onFilter(setReturnStatus)}
              allLabel="All Return Statuses"
              options={[
                { value: "Customer Return", label: "Customer Return" },
                { value: "Courier RTO", label: "Courier RTO" },
                { value: "None", label: "No Returns" },
              ]}
            />
            <FilterDropdown
              label="SKU"
              value={sku}
              onChange={onFilter(setSku)}
              allLabel={`All SKUs (${products.length})`}
              options={products.map((p) => ({ value: p.sku, label: p.sku }))}
            />
            <FilterDropdown
              label="Category"
              value={category}
              onChange={onFilter(setCategory)}
              allLabel="All Categories"
              options={categories.map((c) => ({ value: c.id, label: c.name }))}
            />
            <FilterDropdown
              label="Courier partner"
              value={courierPartner}
              onChange={onFilter(setCourierPartner)}
              allLabel="All Courier Partners"
              options={[...availableCouriers.map((c) => ({ value: c, label: c })), { value: "N/A", label: "N/A (Unassigned)" }]}
            />
          </FilterToolbar>
          <ActiveFilters chips={activeChips} onReset={handleResetFilters} />

          <TableSummary total={total} noun="orders found" page={page} pageSize={limit} />
          <DataTable
            label="Orders"
            columns={buildColumns(channel)}
            rows={orders}
            rowKey={(o) => o.id}
            loading={loading}
            sort={{ by: sortBy, order: sortOrder }}
            onSort={handleSort}
            rowTone={rowTone}
            empty={{
              icon: Package,
              title: "No orders match these filters",
              description: "Try removing or adjusting your search keyword or selected filters.",
              action: <Button size="sm" onClick={handleResetFilters}>Reset All Filters</Button>,
            }}
          />
          <Pagination
            page={page}
            pageSize={limit}
            total={total}
            onPage={setPage}
            onPageSize={(n) => {
              setLimit(n);
              setPage(1);
            }}
            noun="orders"
          />
        </ContentSection>
      </PageContainer>
    </>
  );
}
