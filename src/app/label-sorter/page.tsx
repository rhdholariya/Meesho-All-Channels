"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Download, UploadCloud } from "lucide-react";
import { PageHeader } from "@/components/shell/Header";
import { Alert, Button, ContentSection, MetricCard, MetricGroup, PageContainer } from "@/components/ui";
import { COURIERS, countProducts, type LabelProduct, type SortGroup } from "@/lib/label-sort";
import { useBusiness } from "@/components/business/BusinessProvider";
import { useLabels } from "@/components/labels/LabelProvider";
import type { LabelToSave, SavedForBusiness } from "@/lib/label-save";
import type { SortedLabels } from "@/lib/label-sort-pdf";
import { cn, formatNumber } from "@/lib/utils";

const PRODUCTS = [
  "Adult Diaper, 20 Pcs: M, L, XL, XXL",
  "Baby Diaper S: 25, 50, 75 Pcs",
  "Baby Diaper M: 25, 50, 75 Pcs",
  "Baby Diaper L: 25, 50 Pcs",
  "Any other product",
  "Baby Diaper L, 75 Pcs, always last",
];

const pagesOf = (from: number, to: number) => (from === to ? `Page ${from}` : `Pages ${from} - ${to}`);

/** Counts take their box's colour, so they never look like the size next to them. */
const COUNT_TONES: Record<string, string> = {
  Delhivery: "text-info-strong",
  Shadowfax: "text-warning-strong",
  "Xpress Bees": "text-positive-strong",
  Valmo: "text-accent-strong",
};
const HEADER_TONES: Record<string, string> = {
  Delhivery: "bg-info-soft border-info-line text-info-strong",
  Shadowfax: "bg-warning-soft border-warning-line text-warning-strong",
  "Xpress Bees": "bg-positive-soft border-positive-line text-positive-strong",
  Valmo: "bg-accent-soft border-accent-line text-accent-strong",
};

/** "L - 75" in large type. Adult packs are filled in, so they are not mistaken for baby ones. */
function ProductTag({ product }: { product: LabelProduct }) {
  return (
    <span
      className={cn(
        "num inline-block whitespace-nowrap rounded-md border px-2.5 py-0.5 text-xl font-bold",
        product.kind === "Adult" ? "border-brand bg-brand text-surface" : "border-line-strong bg-surface text-ink"
      )}
    >
      {product.size} - {product.pack}
    </span>
  );
}

