import { apiFetch } from "@/lib/api-client";
import type { Business } from "@/lib/business";
import { labelOwner, wrongLabelOwner } from "@/lib/label-owner";
import { labelKey, readLabelPage, type LabelType } from "@/lib/label-parser";

// Browser only. PDFs are read and split here, then saved in small requests,
// because hosting limits a single request to 4.5 MB.

export interface UploadProgress {
  stage: "reading" | "saving";
  done: number;
  total: number;
  detail: string;
}

export interface FileSummary {
  name: string;
  pages: number;
  labels: number;
  saved: number;
  duplicates: number;
  otherPages: number;
  problems: number;
}

export interface LabelProblem {
  file: string;
  page?: number;
  reason: string;
}

export interface UploadSummary {
  files: FileSummary[];
  pages: number;
  labels: number;
  /** New labels saved, and the orders they were assigned to. */
  saved: number;
  assignedOrders: number;
  waitingForOrder: string[];
  duplicates: number;
  otherPages: number;
  exchanges: number;
  failed: number;
  problems: LabelProblem[];
}

interface PendingLabel {
  subOrderNo: string;
  awb: string;
  labelType: LabelType;
  fileName: string;
  pageNumber: number;
  pdf: string;
}

interface SourceFile {
  name: string;
  read: () => Promise<Uint8Array>;
}

const BATCH_COUNT = 50;
const BATCH_BYTES = 2_500_000;
const SINGLE_LABEL_BYTES = 2_000_000;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

async function collectPdfs(files: { name: string; data: Uint8Array | File }[], problems: LabelProblem[], prefix = "", depth = 0): Promise<SourceFile[]> {
  const { default: JSZip } = await import("jszip");
  const found: SourceFile[] = [];
  for (const file of files) {
    const name = prefix + file.name;
    if (/\.pdf$/i.test(file.name)) {
      const data = file.data;
      found.push({ name, read: async () => (data instanceof Uint8Array ? data : new Uint8Array(await data.arrayBuffer())) });
    } else if (/\.zip$/i.test(file.name) && depth < 3) {
      try {
        const zip = await JSZip.loadAsync(file.data);
        const entries = Object.values(zip.files)
          .filter((e) => !e.dir && !/(^|\/)(__MACOSX\/|\._)/.test(e.name))
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        for (const entry of entries) {
          if (/\.pdf$/i.test(entry.name)) {
            found.push({ name: prefix + entry.name, read: () => entry.async("uint8array") });
          } else if (/\.zip$/i.test(entry.name)) {
            const data = await entry.async("uint8array");
            found.push(...(await collectPdfs([{ name: entry.name, data }], problems, prefix, depth + 1)));
          }
        }
      } catch {
        problems.push({ file: name, reason: "The ZIP file could not be opened" });
      }
    } else {
      problems.push({ file: name, reason: "Only PDF and ZIP files are supported" });
    }
  }
  return found;
}

export async function labelRequest(businessId: string, url: string, init?: RequestInit) {
  let message = "";
  // The database can take a few seconds to wake up.
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await pause(1500 * attempt);
    try {
      const res = await apiFetch(url, init, businessId);
      const body = await res.json().catch(() => null);
      if (res.ok && body?.success) return body;
      message = body?.error || `Request failed (${res.status})`;
      if (res.status < 500) break;
    } catch {
      message = "Could not reach the server";
    }
  }
  throw new Error(message);
}

