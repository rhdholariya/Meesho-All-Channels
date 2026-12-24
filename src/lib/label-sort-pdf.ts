import type { Business } from "@/lib/business";
import { labelOwner } from "@/lib/label-owner";
import { readLabelPage } from "@/lib/label-parser";
import type { LabelToSave } from "@/lib/label-save";
import { planSort, readSortPage, type ReadPage, type SortPlan } from "@/lib/label-sort";

// Browser only. The PDF is read and reordered on this computer.

/** A mistake in the chosen files. Its message is shown to the person. */
export class SortError extends Error {}

export interface SortedLabels {
  pdf: Blob;
  fileName: string;
  pages: number;
  plan: SortPlan;
  /** Every readable label with the business it belongs to, ready to be saved with its order. */
  labels: LabelToSave[];
}

export async function sortLabels(files: File[], businesses: Business[], onProgress: (done: number, total: number) => void): Promise<SortedLabels> {
  const [pdfjs, { PDFDocument }] = await Promise.all([import("pdfjs-dist"), import("pdf-lib")]);
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const sources: { bytes: Uint8Array; start: number; count: number }[] = [];
  const read: ReadPage[] = [];
  const labels: LabelToSave[] = [];
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let reader;
    try {
      // pdf.js takes ownership of the buffer it receives.
      reader = await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0, isEvalSupported: false }).promise;
    } catch (error: any) {
      throw new SortError(error?.name === "PasswordException" ? `${file.name} is password protected` : `${file.name} could not be opened as a PDF`);
    }
    const start = read.length;
    // Opened once, and only when a label of this file has to be saved
    let opened: ReturnType<typeof PDFDocument.load> | undefined;
    const singlePage = async (index: number) => {
      const single = await PDFDocument.create();
      const [page] = await single.copyPages(await (opened ??= PDFDocument.load(bytes)), [index]);
      single.addPage(page);
      return single.save();
    };
    for (let number = 1; number <= reader.numPages; number++) {
      const page = await reader.getPage(number);
      const content = await page.getTextContent();
      page.cleanup();
      const texts = content.items.map((item) => ("str" in item ? item.str : ""));
      read.push(readSortPage(texts, read.length));
      const label = readLabelPage(texts);
      if (label.kind === "label") {
        labels.push({ ...label, fileName: file.name, pageNumber: number, owner: labelOwner(texts, businesses), pdf: () => singlePage(number - 1) });
      }
      if (number % 5 === 0 || number === reader.numPages) onProgress(read.length, start + reader.numPages);
    }
    sources.push({ bytes, start, count: reader.numPages });
    await reader.destroy();
  }
  if (!read.some((page) => page.kind === "label")) throw new SortError("No Meesho shipping labels were found, so there is nothing to sort.");

  const plan = planSort(read);

  // Whole pages are copied, so nothing on a label changes.
  const output = await PDFDocument.create();
  const copies = new Map<number, Awaited<ReturnType<typeof output.copyPages>>[number]>();
  for (const { bytes, start, count } of sources) {
    const source = await PDFDocument.load(bytes);
    const pages = await output.copyPages(source, Array.from({ length: count }, (_, i) => i));
    pages.forEach((page, i) => copies.set(start + i, page));
  }
  for (const index of plan.order) output.addPage(copies.get(index)!);
  const saved = await output.save();

  const name = files.length === 1 ? files[0].name.replace(/\.pdf$/i, "") : `${files.length}_files`;
  return { pdf: new Blob([new Uint8Array(saved)], { type: "application/pdf" }), fileName: `Sorted_${name}.pdf`, pages: read.length, plan, labels };
}
