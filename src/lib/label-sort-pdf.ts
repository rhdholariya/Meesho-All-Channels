import type { Business } from "@/lib/business";
import type { CutAt } from "@/lib/label-fit";
import { labelOwner } from "@/lib/label-owner";
import { readLabelPage } from "@/lib/label-parser";
import type { LabelToSave } from "@/lib/label-save";
import { planSort, readSortPage, type ReadPage, type SortPlan } from "@/lib/label-sort";

// Browser only. The PDF is read and reordered on this computer.

/** A mistake in the chosen files. Its message is shown to the person. */
export class SortError extends Error {}

export interface SortedLabels {
  /** The sorted pages exactly as Meesho made them. */
  pdf: Blob;
  fileName: string;
  /** The same order on 75 x 125 mm pages, with each label cut before its invoice and enlarged. Null when it could not be made. */
  roll: { pdf: Blob; fileName: string; /** Pages in it that were not cut, from 1. */ unchanged: number[] } | null;
  pages: number;
  plan: SortPlan;
  /** Every readable label with the business it belongs to, ready to be saved with its order. */
  labels: LabelToSave[];
}

interface Source {
  bytes: Uint8Array;
  start: number;
  count: number;
}

/** Everything from "TAX INVOICE" down is left out, which lets the label fill the roll. */
const ROLL_CUT: CutAt = "invoice";

/** The sorted labels for a 3 x 5 inch roll. Any page that is not one of Meesho's usual labels is kept whole. */
async function rollPdf(sources: Source[], read: ReadPage[], plan: SortPlan, onProgress: (done: number, total: number) => void) {
  const [{ PDFDocument }, { addFittedLabel, addWholePage, ROLL_SUBJECT }] = await Promise.all([import("pdf-lib"), import("@/lib/label-fit")]);
  const target = await PDFDocument.create();
  target.setSubject(ROLL_SUBJECT);
  const opened = await Promise.all(
    sources.map(async (source) => ({ ...source, pages: (await PDFDocument.load(source.bytes)).getPages() }))
  );
  const unchanged: number[] = [];
  for (const [done, index] of plan.order.entries()) {
    const source = opened.find((s) => index >= s.start && index < s.start + s.count)!;
    const page = source.pages[index - source.start];
    if (read[index].kind !== "label" || !(await addFittedLabel(page, target, ROLL_CUT))) {
      await addWholePage(page, target);
      unchanged.push(done + 1);
    }
    if (done % 5 === 4) {
      onProgress(done + 1, plan.order.length);
      await new Promise((resolve) => setTimeout(resolve, 0)); // lets the page repaint
    }
  }
  if (target.getPageCount() !== plan.order.length) throw new Error("The number of pages changed");
  return { pdf: new Blob([new Uint8Array(await target.save())], { type: "application/pdf" }), unchanged };
}

export async function sortLabels(files: File[], businesses: Business[], onProgress: (done: number, total: number) => void): Promise<SortedLabels> {
  const [pdfjs, { PDFDocument }, { ROLL_SUBJECT }] = await Promise.all([import("pdfjs-dist"), import("pdf-lib"), import("@/lib/label-fit")]);
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const sources: Source[] = [];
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
    const { info } = await reader.getMetadata().catch(() => ({ info: null }));
    if ((info as { Subject?: string } | null)?.Subject === ROLL_SUBJECT) {
      throw new SortError(`${file.name} is already sorted for the 3 x 5 roll. Choose the label PDF from Meesho`);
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

  let roll: SortedLabels["roll"] = null;
  try {
    roll = { ...(await rollPdf(sources, read, plan, onProgress)), fileName: "" };
  } catch (error) {
    // The sorted PDF is ready either way
    console.error("Roll PDF failed:", error);
  }

  const name = files.length === 1 ? files[0].name.replace(/\.pdf$/i, "") : `${files.length}_files`;
  if (roll) roll.fileName = `Sorted_3x5_${name}.pdf`;
  return { pdf: new Blob([new Uint8Array(saved)], { type: "application/pdf" }), fileName: `Sorted_${name}.pdf`, roll, pages: read.length, plan, labels };
}