export async function uploadLabels(files: File[], businessId: string, businesses: Business[], onProgress: (p: UploadProgress) => void): Promise<UploadSummary> {
  const summary: UploadSummary = {
    files: [],
    pages: 0,
    labels: 0,
    saved: 0,
    assignedOrders: 0,
    waitingForOrder: [],
    duplicates: 0,
    otherPages: 0,
    exchanges: 0,
    failed: 0,
    problems: [],
  };

  onProgress({ stage: "reading", done: 0, total: 0, detail: "Opening files" });
  const stored = await labelRequest(businessId, "/api/labels", { cache: "no-store" });
  const seen = new Set<string>(stored.labels.map(([id, awb]: [string, string]) => labelKey(id, awb)));

  const [pdfjs, { PDFDocument }] = await Promise.all([import("pdfjs-dist"), import("pdf-lib")]);
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const sources = await collectPdfs(files.map((f) => ({ name: f.name, data: f })), summary.problems);
  const assigned = new Set<string>();
  let queue: PendingLabel[] = [];
  let queueBytes = 0;
  const byName = new Map<string, FileSummary>();

  const flush = async () => {
    if (!queue.length) return;
    const batch = queue;
    queue = [];
    queueBytes = 0;
    try {
      const result = await labelRequest(businessId, "/api/labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ labels: batch }),
      });
      const known = new Set<string>(result.ordersFound);
      for (const label of batch) {
        if (known.has(label.subOrderNo)) assigned.add(label.subOrderNo);
        else summary.waitingForOrder.push(label.subOrderNo);
        if (label.labelType === "Exchange") summary.exchanges++;
        byName.get(label.fileName)!.saved++;
      }
      summary.saved += batch.length;
    } catch (error: any) {
      summary.failed += batch.length;
      for (const label of batch) {
        // Let a later copy of the same label in this upload try again.
        seen.delete(labelKey(label.subOrderNo, label.awb));
        summary.problems.push({ file: label.fileName, page: label.pageNumber, reason: `${label.subOrderNo} was not saved: ${error.message}` });
        byName.get(label.fileName)!.problems++;
      }
    }
  };

  for (let i = 0; i < sources.length; i++) {
    const source = sources[i];
    onProgress({ stage: "reading", done: i, total: sources.length, detail: source.name });
    // Two selected files can share a name, so keep their counts apart.
    let name = source.name.slice(-450);
    for (let n = 2; byName.has(name); n++) name = `${source.name.slice(-450)} (${n})`;
    const file: FileSummary = { name, pages: 0, labels: 0, saved: 0, duplicates: 0, otherPages: 0, problems: 0 };
    byName.set(name, file);
    summary.files.push(file);
    const problem = (reason: string, page?: number) => {
      file.problems++;
      summary.problems.push({ file: name, page, reason });
    };

    let reader: Awaited<ReturnType<typeof pdfjs.getDocument>["promise"]> | undefined;
    try {
      const bytes = await source.read();
      // pdf.js takes ownership of the buffer it receives.
      reader = await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0, isEvalSupported: false }).promise;
      let splitter: Awaited<ReturnType<typeof PDFDocument.load>> | undefined;
      file.pages = reader.numPages;

      for (let pageNumber = 1; pageNumber <= reader.numPages; pageNumber++) {
        if (pageNumber % 25 === 0) {
          onProgress({ stage: "reading", done: i, total: sources.length, detail: `${source.name}, page ${pageNumber} of ${reader.numPages}` });
        }
        try {
          const page = await reader.getPage(pageNumber);
          const content = await page.getTextContent();
          page.cleanup();
          const texts = content.items.map((item) => ("str" in item ? item.str : ""));
          const result = readLabelPage(texts);
          if (result.kind === "other") {
            file.otherPages++;
            continue;
          }
          if (result.kind === "problem") {
            problem(result.reason, pageNumber);
            continue;
          }

          const wrong = wrongLabelOwner(labelOwner(texts, businesses), businessId);
          if (wrong) {
            problem(wrong, pageNumber);
            continue;
          }

          file.labels++;
          const fresh = result.subOrderNos.filter((id) => !seen.has(labelKey(id, result.awb)));
          if (!fresh.length) {
            file.duplicates++;
            continue;
          }

          splitter ??= await PDFDocument.load(bytes);
          const single = await PDFDocument.create();
          const [copied] = await single.copyPages(splitter, [pageNumber - 1]);
          single.addPage(copied);
          const output = await single.save();
          if (output.length > SINGLE_LABEL_BYTES) {
            problem("The label is larger than 2 MB", pageNumber);
            continue;
          }
          const pdf = toBase64(output);
          for (const subOrderNo of fresh) {
            if (queue.length >= BATCH_COUNT || (queue.length && queueBytes + pdf.length > BATCH_BYTES)) await flush();
            seen.add(labelKey(subOrderNo, result.awb));
            queue.push({ subOrderNo, awb: result.awb, labelType: result.labelType, fileName: name, pageNumber, pdf });
            queueBytes += pdf.length;
          }
        } catch {
          problem("The page could not be read", pageNumber);
        }
      }
    } catch (error: any) {
      problem(error?.name === "PasswordException" ? "The PDF is password protected" : "The PDF could not be read");
    } finally {
      await reader?.destroy().catch(() => {});
    }
  }

  onProgress({ stage: "saving", done: sources.length, total: sources.length, detail: "Saving the last labels" });
  await flush();

  for (const file of summary.files) {
    summary.pages += file.pages;
    summary.labels += file.labels;
    summary.duplicates += file.duplicates;
    summary.otherPages += file.otherPages;
  }
  summary.assignedOrders = assigned.size;
  summary.waitingForOrder = [...new Set(summary.waitingForOrder)];
  if (!sources.length && !summary.problems.length) {
    summary.problems.push({ file: files.map((f) => f.name).join(", "), reason: "No PDF files found inside" });
  }
  return summary;
}
