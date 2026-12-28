"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, FileSpreadsheet, History, UploadCloud, X } from "lucide-react";
import { PageHeader } from "@/components/shell/Header";
import {
  Alert,
  Button,
  Column,
  ContentSection,
  CopyId,
  CurrencyDisplay,
  DataTable,
  DateCell,
  IconButton,
  LinkButton,
  LoadingIndicator,
  MetricCard,
  MetricGroup,
  PageContainer,
  Select,
  StackedCell,
  StatusBadge,
  TableSummary,
  Tag,
  useToast,
} from "@/components/ui";
import { BusinessSelect } from "@/components/business/BusinessSelect";
import { useBusiness } from "@/components/business/BusinessProvider";
import { businessLabel, canUploadReports, channelOf } from "@/lib/business";
import type { Channel } from "@/lib/channels";
import { cn, formatNumber } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";

/** The first column is named after the channel: Meesho calls it a Sub Order ID, Flipkart an Order item ID. */
const previewColumns = (channel: Channel): Column<any>[] => [
  { key: "id", header: channel.orderIdLabel, cell: (r) => <span className="num font-medium">{r.subOrderNo}</span> },
  { key: "date", header: "Order Date", cell: (r) => <span className="num">{r.orderDate}</span> },
  { key: "product", header: "Product Name", cell: (r) => <div className="max-w-[280px] truncate" title={r.productName}>{r.productName}</div> },
  { key: "sku", header: "SKU", cell: (r) => <Tag title={r.sku}>{r.sku}</Tag> },
  { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.liveOrderStatus} /> },
  { key: "settlement", header: "Settlement", align: "right", cell: (r) => <span className="num font-medium">₹{r.finalSettlement || "0"}</span> },
];

const claimPreviewColumns: Column<any>[] = [
  { key: "ticket", header: "Ticket ID", cell: (r) => <span className="num font-medium">{r.ticketId}</span> },
  { key: "id", header: "Order ID", cell: (r: any) => <span className="num">{r.subOrderNo}</span> },
  { key: "sku", header: "SKU", cell: (r) => <Tag title={r.sku}>{r.sku}</Tag> },
  { key: "issue", header: "Issue", cell: (r) => <div className="max-w-[260px] truncate" title={r.issue}>{r.issue}</div> },
  { key: "created", header: "Created", cell: (r) => <DateCell value={r.createdDate} /> },
  { key: "approved", header: "Approved", align: "right", cell: (r) => (r.approvedAmount ? <CurrencyDisplay value={r.approvedAmount} className="font-medium" /> : <span className="text-ink-2">-</span>) },
  { key: "status", header: "Ticket Status", cell: (r) => <StatusBadge status={r.ticketStatus} /> },
  { key: "order", header: "Order", cell: (r) => (r.orderFound ? "Found" : <span className="text-warning">Not uploaded yet</span>) },
];

const historyColumns: Column<any>[] = [
  { key: "batch", header: "Batch ID", cell: (h) => <CopyId value={h.id} label="Copy batch ID" className="max-w-[140px]" /> },
  {
    key: "file",
    header: "File Name",
    cell: (h) => <StackedCell className="max-w-[420px]" primary={<span className="font-medium" title={h.fileName}>{h.fileName}</span>} secondary={h.notes} />,
  },
  {
    key: "type",
    header: "Type",
    cell: (h) => <span className="text-ink-2">{h.fileType === "CLAIMS" ? "Claim tickets" : h.fileType === "RETURNS" ? "Returns" : "Orders & payments"}</span>,
  },
  { key: "date", header: "Import Date", cell: (h) => <DateCell value={h.importedAt} /> },
  { key: "rows", header: "Rows Processed", align: "right", cell: (h) => <span className="num font-medium">{formatNumber(h.totalRows)}</span> },
  { key: "new", header: "New", align: "right", cell: (h) => <span className="num text-ink-2">{formatNumber(h.newOrders)}</span> },
  { key: "updated", header: "Updated", align: "right", cell: (h) => <span className="num text-ink-2">{formatNumber(h.updatedOrders)}</span> },
  {
    key: "settlement",
    header: "Settlement Total",
    align: "right",
    cell: (h) =>
      h.settlementSum === undefined ? (
        <span className="text-ink-2" title="Settlement totals are not stored for imports">Not recorded</span>
      ) : (
        <CurrencyDisplay value={h.settlementSum} />
      ),
  },
  { key: "status", header: "Status", cell: (h) => <StatusBadge status={h.status} /> },
];

