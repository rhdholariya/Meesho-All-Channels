"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { Clock, CreditCard, ExternalLink, Eye, Landmark, RefreshCw, Scale, Search, Upload, Wallet } from "lucide-react";
import { PayoutList } from "@/components/payments/PayoutList";
import { SubOrderId } from "@/components/labels/SubOrderId";
import { PageHeader } from "@/components/shell/Header";
import {
  ActiveFilters,
  Alert,
  Button,
  Column,
  ContentSection,
  CurrencyDisplay,
  DataTable,
  DateCell,
  DateRangePicker,
  DetailList,
  Drawer,
  EmptyState,
  FilterDropdown,
  FilterToolbar,
  FinancialSummary,
  FormField,
  IconButton,
  LinkButton,
  LoadingIndicator,
  MetricCard,
  MetricGroup,
  Modal,
  OverlayBody,
  OverlayFooter,
  OverlayForm,
  PageContainer,
  Pagination,
  ProfitIndicator,
  SearchInput,
  StatusBadge,
  SubHeading,
  TableSummary,
  Tabs,
  Tag,
  Textarea,
  useToast,
} from "@/components/ui";
import { useBusiness } from "@/components/business/BusinessProvider";
import { channelOf } from "@/lib/business";
import { formatCurrency, formatDate, formatDateOnly } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";

/** A channel can report "Pending" or "Unscheduled" in place of a date. */
const hasPaymentDate = (value?: string | null) => !!value && !["pending", "unscheduled"].includes(value.toLowerCase());