/** Every product counted over all couriers. */
function OrdersSummary({ groups }: { groups: SortGroup[] }) {
  const products = countProducts(groups);
  return (
    <section aria-label="All orders summary" className="overflow-hidden rounded-lg border border-violet-200 bg-violet-50">
      <h3 className="px-4 pt-3 text-md font-bold uppercase text-violet-800">All Orders Summary</h3>
      <ul className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {products.map((p) => (
          <li key={p.name} className="flex items-center justify-between gap-3 rounded-lg border border-violet-200 bg-surface px-4 py-3">
            <div className="min-w-0">
              {p.product ? <ProductTag product={p.product} /> : <p className="truncate text-sm font-medium" title={p.name}>{p.name}</p>}
              {p.product && <p className="mt-1 text-xs text-ink-2">{p.product.kind} Diaper</p>}
            </div>
            <p className="shrink-0 text-right text-violet-700">
              <span className="num block text-3xl font-bold">{formatNumber(p.labels)}</span>
              <span className="block text-xs">{p.labels === 1 ? "order" : "orders"}</span>
            </p>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between gap-3 border-t border-violet-200 bg-violet-100 px-4 py-3 text-violet-800">
        <p className="text-md font-bold uppercase">Total All Orders</p>
        <span className="num pr-4 text-3xl font-bold">{formatNumber(products.reduce((sum, p) => sum + p.labels, 0))}</span>
      </div>
    </section>
  );
}

/** Everything to pack for one courier, in the order it is in the PDF. */
function CourierBox({ name, groups }: { name: string; groups: SortGroup[] }) {
  const labels = groups.reduce((sum, g) => sum + g.labels, 0);
  const tone = HEADER_TONES[name] ?? "border-line bg-subtle text-ink";
  const isPages = groups.some((g) => g.type === "other-pages");
  return (
    <section aria-label={name} className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface">
      <h3 className={cn("truncate border-b px-4 py-2.5 text-md font-bold uppercase", tone)} title={name}>{name}</h3>
      <ul className="divide-y divide-line">
        {groups.map((g) => (
          <li key={g.from} className={cn("flex items-center justify-between gap-3 px-4 py-2.5", g.type === "last" && "bg-subtle")}>
            <div className="min-w-0">
              {g.product ? (
                <ProductTag product={g.product} />
              ) : (
                <p className="truncate text-sm font-medium" title={g.name}>{g.name}</p>
              )}
              <p className="num mt-1 text-xs text-ink-2">
                {g.product && `${g.product.kind} Diaper, `}
                {g.product ? pagesOf(g.from, g.to).toLowerCase() : pagesOf(g.from, g.to)}
              </p>
            </div>
            <span className={cn("num shrink-0 text-2xl font-bold", COUNT_TONES[name])}>{formatNumber(g.labels)}</span>
          </li>
        ))}
      </ul>
      {/* Pushed to the bottom, so the totals of all couriers sit on one line */}
      <div className={cn("mt-auto flex items-center justify-between gap-3 border-t-2 px-4 py-3", tone)}>
        <div className="min-w-0">
          <p className="text-sm font-bold uppercase leading-5">Total {isPages ? "Pages" : name}</p>
          <p className="num text-xs text-ink-2">{groups.length ? pagesOf(groups[0].from, groups[groups.length - 1].to) : "No labels"}</p>
        </div>
        <span className="num shrink-0 text-3xl font-bold">{formatNumber(labels)}</span>
      </div>
    </section>
  );
}

/** The four couriers always, then anything that belongs to none of them. */
function courierBoxes(groups: SortGroup[]) {
  const nameOf = (g: SortGroup) => g.courier || g.name;
  const names = [...new Set<string>([...COURIERS, ...groups.map(nameOf)])];
  return names.map((name) => ({ name, groups: groups.filter((g) => nameOf(g) === name) }));
}

interface Saving {
  progress: { done: number; total: number } | null;
  results: SavedForBusiness[];
  /** Set when saving could not start at all. */
  error: string;
}

/** What happened to the labels: which account each went to, and whether its order is there yet. */
function SavedLabels({ saving, labels, onRetry }: { saving: Saving; labels: LabelToSave[]; onRetry: () => void }) {
  const unknown = labels.filter((l) => !l.owner.business);
  const failed = saving.error || saving.results.find((r) => r.error)?.error;
  return (
    <section aria-label="Saved with orders" className="space-y-3 rounded-lg border border-line p-4">
      <h3 className="flex items-center gap-2 text-md font-bold uppercase">
        {!saving.progress && !failed && <CheckCircle2 className="h-5 w-5 text-positive" aria-hidden />}
        {saving.progress ? "Saving labels with their orders..." : "Labels saved with orders"}
      </h3>
      {saving.progress && (
        <div role="status" className="space-y-1.5">
          <div className="h-1.5 overflow-hidden rounded-full bg-canvas">
            <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${saving.progress.total ? Math.max(3, (saving.progress.done / saving.progress.total) * 100) : 3}%` }} />
          </div>
          <p className="num text-xs text-ink-2">{saving.progress.done} of {saving.progress.total}. You can download the sorted PDF now, but keep this page open.</p>
        </div>
      )}
      {failed && !saving.progress && (
        <Alert tone="negative" title="Some labels were not saved" action={<Button size="sm" onClick={onRetry}>Try again</Button>}>
          {failed}. The sorted PDF is not affected. Labels that were saved are not saved twice.
        </Alert>
      )}
      {!saving.progress && saving.results.length > 0 && (
        <div className="grid gap-3 lg:grid-cols-2">
          {saving.results.map((r) => (
            <div key={r.business.id} className="rounded-lg border border-line">
              <p className="flex items-center justify-between gap-3 border-b border-line bg-subtle px-4 py-2.5 font-semibold">
                <span className="truncate">{r.business.businessName}</span>
                <span className="num shrink-0">{formatNumber(r.labels)} {r.labels === 1 ? "label" : "labels"}</span>
              </p>
              <dl className="grid grid-cols-3 divide-x divide-line text-center">
                {[
                  { label: "Attached to order", value: r.attached, tone: "text-positive-strong" },
                  { label: "Waiting for order", value: r.waiting, tone: "text-warning-strong" },
                  { label: "Already saved", value: r.alreadySaved, tone: "text-ink-2" },
                ].map((x) => (
                  <div key={x.label} className="flex flex-col-reverse px-2 py-3">
                    <dt className="text-xs text-ink-2">{x.label}</dt>
                    <dd className={cn("num text-2xl font-bold", x.tone)}>{formatNumber(x.value)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      )}
      {!saving.progress && saving.results.some((r) => r.waiting) && (
        <p className="text-sm text-ink-2">Waiting labels are saved. Each one shows on its order as soon as the report with that order is uploaded.</p>
      )}
      {unknown.length > 0 && (
        <Alert tone="warning" title={`${unknown.length} ${unknown.length === 1 ? "label was" : "labels were"} not saved, because the account is not clear`}>
          They are in the sorted PDF. {unknown[0].owner.reason}. Check the GSTIN of your businesses in Settings, then sort the PDF again.
        </Alert>
      )}
    </section>
  );
}

export default function LabelSorterPage() {
  const { businesses } = useBusiness();
  const { refresh } = useLabels();
  const [saving, setSaving] = useState<Saving | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<(SortedLabels & { url: string; rollUrl: string | null }) | null>(null);
  const [error, setError] = useState("");

  // Frees the finished PDF when it is replaced or the page is left
  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url);
      if (result?.rollUrl) URL.revokeObjectURL(result.rollUrl);
    },
    [result]
  );

  const busySaving = !!saving?.progress;
  useEffect(() => {
    if (!busySaving) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busySaving]);

  /** Runs after sorting, so the PDF is never held up. Safe to repeat. */
  const save = async (labels: LabelToSave[]) => {
    setSaving({ progress: { done: 0, total: 0 }, results: [], error: "" });
    try {
      const { saveLabels } = await import("@/lib/label-save");
      const results = await saveLabels(labels, (done, total) => setSaving({ progress: { done, total }, results: [], error: "" }));
      setSaving({ progress: null, results, error: "" });
    } catch (e: any) {
      setSaving({ progress: null, results: [], error: e?.message || "The labels could not be saved" });
    }
    refresh();
  };

  const start = async (files: File[]) => {
    if (!files.length || busyRef.current) return;
    setError("");
    setResult(null);
    setSaving(null);
    const wrong = files.find((f) => !/\.pdf$/i.test(f.name));
    if (wrong) return setError(`${wrong.name} is not a PDF file.`);
    busyRef.current = true;
    setProgress({ done: 0, total: 0 });
    try {
      const { sortLabels } = await import("@/lib/label-sort-pdf");
      const sorted = await sortLabels(files, businesses, (done, total) => setProgress({ done, total }));
      setResult({ ...sorted, url: URL.createObjectURL(sorted.pdf), rollUrl: sorted.roll && URL.createObjectURL(sorted.roll.pdf) });
      setProgress(null);
      await save(sorted.labels);
    } catch (e: any) {
      setError(e?.message || "The labels could not be sorted.");
    } finally {
      busyRef.current = false;
      setProgress(null);
    }
  };

  const plan = result?.plan;
  const last = plan?.groups.filter((g) => g.type === "last").reduce((sum, g) => sum + g.labels, 0) ?? 0;

  return (
    <>
      <PageHeader title="Label Sorter" description="Puts the labels in a PDF into packing order and saves each one with its order, for every business" />
      <PageContainer className="max-w-[1200px]">
        <ContentSection title="Sort a label PDF" description="Each label is also saved with its order, in the account it belongs to. The account is read from the label." bodyClassName="space-y-4 p-4 sm:p-5">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf"
            aria-label="Label PDF files"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = ""; // so the same file can be chosen again
              start(files);
            }}
          />
          <button
            type="button"
            disabled={!!progress || busySaving}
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
              "focus-ring motion-ui flex w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-6 text-center transition-colors disabled:cursor-wait",
              result ? "py-5" : "py-10",
              dragging ? "border-accent bg-accent-soft" : "border-line-strong bg-subtle hover:border-ink-3"
            )}
          >
            <UploadCloud className="mb-1 h-6 w-6 text-ink-2" strokeWidth={1.5} aria-hidden />
            <span className="text-sm font-medium">{result ? "Sort another PDF" : "Drag and drop the label PDF, or click to browse"}</span>
            <span className="text-xs text-ink-2">Several PDFs chosen together become one sorted PDF</span>
          </button>

          {progress && (
            <div role="status" className="space-y-2 rounded-lg border border-line p-4">
              <p className="flex items-center justify-between text-sm font-medium">
                Reading and sorting labels...
                {progress.total > 0 && <span className="num text-ink-2">{progress.done} of {progress.total} pages</span>}
              </p>
              <div className="h-1.5 overflow-hidden rounded-full bg-canvas">
                <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${progress.total ? Math.max(3, (progress.done / progress.total) * 100) : 3}%` }} />
              </div>
            </div>
          )}
          {error && <Alert tone="negative" title="Not sorted">{error}</Alert>}

          {result && plan && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-positive-line bg-positive-soft px-4 py-3">
                <div className="min-w-0 text-sm">
                  <p className="font-semibold">{formatNumber(plan.labels)} labels sorted</p>
                  <p className="truncate text-ink-2" title={result.fileName}>{result.fileName}, {formatNumber(result.pages)} pages</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {result.roll && result.rollUrl && (
                    <a
                      href={result.rollUrl}
                      download={result.roll.fileName}
                      className="focus-ring inline-flex h-9 items-center gap-2 rounded-md bg-accent px-4 text-sm font-medium text-surface hover:bg-accent-strong"
                    >
                      <Download className="h-4 w-4" aria-hidden />
                      Download for 3 x 5 roll
                    </a>
                  )}
                  <a
                    href={result.url}
                    download={result.fileName}
                    className={cn(
                      "focus-ring inline-flex h-9 items-center gap-2 rounded-md px-4 text-sm font-medium",
                      result.roll ? "border border-line-strong bg-surface hover:bg-subtle" : "bg-accent text-surface hover:bg-accent-strong"
                    )}
                  >
                    <Download className="h-4 w-4" aria-hidden />
                    {result.roll ? "Full label with invoice" : "Download sorted PDF"}
                  </a>
                </div>
              </div>
              {result.roll ? (
                <p className="text-sm text-ink-2">
                  For the 3 x 5 roll, each label is cut before its tax invoice and turned sideways to fill the page. Print it on 75 x 125 mm paper.
                  {result.roll.unchanged.length > 0 && ` ${result.roll.unchanged.length === 1 ? "Page" : "Pages"} ${result.roll.unchanged.slice(0, 15).join(", ")}${result.roll.unchanged.length > 15 ? " and more" : ""} could not be cut, so the whole page is there.`}
                </p>
              ) : (
                <Alert tone="warning" title="The 3 x 5 roll PDF could not be made">Print the sorted PDF as before. Nothing else is affected.</Alert>
              )}
              {plan.attention.length > 0 && (
                <Alert tone="warning" title={`Check ${plan.attention.length} ${plan.attention.length === 1 ? "label" : "labels"} by hand`}>
                  <ul className="list-disc pl-4">
                    {plan.attention.slice(0, 20).map((a) => <li key={a.page}>Page {a.page} of the sorted PDF (page {a.originalPage} before): {a.reason}</li>)}
                  </ul>
                  {plan.attention.length > 20 && `And ${plan.attention.length - 20} more.`}
                </Alert>
              )}
              {plan.repeated.length > 0 && (
                <Alert tone="warning" title="The same order appears more than once">
                  All copies are in the PDF. Do not pack them twice: {plan.repeated.slice(0, 10).join(", ")}{plan.repeated.length > 10 && ` and ${plan.repeated.length - 10} more`}
                </Alert>
              )}
              <MetricGroup columns="4c">
                <MetricCard compact label="Labels" value={formatNumber(plan.labels)} />
                <MetricCard compact label="Pack Separately" value={formatNumber(plan.labels - last)} />
                <MetricCard compact label="Baby Diaper L, 75 Pcs" value={formatNumber(last)} />
                <MetricCard compact label="To Check" tone={plan.attention.length ? "warning" : "default"} value={formatNumber(plan.attention.length)} />
              </MetricGroup>
              {saving && <SavedLabels saving={saving} labels={result.labels} onRetry={() => save(result.labels)} />}
              <OrdersSummary groups={plan.groups} />
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {courierBoxes(plan.groups).map((box) => <CourierBox key={box.name} {...box} />)}
              </div>
            </>
          )}
        </ContentSection>

        <ContentSection title="Packing order" bodyClassName="space-y-3 p-4 text-sm sm:p-5">
          <ol className="list-decimal space-y-2 pl-5">
            {COURIERS.map((courier) => (
              <li key={courier}>
                <span className="font-medium">{courier}</span>
              </li>
            ))}
          </ol>
          <div>
            <p className="font-medium">Products inside each courier</p>
            <ol className="mt-1 list-decimal space-y-1 pl-5 text-ink-2">{PRODUCTS.map((product) => <li key={product}>{product}</li>)}</ol>
          </div>
        </ContentSection>
      </PageContainer>
    </>
  );
}
