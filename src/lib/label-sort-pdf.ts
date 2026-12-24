import { planSort, readSortPage, type ReadPage, type SortPlan } from "@/lib/label-sort";

// Browser only. The PDF stays on this computer: it is read, reordered and saved here.

/** A mistake in the chosen files. Its message is shown to the person. */
export class SortError extends Error {}

export interface SortedLabels {
  pdf: Blob;
  fileName: string;
  pages: number;
  plan: SortPlan;
}

export async function sortLabels(files: File[], onProgress: (done: number, total: number) => void): Promise<SortedLabels> {
  const [pdfjs, { PDFDocument }] = await Promise.all([import("pdfjs-dist"), import("pdf-lib")]);
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const sources: { bytes: Uint8Array; start: number; count: number }[] = [];
  const read: ReadPage[] = [];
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
    for (let number = 1; number <= reader.numPages; number++) {
      const page = await reader.getPage(number);
      const content = await page.getTextContent();
      page.cleanup();
      read.push(readSortPage(content.items.map((item) => ("str" in item ? item.str : "")), read.length));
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
  return { pdf: new Blob([new Uint8Array(saved)], { type: "application/pdf" }), fileName: `Sorted_${name}.pdf`, pages: read.length, plan };
}
