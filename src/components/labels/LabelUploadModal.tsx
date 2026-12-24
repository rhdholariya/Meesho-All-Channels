"use client";

import { useEffect, useRef, useState } from "react";
import { UploadCloud } from "lucide-react";
import { Alert, Button, Column, DataTable, MetricCard, MetricGroup, Modal, OverlayBody, OverlayFooter } from "@/components/ui";
import { BusinessSelect } from "@/components/business/BusinessSelect";
import { useBusiness } from "@/components/business/BusinessProvider";
import { canUploadReports } from "@/lib/business";
import { cn, formatNumber } from "@/lib/utils";
import type { FileSummary, LabelProblem, UploadProgress, UploadSummary } from "@/lib/label-upload";

const number = (value: number) => <span className="num">{formatNumber(value)}</span>;

const fileColumns: Column<FileSummary>[] = [
  { key: "name", header: "File", cell: (f) => <div className="max-w-[260px] truncate" title={f.name}>{f.name}</div> },
  { key: "pages", header: "Pages", align: "right", cell: (f) => number(f.pages) },
  { key: "saved", header: "Saved", align: "right", cell: (f) => <span className="font-medium">{number(f.saved)}</span> },
  { key: "duplicates", header: "Duplicates", align: "right", cell: (f) => number(f.duplicates) },
  { key: "other", header: "Not Labels", align: "right", cell: (f) => number(f.otherPages) },
  { key: "problems", header: "Problems", align: "right", cell: (f) => number(f.problems) },
];

const problemColumns: Column<LabelProblem>[] = [
  { key: "file", header: "File", cell: (p) => <div className="max-w-[260px] truncate" title={p.file}>{p.file}</div> },
  { key: "page", header: "Page", align: "right", cell: (p) => <span className="num">{p.page ?? "-"}</span> },
  { key: "reason", header: "Reason", wrap: true, cell: (p) => p.reason },
];

const plural = (n: number, one: string, many: string) => `${formatNumber(n)} ${n === 1 ? one : many}`;

