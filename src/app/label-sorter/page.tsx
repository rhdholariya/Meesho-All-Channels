"use client";

import { useEffect, useRef, useState } from "react";
import { Download, UploadCloud } from "lucide-react";
import { PageHeader } from "@/components/shell/Header";
import { Alert, ContentSection, MetricCard, MetricGroup, PageContainer } from "@/components/ui";
import { COURIERS, countProducts, type LabelProduct, type SortGroup } from "@/lib/label-sort";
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

export default function LabelSorterPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<(SortedLabels & { url: string }) | null>(null);
  const [error, setError] = useState("");

  // Frees the finished PDF when it is replaced or the page is left
  useEffect(() => () => void (result && URL.revokeObjectURL(result.url)), [result]);

  const start = async (files: File[]) => {
    if (!files.length || busyRef.current) return;
    setError("");
    setResult(null);
    const wrong = files.find((f) => !/\.pdf$/i.test(f.name));
    if (wrong) return setError(`${wrong.name} is not a PDF file.`);
    busyRef.current = true;
    setProgress({ done: 0, total: 0 });
    try {
      const { sortLabels } = await import("@/lib/label-sort-pdf");
      const sorted = await sortLabels(files, (done, total) => setProgress({ done, total }));
      setResult({ ...sorted, url: URL.createObjectURL(sorted.pdf) });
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
      <PageHeader title="Label Sorter" description="Puts the labels in a PDF into packing order. Works for every business, and nothing on the labels changes." />
      <PageContainer className="max-w-[1200px]">
        <ContentSection title="Sort a label PDF" description="The file is sorted on this computer. It is not uploaded or saved anywhere." bodyClassName="space-y-4 p-4 sm:p-5">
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
            disabled={!!progress}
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
                <a
                  href={result.url}
                  download={result.fileName}
                  className="focus-ring inline-flex h-9 items-center gap-2 rounded-md bg-accent px-4 text-sm font-medium text-surface hover:bg-accent-strong"
                >
                  <Download className="h-4 w-4" aria-hidden />
                  Download sorted PDF
                </a>
              </div>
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