export default function ImportPage() {
  const toast = useToast();
  const { business, businesses, select } = useBusiness();
  // The business this file is saved under. Starts as the one on screen.
  const [targetId, setTargetId] = useState(business.id);
  const target = businesses.find((b) => b.id === targetId) ?? business;
  const blocked = !canUploadReports(target);
  // Every label on this page follows the channel of the business the file is going to.
  const channel = channelOf(target.platform);
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewData, setPreviewData] = useState<any>(null);

  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<any>(null);

  const [history, setHistory] = useState<any[]>([]);
  const [unknownSkus, setUnknownSkus] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);

  // Mapping state
  const [mappingSku, setMappingSku] = useState("");
  const [targets, setTargets] = useState<Record<string, string>>({});

  const fetchHistoryAndUnknown = () => {
    apiFetch("/api/import/history")
      .then((r) => r.json())
      .then((d) => d.success && setHistory(d.batches))
      .finally(() => setHistoryLoading(false));
    apiFetch("/api/import/unknown-skus")
      .then((r) => r.json())
      .then((d) => d.success && setUnknownSkus(d.unknownSkus));
    apiFetch("/api/products")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          setProducts(d.products);
        }
      });
  };

  useEffect(() => {
    fetchHistoryAndUnknown();
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    e.target.value = ""; // so the same file can be chosen again
    if (selectedFile) previewFile(selectedFile);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (previewing || importing || blocked) return;
    const dropped = e.dataTransfer.files?.[0];
    if (!dropped) return;
    if (!/\.(xlsx|xls|zip|csv)$/i.test(dropped.name)) {
      setError(`${dropped.name} is not supported. Use a .xlsx, .xls, .zip or .csv file.`);
      return;
    }
    previewFile(dropped);
  };

  const changeTarget = (id: string) => {
    setTargetId(id);
    setPreviewData(null);
    setImportResult(null);
    setError(null);
    // New and existing orders are counted per business, so check the chosen file again.
    const next = businesses.find((b) => b.id === id);
    if (file && (!next || canUploadReports(next))) previewFile(file, id);
  };

  const previewFile = async (selectedFile: File, businessId = target.id) => {
    setError(null);
    setFile(selectedFile);
    setPreviewData(null);
    setImportResult(null);

    // Auto preview
    setPreviewing(true);
    const formData = new FormData();
    formData.append("file", selectedFile);

    try {
      const res = await apiFetch("/api/import/preview", {
        method: "POST",
        body: formData,
      }, businessId);
      const data = await res.json();
      if (data.success) {
        setPreviewData(data);
      } else {
        setError(data.error || "Failed to preview file");
      }
    } catch (err: any) {
      setError("Error reading file: " + err.message);
    } finally {
      setPreviewing(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!file) return;
    setImporting(true);
    setError(null);

    const formData = new FormData();
    formData.append("file", file);
    if (previewData?.selectedSheet) {
      formData.append("selectedSheet", previewData.selectedSheet);
    }

    try {
      const res = await apiFetch("/api/import/execute", {
        method: "POST",
        body: formData,
      }, target.id);
      const data = await res.json();
      if (data.success) {
        setImportResult(data);
        setPreviewData(null);
        setFile(null);
        toast.success("Import completed.");
        fetchHistoryAndUnknown();
      } else {
        setError(data.error || "Failed to execute import");
      }
    } catch (err: any) {
      setError("Import error: " + err.message);
    } finally {
      setImporting(false);
    }
  };

  const handleMapSku = async (sku: string) => {
    const targetProductId = targets[sku] || products[0]?.id;
    if (!targetProductId) return;
    setMappingSku(sku);
    const res = await apiFetch("/api/import/unknown-skus", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sku, productId: targetProductId }),
    });

    const data = await res.json();
    setMappingSku("");
    if (data.success) {
      toast.success(`Mapped ${data.updatedOrders} orders to the product.`);
      fetchHistoryAndUnknown();
    } else {
      toast.error(data.error || "Failed to map SKU");
    }
  };

  const browse = () => inputRef.current?.click();
  const clearFile = () => {
    setFile(null);
    setPreviewData(null);
    setError(null);
  };
  const busy = previewing || importing;
  const isClaims = previewData?.kind === "claims";
  const openTarget = <Button size="sm" onClick={() => select(target.id)}>Open {target.businessName}</Button>;

  return (
    <>
      <PageHeader
        title="Import System"
        description={`Upload ${channel.name} order and payment reports with duplicate detection`}
      />

      <PageContainer>
        {unknownSkus.length > 0 && (
          <section className="rounded-lg border border-warning-line bg-surface" aria-label="Unmapped SKUs">
            <div className="flex items-start gap-3 rounded-t-lg border-b border-warning-line bg-warning-soft px-4 py-3 sm:px-5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
              <div className="text-sm">
                <h2 className="font-semibold">
                  {unknownSkus.length} unmapped {unknownSkus.length === 1 ? "SKU requires" : "SKUs require"} catalog mapping
                </h2>
                <p className="text-ink-2">
                  Orders with these SKUs were saved safely, but need to be linked to a product to compute exact profit and Padtar costs.
                  {products.length === 0 && ` ${business.businessName} has no products yet, so add them first.`}
                </p>
              </div>
              {products.length === 0 && <LinkButton href="/products" size="sm" className="ml-auto shrink-0">Add Products</LinkButton>}
            </div>
            <ul className="divide-y divide-line">
              {unknownSkus.map((u) => (
                <li key={u.sku} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0 text-sm">
                    <p className="break-words font-medium">{u.sku}</p>
                    <p className="break-words text-xs text-ink-2">
                      Sample: {u.sampleName} ({u.orderCount} {u.orderCount === 1 ? "order" : "orders"})
                    </p>
                  </div>
                  {products.length > 0 && <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    <Select
                      aria-label={`Map ${u.sku} to product`}
                      value={targets[u.sku] || products[0]?.id || ""}
                      onChange={(e) => setTargets({ ...targets, [u.sku]: e.target.value })}
                      wrapperClassName="w-full sm:w-80"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          Map to: {p.sku} - {p.name.slice(0, 35)}
                        </option>
                      ))}
                    </Select>
                    <Button loading={mappingSku === u.sku} onClick={() => handleMapSku(u.sku)}>Link & Recalculate</Button>
                  </div>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <ContentSection
          title={`Upload a ${channel.name} report`}
          description={
            target.platform === "FLIPKART"
              ? "Fulfilment > Orders fills products, dates and statuses. Payment > Settled Transactions and Total Outstanding fill the money. Fulfilment > Returns fills reverse shipments."
              : "Payments and order reports (Excel or ZIP) update settlements and order statuses. Claim tickets (CSV) update your claims."
          }
          bodyClassName="space-y-4 p-4 sm:p-5"
        >
          <BusinessSelect value={target.id} onChange={changeTarget} disabled={busy} />
          <input
            ref={inputRef}
            type="file"
            id="file-upload"
            accept=".xlsx,.xls,.zip,.csv"
            aria-label={`${channel.name} report file`}
            onChange={handleFileChange}
            className="sr-only"
            tabIndex={-1}
          />
          <button
            type="button"
            onClick={browse}
            disabled={busy || blocked}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={cn(
              "focus-ring motion-ui flex w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-6 py-10 text-center transition-colors disabled:cursor-not-allowed disabled:opacity-60",
              dragging ? "border-accent bg-accent-soft" : "border-line-strong bg-subtle hover:border-ink-3"
            )}
          >
            <UploadCloud className="mb-2 h-6 w-6 text-ink-2" strokeWidth={1.5} aria-hidden />
            <span className="text-sm font-medium">
              {dragging ? "Drop the file to preview it" : `Drag and drop a ${channel.name} report, or click to browse`}
            </span>
            <span className="text-xs text-ink-2">{channel.acceptedFiles}, exported from the {channel.reportSource}</span>
          </button>

          {error && (
            <Alert tone="negative" title="Import failed" onDismiss={() => setError(null)}>
              {error}
            </Alert>
          )}

          {previewing && <LoadingIndicator label="Reading the file and preparing a preview..." className="py-6" />}

          {importing && (
            <div role="status" className="space-y-2 rounded-lg border border-line p-4">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 truncate font-medium">{file?.name}</span>
                <span className="shrink-0 text-ink-2">Importing {formatNumber(previewData?.totalRows)} rows...</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-canvas">
                <div className="h-full w-1/3 animate-pulse rounded-full bg-accent" />
              </div>
              <p className="text-xs text-ink-2">Large reports can take up to a minute. Keep this page open.</p>
            </div>
          )}

          {importResult?.kind === "claims" && (
            <Alert
              tone={importResult.errors?.length ? "warning" : "positive"}
              title={`Claim tickets imported to ${businessLabel(target)}`}
              onDismiss={() => setImportResult(null)}
              action={target.id === business.id ? <LinkButton href="/claims" size="sm">View Claims</LinkButton> : openTarget}
            >
              Read <strong>{formatNumber(importResult.totalRows)}</strong> tickets: <strong>{formatNumber(importResult.newClaims)}</strong> new,{" "}
              <strong>{formatNumber(importResult.updatedClaims)}</strong> updated, {formatNumber(importResult.unchangedClaims)} unchanged.
              {importResult.unlinkedOrders > 0 && ` ${importResult.unlinkedOrders} are waiting for their order to be uploaded.`}
              {importResult.errors?.length > 0 && ` ${importResult.errors.length} rows had errors: ${importResult.errors[0]}`}
            </Alert>
          )}

          {importResult && importResult.kind !== "claims" && (
            <Alert
              tone="positive"
              title={`Import completed for ${businessLabel(target)}`}
              onDismiss={() => setImportResult(null)}
              action={target.id === business.id ? undefined : openTarget}
            >
              Processed <strong>{formatNumber(importResult.totalRows)}</strong> rows: added <strong>{formatNumber(importResult.newOrders)}</strong> new
              orders and updated <strong>{formatNumber(importResult.updatedOrders)}</strong> existing orders.
              {importResult.errors?.length > 0 && ` ${importResult.errors.length} rows were not saved: ${importResult.errors[0]}`}
            </Alert>
          )}

          {previewData && (
            <div className="rounded-lg border border-line">
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-positive" aria-hidden />
                  <div className="min-w-0 text-sm">
                    <p className="break-all font-medium">{file?.name}</p>
                    <p className="text-xs text-ink-2">
                      {isClaims
                        ? `${channel.name} claim tickets, ${formatNumber(previewData.totalRows)} tickets`
                        : `Sheet ${previewData.selectedSheet}, ${formatNumber(previewData.totalRows)} rows`}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <IconButton icon={X} label="Remove file" disabled={importing} onClick={clearFile} />
                  <Button variant="primary" onClick={handleConfirmImport} loading={importing}>
                    {importing ? "Importing Data..." : `Save to ${businessLabel(target)}`}
                  </Button>
                </div>
              </div>

              {isClaims ? (
                <MetricGroup columns="4c" className="rounded-none border-x-0 border-b-0">
                  <MetricCard compact label="Tickets in File" value={formatNumber(previewData.totalRows)} />
                  <MetricCard compact label="New Claims to Add" value={formatNumber(previewData.newClaims)} />
                  <MetricCard compact label="Existing to Update" value={formatNumber(previewData.existingClaims)} />
                  <MetricCard
                    compact
                    label="Order Not Uploaded Yet"
                    tone={previewData.unlinkedOrders > 0 ? "warning" : "default"}
                    value={formatNumber(previewData.unlinkedOrders)}
                  />
                </MetricGroup>
              ) : (
              <MetricGroup columns="4c" className="rounded-none border-x-0 border-b-0">
                <MetricCard compact label="Total Rows in Sheet" value={formatNumber(previewData.totalRows)} />
                <MetricCard compact label="New Orders to Add" value={formatNumber(previewData.newSubOrdersCount)} />
                <MetricCard compact label="Existing to Update" value={formatNumber(previewData.existingSubOrdersCount)} />
                <MetricCard
                  compact
                  label="Unknown SKUs"
                  tone={previewData.unknownSkus.length > 0 ? "warning" : "default"}
                  value={formatNumber(previewData.unknownSkus.length)}
                />
              </MetricGroup>
              )}
              {previewData.errors?.length > 0 && (
                <p className="border-t border-line px-4 py-2.5 text-sm text-warning">
                  {previewData.errors.length} rows will be skipped: {previewData.errors[0]}
                </p>
              )}

              {previewData.newSupplierId && (
                <p className="border-t border-line bg-warning-soft px-4 py-2.5 text-sm">
                  This file is from {channel.name} supplier ID <strong className="num">{previewData.newSupplierId}</strong>. Saving it links that ID to{" "}
                  <strong>{businessLabel(target)}</strong>, and files from other suppliers will then be refused.
                </p>
              )}

              <p className="border-t border-line px-4 py-2.5 text-sm font-semibold">First 10 data rows</p>
              <DataTable
                compact
                label="File preview"
                columns={isClaims ? claimPreviewColumns : previewColumns(channel)}
                rows={previewData.previewRows}
                rowKey={(_, i) => String(i)}
                empty={{ title: "No data rows in this sheet" }}
              />
            </div>
          )}
        </ContentSection>

        <ContentSection title="Import History Log">
          <TableSummary total={history.length} noun={history.length === 1 ? "recent batch" : "recent batches"} />
          <DataTable
            label="Import history"
            columns={historyColumns}
            rows={history}
            rowKey={(h) => h.id}
            loading={historyLoading}
            empty={{ icon: History, title: "No import history recorded yet", description: `Upload your first ${channel.name} report above.` }}
          />
        </ContentSection>
      </PageContainer>
    </>
  );
}
