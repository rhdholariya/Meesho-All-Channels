import type { Business } from "@/lib/business";
import { labelKey, type LabelType } from "@/lib/label-parser";
import { labelRequest, toBase64 } from "@/lib/label-upload";
import type { LabelOwner } from "@/lib/label-owner";

// Browser only. Saves the labels of a sorted PDF with the orders they belong to.

export interface LabelToSave {
  subOrderNos: string[];
  awb: string;
  labelType: LabelType;
  fileName: string;
  /** Page in the original file, from 1. */
  pageNumber: number;
  owner: LabelOwner;
  /** The label's own one-page PDF. */
  pdf: () => Promise<Uint8Array>;
}

export interface SavedForBusiness {
  business: Business;
  labels: number;
  /** Saved now, and the order is already in the app. */
  attached: number;
  /** Saved now. They show on the order as soon as its report is uploaded. */
  waiting: number;
  alreadySaved: number;
  /** Why some were not saved. Doing it again is safe. */
  error: string | null;
}

const BATCH_COUNT = 50;
const BATCH_BYTES = 2_500_000;

/** One stored copy per label: a label that is already saved is left alone. */
export async function saveLabels(labels: LabelToSave[], onProgress: (done: number, total: number) => void): Promise<SavedForBusiness[]> {
  const byBusiness = new Map<string, { business: Business; labels: LabelToSave[] }>();
  for (const label of labels) {
    const { business } = label.owner;
    if (!business) continue;
    const group = byBusiness.get(business.id) ?? { business, labels: [] };
    group.labels.push(label);
    byBusiness.set(business.id, group);
  }

  const total = [...byBusiness.values()].reduce((sum, g) => sum + g.labels.length, 0);
  let done = 0;
  const results: SavedForBusiness[] = [];
  for (const { business, labels: own } of byBusiness.values()) {
    const result: SavedForBusiness = { business, labels: own.length, attached: 0, waiting: 0, alreadySaved: 0, error: null };
    results.push(result);
    try {
      const stored = await labelRequest(business.id, "/api/labels", { cache: "no-store" });
      const seen = new Set<string>(stored.labels.map(([id, awb]: [string, string]) => labelKey(id, awb)));

      let batch: { subOrderNo: string; awb: string; labelType: LabelType; fileName: string; pageNumber: number; pdf: string }[] = [];
      let bytes = 0;
      const flush = async () => {
        if (!batch.length) return;
        const sent = batch;
        batch = [];
        bytes = 0;
        const { ordersFound } = await labelRequest(business.id, "/api/labels", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ labels: sent }),
        });
        const known = new Set<string>(ordersFound);
        for (const label of sent) result[known.has(label.subOrderNo) ? "attached" : "waiting"]++;
      };

      for (const label of own) {
        const fresh = label.subOrderNos.filter((id) => !seen.has(labelKey(id, label.awb)));
        if (!fresh.length) result.alreadySaved++;
        else {
          const pdf = toBase64(await label.pdf());
          for (const subOrderNo of fresh) {
            if (batch.length >= BATCH_COUNT || (batch.length && bytes + pdf.length > BATCH_BYTES)) await flush();
            seen.add(labelKey(subOrderNo, label.awb));
            batch.push({ subOrderNo, awb: label.awb, labelType: label.labelType, fileName: label.fileName.slice(-450), pageNumber: label.pageNumber, pdf });
            bytes += pdf.length;
          }
        }
        onProgress(++done, total);
      }
      await flush();
    } catch (error: any) {
      result.error = error?.message || "The labels could not be saved";
    }
  }
  return results;
}