export function LabelUploadModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [summary, setSummary] = useState<UploadSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { business, businesses } = useBusiness();
  const [targetId, setTargetId] = useState(business.id);
  const target = businesses.find((b) => b.id === targetId) ?? business;
  const blocked = !canUploadReports(target);
  const busy = progress !== null;

  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  const start = async (files: File[]) => {
    if (!files.length || busyRef.current || blocked) return;
    busyRef.current = true;
    setSummary(null);
    setError(null);
    setProgress({ stage: "reading", done: 0, total: 0, detail: "Opening files" });
    try {
      const { uploadLabels } = await import("@/lib/label-upload");
      setSummary(await uploadLabels(files, target.id, businesses, setProgress));
    } catch (e: any) {
      setError(e?.message || "The labels could not be processed.");
    } finally {
      busyRef.current = false;
      setProgress(null);
      onSaved();
    }
  };

  const close = () => {
    if (busyRef.current) return;
    setSummary(null);
    setError(null);
    setTargetId(business.id);
    onClose();
  };

  const percent = progress?.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <Modal
      open={open}
      onClose={close}
      size="lg"
      title="Upload Labels"
      description="Each label is matched to its sub order and saved as its own PDF. Duplicates are ignored."
      footer={
        <OverlayFooter>
          <Button onClick={close} disabled={busy}>{summary ? "Done" : "Close"}</Button>
        </OverlayFooter>
      }
    >
      <OverlayBody className="space-y-4">
        <BusinessSelect
          value={target.id}
          disabled={busy}
          onChange={(id) => {
            setTargetId(id);
            setSummary(null);
            setError(null);
          }}
        />
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.zip"
          aria-label="Label PDF or ZIP files"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = ""; // so the same file can be chosen again
            start(files);
          }}
        />

        {!busy && !blocked && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              start(Array.from(e.dataTransfer.files));
            }}
            className={cn(
              "focus-ring motion-ui flex w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-6 text-center transition-colors",
              summary ? "py-4" : "py-10",
              dragging ? "border-accent bg-accent-soft" : "border-line-strong bg-subtle hover:border-ink-3"
            )}
          >
            <UploadCloud className="mb-1 h-6 w-6 text-ink-2" strokeWidth={1.5} aria-hidden />
            <span className="text-sm font-medium">{summary ? "Upload more labels" : "Drag and drop labels, or click to browse"}</span>
            <span className="text-xs text-ink-2">A ZIP with folders, a single PDF, or several files together</span>
          </button>
        )}

        {progress && (
          <div role="status" className="space-y-2 rounded-lg border border-line p-4">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-medium">{progress.stage === "saving" ? "Saving labels..." : "Reading and saving labels..."}</span>
              {progress.total > 0 && <span className="num shrink-0 text-ink-2">{progress.done} of {plural(progress.total, "file", "files")}</span>}
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-canvas">
              <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${Math.max(percent, 3)}%` }} />
            </div>
            <p className="truncate text-xs text-ink-2" title={progress.detail}>{progress.detail}</p>
            <p className="text-xs text-ink-2">Keep this page open until it finishes.</p>
          </div>
        )}

        {error && <Alert tone="negative" title="Upload failed">{error}</Alert>}

        {summary && <Summary summary={summary} />}
      </OverlayBody>
    </Modal>
  );
}

function Summary({ summary }: { summary: UploadSummary }) {
  const waiting = summary.waitingForOrder.length;
  const nothingNew = summary.saved === 0 && !summary.problems.length;
  return (
    <div className="space-y-4">
      <Alert
        tone={summary.problems.length ? "warning" : nothingNew ? "info" : "positive"}
        title={
          summary.saved === 0
            ? summary.duplicates > 0
              ? "No new labels. All of these were uploaded before."
              : "No labels were saved."
            : `Assigned labels for ${plural(summary.assignedOrders, "order", "orders")} successfully`
        }
      >
        {summary.duplicates > 0 && `${plural(summary.duplicates, "duplicate", "duplicates")} ignored. `}
        {waiting > 0 && `${plural(waiting, "label is", "labels are")} saved and will link when the order is imported. `}
        {summary.exchanges > 0 && `${plural(summary.exchanges, "is an exchange label", "are exchange labels")}. `}
        {summary.failed > 0 && `${plural(summary.failed, "label was", "labels were")} not saved. Upload the same file again to retry.`}
      </Alert>

      <MetricGroup columns="4c">
        <MetricCard compact label="Files Read" value={formatNumber(summary.files.length)} />
        <MetricCard compact label="Pages Checked" value={formatNumber(summary.pages)} />
        <MetricCard compact label="Labels Found" value={formatNumber(summary.labels)} />
        <MetricCard compact label="New Labels Saved" tone="positive" value={formatNumber(summary.saved)} />
        <MetricCard compact label="Duplicates Ignored" value={formatNumber(summary.duplicates)} />
        <MetricCard compact label="Order Not Imported" tone={waiting ? "warning" : "default"} value={formatNumber(waiting)} />
        <MetricCard compact label="Not Labels" value={formatNumber(summary.otherPages)} />
        <MetricCard compact label="Problems" tone={summary.problems.length ? "negative" : "default"} value={formatNumber(summary.problems.length)} />
      </MetricGroup>

      {summary.problems.length > 0 && (
        <section className="overflow-hidden rounded-lg border border-line">
          <p className="px-4 py-2.5 text-sm font-semibold">Needs attention</p>
          <DataTable compact label="Label problems" columns={problemColumns} rows={summary.problems} rowKey={(_, i) => String(i)} maxHeight="max-h-60" empty={{ title: "No problems" }} />
        </section>
      )}

      {waiting > 0 && (
        <details className="rounded-lg border border-line px-4 py-2.5 text-sm">
          <summary className="cursor-pointer font-semibold">Sub orders not imported yet ({waiting})</summary>
          <p className="num mt-2 max-h-40 overflow-y-auto whitespace-pre-line text-ink-2">{summary.waitingForOrder.join("\n")}</p>
        </details>
      )}

      {summary.files.length > 0 && (
        <section className="overflow-hidden rounded-lg border border-line">
          <p className="px-4 py-2.5 text-sm font-semibold">Summary by file</p>
          <DataTable compact label="Files" columns={fileColumns} rows={summary.files} rowKey={(f) => f.name} maxHeight="max-h-72" empty={{ title: "No files" }} />
        </section>
      )}
    </div>
  );
}
