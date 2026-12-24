export type LabelType = "Original" | "Exchange";

export type PageResult =
  | { kind: "label"; subOrderNos: string[]; awb: string; labelType: LabelType }
  /** Manifests, picklists and other pages that are not shipping labels. */
  | { kind: "other" }
  | { kind: "problem"; reason: string };

/**
 * Reads one PDF page's text. A label is only accepted when its sub order number is certain:
 * when the page has a tax invoice, its purchase order number must agree.
 */
export function readLabelPage(texts: string[]): PageResult {
  const tokens = texts.map((t) => t.trim()).filter(Boolean);
  const addresses = tokens.filter((t) => /^Customer Address/i.test(t)).length;
  if (addresses === 0) {
    // A label whose heading could not be read must not vanish silently.
    const manifest = tokens.some((t) => /^(Picklist|Sub Order No\.?)$/i.test(t));
    return !manifest && tokens.some((t) => /^(TAX INVOICE|Order No\.?)$/i.test(t))
      ? { kind: "problem", reason: "Looks like part of a label, but has no customer address" }
      : { kind: "other" };
  }
  if (addresses > 1) return { kind: "problem", reason: "Several labels on one page" };

  const subOrderNos = [...new Set(tokens.join("\n").match(/\b\d{15,20}_\d{1,3}\b/g) ?? [])];
  if (subOrderNos.length === 0) return { kind: "problem", reason: "No sub order number found" };

  const invoiceAt = tokens.findIndex((t) => /^TAX INVOICE/i.test(t));
  if (invoiceAt >= 0) {
    const purchaseOrders = tokens.slice(invoiceAt).filter((t) => /^\d{15,20}$/.test(t));
    if (purchaseOrders.length && !subOrderNos.every((id) => purchaseOrders.includes(id.split("_")[0]))) {
      return { kind: "problem", reason: "Sub order number does not match the invoice" };
    }
  }

  const productAt = tokens.findIndex((t) => /^Product Details/i.test(t));
  const top = productAt >= 0 ? tokens.slice(0, productAt) : tokens;
  // The AWB is printed last before the product table. Earlier matches can be phone numbers in the address.
  const awb = top.filter((t) => /^(?=(?:\D*\d){9})[A-Z0-9]{10,24}$/.test(t)).pop() ?? "";
  return { kind: "label", subOrderNos, awb, labelType: top.includes("Exchange") ? "Exchange" : "Original" };
}

export const labelKey = (subOrderNo: string, awb: string) => `${subOrderNo}|${awb}`;