export default function PaymentsPage() {
  // Every label below names the channel of the business on screen.
  const { business } = useBusiness();
  const channel = channelOf(business.platform);
  const toast = useToast();
  const [view, setView] = useState<"dates" | "orders">("dates");

  // Summary & Table data state
  const [summary, setSummary] = useState<any>({});
  const [orders, setOrders] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [availableSkus, setAvailableSkus] = useState<string[]>([]);
  const [availableCategories, setAvailableCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters state
  const [status, setStatus] = useState("ALL");
  const [reconciliationStatus, setReconciliationStatus] = useState("ALL");
  const [sku, setSku] = useState("ALL");
  const [category, setCategory] = useState("ALL");

  // Search & Date filters
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [period, setPeriod] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [dateLabel, setDateLabel] = useState("");

  // Pagination & Sorting state
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [sortBy, setSortBy] = useState("orderDate");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  // Payment Details Slide-over Drawer
  const [selectedPaymentDetails, setSelectedPaymentDetails] = useState<any>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  // Bank Statement Import Modal
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importRawText, setImportRawText] = useState("");
  const [importingStatement, setImportingStatement] = useState(false);
  const [importResult, setImportResult] = useState<any>(null);

  // Fetch Payments API
  const fetchPayments = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (status !== "ALL") params.append("status", status);
    if (reconciliationStatus !== "ALL") params.append("reconciliationStatus", reconciliationStatus);
    if (sku !== "ALL") params.append("sku", sku);
    if (category !== "ALL") params.append("categoryId", category);
    if (search.trim()) params.append("search", search.trim());
    if (startDate) params.append("startDate", startDate);
    if (endDate) params.append("endDate", endDate);

    params.append("page", String(page));
    params.append("limit", String(limit));
    params.append("sortBy", sortBy);
    params.append("sortOrder", sortOrder);

    apiFetch(`/api/payments?${params.toString()}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setSummary(data.summary || {});
          setOrders(data.orders || []);
          setTotal(data.total || 0);
          if (data.availableSkus && Array.isArray(data.availableSkus)) {
            setAvailableSkus(data.availableSkus);
          }
          if (data.availableCategories && Array.isArray(data.availableCategories)) {
            setAvailableCategories(data.availableCategories);
          }
        }
      })
      .catch((err) => console.error("Error fetching payments:", err))
      .finally(() => setLoading(false));
  }, [
    status,
    reconciliationStatus,
    sku,
    category,
    search,
    startDate,
    endDate,
    page,
    limit,
    sortBy,
    sortOrder,
  ]);

  useEffect(() => {
    fetchPayments();
  }, [fetchPayments]);

  // Search submit
  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearch(searchInput.trim());
    setPage(1);
  };

  // Reset all filters
  const handleResetFilters = () => {
    setStatus("ALL");
    setReconciliationStatus("ALL");
    setSku("ALL");
    setCategory("ALL");
    setSearch("");
    setSearchInput("");
    setPeriod("all");
    setStartDate("");
    setEndDate("");
    setDateLabel("");
    setPage(1);
  };

  // Date Range apply / clear
  const handleDateApply = (start: string, end: string, _periodKey: string, label: string) => {
    setStartDate(start);
    setEndDate(end);
    setDateLabel(label);
    setPeriod("custom");
    setPage(1);
  };

  const handleDateClear = () => {
    setStartDate("");
    setEndDate("");
    setDateLabel("");
    setPeriod("all");
    setPage(1);
  };

  // Sorting helper
  const handleSort = (columnKey: string) => {
    if (sortBy === columnKey) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortBy(columnKey);
      setSortOrder(
        ["orderDate", "expectedSettlement", "actualSettlement", "netProfit"].includes(columnKey)
          ? "desc"
          : "asc"
      );
    }
    setPage(1);
  };

  // Open Details Drawer
  const handleOpenDetails = async (orderItem: any) => {
    setDetailsLoading(true);
    setSelectedPaymentDetails(null);
    try {
      const res = await apiFetch(`/api/payments/${orderItem.subOrderNo}`);
      const data = await res.json();
      if (data.success && data.data) {
        setSelectedPaymentDetails(data.data);
      } else {
        setSelectedPaymentDetails({
          order: orderItem,
          financials: {
            expectedSettlement: orderItem.expectedSettlement,
            actualBankReceived: orderItem.actualBankReceived,
            totalPadtar: orderItem.totalPadtar,
            netProfit: orderItem.netProfit,
            differenceAmount: orderItem.settlementDifference,
          },
          reconciliation: {
            paymentStatus: orderItem.paymentStatus,
            paymentDate: orderItem.paymentDate,
            transactionId: orderItem.transactionId || "N/A",
            bankReference: orderItem.latestPayment?.referenceNo || orderItem.transactionId || "N/A",
            settlementReference: orderItem.transactionId || orderItem.subOrderNo,
            diagnosis:
              orderItem.paymentStatus === "Received"
                ? `Settlement of ₹${orderItem.expectedSettlement} verified and matched to bank credit.`
                : `Order payment status is ${orderItem.paymentStatus}.`,
          },
          paymentsList: orderItem.latestPayment ? [orderItem.latestPayment] : [],
        });
      }
    } catch (err) {
      console.error("Error loading payment details:", err);
    } finally {
      setDetailsLoading(false);
    }
  };

  // Handle Bank Statement Import submit
  const handleImportStatement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importRawText.trim()) return;
    setImportingStatement(true);
    setImportResult(null);

    try {
      const res = await apiFetch("/api/payments/import-statement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawText: importRawText }),
      });
      const data = await res.json();
      if (data.success) {
        setImportResult(data.result);
        fetchPayments();
      } else {
        toast.error(data.error || "Failed to reconcile bank statement");
      }
    } catch (err: any) {
      toast.error(err.message || "Network error while importing statement");
    } finally {
      setImportingStatement(false);
    }
  };

  // Active filter chips list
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

    if (status !== "ALL") {
      list.push({
        id: "status",
        label: `Status: ${status}`,
        onRemove: () => {
          setStatus("ALL");
          setPage(1);
        },
      });
    }

    if (reconciliationStatus !== "ALL") {
      list.push({
        id: "reconciliationStatus",
        label: `Reconciliation: ${reconciliationStatus}`,
        onRemove: () => {
          setReconciliationStatus("ALL");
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
      const catObj = availableCategories.find((c) => c.id === category);
      list.push({
        id: "category",
        label: `Category: ${catObj?.name || category}`,
        onRemove: () => {
          setCategory("ALL");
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
    status,
    reconciliationStatus,
    sku,
    category,
    availableCategories,
  ]);

  const onFilter = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };
  const closeImport = () => {
    setImportModalOpen(false);
    setImportResult(null);
  };
  const firstLoad = loading && summary.totalExpected === undefined;
  const receivedShare = summary.totalExpected > 0 ? Math.min(100, ((summary.totalReceived || 0) / summary.totalExpected) * 100) : 0;
  const recon = selectedPaymentDetails?.reconciliation;
  const fin = selectedPaymentDetails?.financials;
  const detailOrder = selectedPaymentDetails?.order;

  const columns: Column<any>[] = [
    { key: "date", header: "Order Date", sortKey: "orderDate", cell: (o) => <DateCell value={o.orderDate} /> },
    { key: "id", header: channel.orderIdLabel, cell: (o: any) => <SubOrderId value={o.subOrderNo} className="max-w-[240px]" /> },
    { key: "sku", header: "SKU", cell: (o) => <Tag title={o.supplierSku}>{o.supplierSku || "N/A"}</Tag> },
    {
      key: "expected",
      header: "Expected Settlement",
      sortKey: "expectedSettlement",
      align: "right",
      cell: (o) => <CurrencyDisplay value={o.expectedSettlement} className="font-medium" />,
    },
    { key: "padtar", header: "Total Padtar", align: "right", cell: (o) => <CurrencyDisplay value={o.totalPadtar} muted /> },
    {
      key: "received",
      header: "Actual Bank Received",
      sortKey: "actualSettlement",
      align: "right",
      cell: (o) => <CurrencyDisplay value={o.actualBankReceived} muteZero className="font-medium" />,
    },
    { key: "profit", header: "Net Profit", align: "right", cell: (o) => <ProfitIndicator bold value={o.netProfit} /> },
    {
      key: "payDate",
      header: "Payment Date",
      cell: (o) =>
        hasPaymentDate(o.paymentDate) ? <span className="num">{formatDateOnly(o.paymentDate)}</span> : <span className="text-ink-2">Pending</span>,
    },
    { key: "status", header: "Payment Status", cell: (o) => <StatusBadge status={o.paymentStatus} /> },
    {
      key: "action",
      header: "Action",
      align: "right",
      pinned: true,
      cell: (o) => (
        <Button size="sm" icon={Eye} onClick={() => handleOpenDetails(o)} title="View complete payment reconciliation details">
          Details
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Payment Reconciliation"
        description={`Track expected ${channel.name} payouts, verify actual bank credits, and reconcile settlement gaps`}
      />

      <PageContainer>
        <Tabs
          label="Payment views"
          className="border-b border-line"
          value={view}
          onChange={setView}
          items={[
            { id: "dates", label: "By Payment Date" },
            { id: "orders", label: `By ${channel.orderIdLabel}` },
          ]}
        />

        {view === "dates" ? (
          <PayoutList />
        ) : (
        <>
        <div>
          <MetricGroup columns={4} className="rounded-b-none">
            <MetricCard
              label="Total Expected Settlement"
              icon={Wallet}
              loading={firstLoad}
              active={status === "ALL"}
              onClick={() => onFilter(setStatus)("ALL")}
              value={formatCurrency(summary.totalExpected)}
              description={`Reported by the ${channel.name} settlement report`}
            />
            <MetricCard
              label="Actual Bank Received"
              icon={Landmark}
              tone="positive"
              loading={firstLoad}
              active={status === "Received"}
              onClick={() => onFilter(setStatus)("Received")}
              value={formatCurrency(summary.totalReceived)}
              description={`Paid by ${channel.name} by NEFT`}
            />
            <MetricCard
              label="Pending Settlement"
              icon={Clock}
              tone="warning"
              loading={firstLoad}
              active={status === "Pending"}
              onClick={() => onFilter(setStatus)("Pending")}
              value={formatCurrency(summary.totalPending)}
              description={`Awaiting next ${channel.name} payout cycle`}
            />
            <MetricCard
              label="Settlement Difference"
              icon={Scale}
              loading={firstLoad}
              value={formatCurrency(summary.settlementDifference)}
              description="Expected vs received gap"
            />
          </MetricGroup>
          <div className="flex items-center gap-4 rounded-b-lg border border-t-0 border-line bg-surface px-5 py-3">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-warning-line" aria-hidden>
              <div className="h-full bg-positive" style={{ width: `${receivedShare}%` }} />
            </div>
            <span className="num shrink-0 text-xs text-ink-2">
              <span className="font-semibold text-ink">{receivedShare.toFixed(1)}%</span> of expected received
            </span>
          </div>
        </div>

        <ContentSection>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <form onSubmit={handleSearchSubmit} className="flex min-w-0 flex-1 basis-64 items-center gap-2 sm:max-w-lg">
              <SearchInput
                label="Search payments"
                placeholder={`Search ${channel.orderIdLabel}, SKU, Txn ID, Product...`}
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
            <div className="flex items-center gap-2">
              <Button icon={Upload} onClick={() => setImportModalOpen(true)} title="Import and reconcile bank statement records">
                Import Bank Statement
              </Button>
              <IconButton icon={RefreshCw} label="Refresh table data" tone="outline" spin={loading} onClick={() => fetchPayments()} />
            </div>
          </div>

          <FilterToolbar>
            <DateRangePicker startDate={startDate} endDate={endDate} period={period} onApply={handleDateApply} onClear={handleDateClear} />
            <FilterDropdown
              label="Payment status"
              value={status}
              onChange={onFilter(setStatus)}
              allLabel="All Payment Statuses"
              options={[
                { value: "Received", label: "Received in Bank" },
                { value: "Pending", label: "Pending" },
                { value: "Scheduled", label: "Scheduled" },
                { value: "Partially Received", label: "Partially Received" },
                { value: "Needs Reconciliation", label: "Needs Reconciliation" },
              ]}
            />
            <FilterDropdown
              label="Reconciliation"
              value={reconciliationStatus}
              onChange={onFilter(setReconciliationStatus)}
              allLabel="All Reconciliation"
              options={[
                { value: "Reconciled", label: "Reconciled (Bank Credit > 0)" },
                { value: "Unreconciled", label: "Unreconciled (Bank Credit = 0)" },
                { value: "Difference", label: "Discrepancy (Expected > Received)" },
              ]}
            />
            <FilterDropdown
              label="SKU"
              value={sku}
              onChange={onFilter(setSku)}
              allLabel={`All SKUs (${availableSkus.length})`}
              options={availableSkus.map((s) => ({ value: s, label: s }))}
            />
            <FilterDropdown
              label="Category"
              value={category}
              onChange={onFilter(setCategory)}
              allLabel="All Categories"
              options={availableCategories.map((c) => ({ value: c.id, label: c.name }))}
            />
          </FilterToolbar>
          <ActiveFilters chips={activeChips} onReset={handleResetFilters} />

          <TableSummary total={total} noun="payment records found" page={page} pageSize={limit} />
          <DataTable
            label="Payment records"
            columns={columns}
            rows={orders}
            rowKey={(o) => o.id}
            loading={loading}
            sort={{ by: sortBy, order: sortOrder }}
            onSort={handleSort}
            empty={{
              icon: CreditCard,
              title: "No payment reconciliation records found",
              description: "Try adjusting your search query, status, or date range filters.",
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
            noun="records"
          />
        </ContentSection>
        </>
        )}
      </PageContainer>

      <Drawer
        open={detailsLoading || !!selectedPaymentDetails}
        onClose={() => {
          setSelectedPaymentDetails(null);
          setDetailsLoading(false);
        }}
        title={
          detailOrder ? (
            <span className="flex items-center gap-1">
              <SubOrderId value={detailOrder.subOrderNo} />
            </span>
          ) : (
            "Payment details"
          )
        }
        description="Payment reconciliation breakdown"
        footer={
          <OverlayFooter className="justify-between">
            {detailOrder ? (
              <LinkButton href={`/orders/${detailOrder.subOrderNo}`} icon={ExternalLink}>View in Orders Page</LinkButton>
            ) : (
              <span />
            )}
            <Button
              onClick={() => {
                setSelectedPaymentDetails(null);
                setDetailsLoading(false);
              }}
            >
              Close
            </Button>
          </OverlayFooter>
        }
      >
        {!selectedPaymentDetails ? (
          <LoadingIndicator label="Loading payment details..." className="flex-1" />
        ) : (
          <OverlayBody className="space-y-6">
            <div className="rounded-lg border border-line bg-subtle p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold">Reconciliation status</span>
                <StatusBadge status={recon?.paymentStatus} />
              </div>
              <p className="mt-2 text-sm text-ink-2">{recon?.diagnosis}</p>
            </div>

            <section className="space-y-3">
              <SubHeading>Settlement and profit calculation</SubHeading>
              <FinancialSummary
                className="rounded-lg border border-line px-4 py-1"
                rows={[
                  { label: `Expected Settlement (${channel.name})`, value: formatCurrency(fin?.expectedSettlement) },
                  { label: "Total Padtar (Purchase Cost + Packaging + Shipping Label)", value: `- ${formatCurrency(fin?.totalPadtar)}` },
                  { label: "Expected Net Profit", value: <ProfitIndicator value={fin?.netProfit} />, strong: true },
                  { label: "Actual Bank Received (Verified Credits)", value: formatCurrency(fin?.actualBankReceived) },
                  {
                    label: "Difference (Expected vs Received)",
                    value: <span className={fin?.differenceAmount > 0 ? "text-warning" : undefined}>{formatCurrency(fin?.differenceAmount)}</span>,
                  },
                ]}
              />
            </section>

            <section className="space-y-3">
              <SubHeading>Order information</SubHeading>
              <DetailList
                items={[
                  { label: "Product Name", value: detailOrder?.productName || "Product", wide: true },
                  { label: "Supplier SKU", value: <Tag>{detailOrder?.supplierSku}</Tag> },
                  { label: "Order Date", value: formatDate(detailOrder?.orderDate) },
                  { label: "Quantity", value: `${detailOrder?.quantity || 1} Unit(s)` },
                  { label: "Order Status", value: detailOrder?.liveOrderStatus ? <StatusBadge status={detailOrder.liveOrderStatus} /> : "N/A" },
                  { label: "Courier Partner", value: detailOrder?.courierName || "N/A" },
                ]}
              />
            </section>

            <section className="space-y-3">
              <SubHeading>Bank and settlement references</SubHeading>
              <DetailList
                items={[
                  { label: `${channel.name} Transaction ID`, value: recon?.transactionId },
                  { label: "Settlement Reference", value: recon?.settlementReference },
                  { label: "Bank UTR / Reference", value: recon?.bankReference },
                  { label: "Payment Credit Date", value: hasPaymentDate(recon?.paymentDate) ? formatDateOnly(recon.paymentDate) : "Pending" },
                ]}
              />
            </section>

            <section className="space-y-3">
              <SubHeading>Verified bank credit entries</SubHeading>
              {selectedPaymentDetails.paymentsList?.length > 0 ? (
                <ul className="divide-y divide-line rounded-lg border border-line">
                  {selectedPaymentDetails.paymentsList.map((pt: any) => (
                    <li key={pt.id} className="space-y-1 px-4 py-3 text-sm">
                      <div className="flex items-center justify-between gap-3">
                        <span className="num min-w-0 break-all font-medium">UTR: {pt.referenceNo || "Direct Credit"}</span>
                        <ProfitIndicator value={pt.amount} />
                      </div>
                      <div className="flex flex-wrap justify-between gap-x-3 text-xs text-ink-2">
                        <span>Credit Date: {formatDate(pt.paymentDate)}</span>
                        <span>Mode: {pt.paymentMode || "NEFT"}</span>
                      </div>
                      {pt.notes && <p className="text-xs text-ink-2">{pt.notes}</p>}
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  icon={Landmark}
                  className="rounded-lg border border-line py-6"
                  title="No direct bank transactions recorded yet"
                  description="Awaiting bank statement match or payout disbursement."
                />
              )}
            </section>
          </OverlayBody>
        )}
      </Drawer>

      <Modal open={importModalOpen} onClose={closeImport} size="md" title="Import Bank Statement & Reconcile">
        <OverlayForm
          onSubmit={handleImportStatement}
          footer={
            <>
              <Button onClick={closeImport}>Close</Button>
              <Button type="submit" variant="primary" loading={importingStatement}>
                {importingStatement ? "Reconciling..." : "Reconcile Statement"}
              </Button>
            </>
          }
        >
          <FormField
            label="Paste Bank Statement Rows (CSV / TSV format)"
            hint="Format: Date, Narration / Ref, UTR Number, Credit Amount. Example: 2026-11-23, MEESHO AXISCN1542838094, UTR8912, 17219.48"
          >
            {(ids) => (
              <Textarea
                {...ids}
                rows={7}
                required
                className="num"
                placeholder={`2026-11-23, NEFT MEESHO PAYMENTS AXISCN1542838094, UTR8912, 17219.48\n2026-11-25, MEESHO PAYOUT 356422634794696512_1, CMS8921005, 379.31`}
                value={importRawText}
                onChange={(e) => setImportRawText(e.target.value)}
              />
            )}
          </FormField>
          {importResult && (
            <Alert tone="positive" title="Reconciliation Complete">
              Total Processed: <strong>{importResult.total}</strong>, Reconciled: <strong>{importResult.reconciled}</strong>, Flagged:{" "}
              <strong>{importResult.reconciliationRequired}</strong>, Skipped: <strong>{importResult.skipped}</strong>
            </Alert>
          )}
        </OverlayForm>
      </Modal>
    </>
  );
}
