/**
 * Reading Flipkart Seller Hub reports.
 *
 * Flipkart names its files with a UUID, so a report is recognised by its sheets and column
 * headings, never by its name. Four reports matter:
 *
 * | Report (Seller Hub)                              | Holds                                  |
 * |--------------------------------------------------|----------------------------------------|
 * | Fulfilment > Orders                               | Orders: dates, status, SKU, product    |
 * | Payment > Settled Transactions                    | Money paid, with its NEFT ID and date  |
 * | Payment > Total Outstanding Payment Transaction.. | Money still owed, with its due date    |
 * | Fulfilment > Returns                              | Returns and their reverse shipments    |
 *
 * The two payment reports share one layout. Their columns sit in different places
 * (Settled starts with the NEFT ID, Outstanding with the due date), so every column is
 * found by its heading.
 */

export type FlipkartReport = "ORDERS" | "SETTLED" | "OUTSTANDING" | "RETURNS" | "PANDL";

export const FLIPKART_REPORT_NAMES: Record<FlipkartReport, string> = {
  ORDERS: "Orders",
  SETTLED: "Settled Transactions",
  OUTSTANDING: "Total Outstanding Payment Transaction Details",
  RETURNS: "Returns",
  PANDL: "Profit and Loss Report",
};

/**
 * Headings as written in the file, with their quirks removed, so they can be looked up:
 * lower case, no "(Rs.)" or "(%)", no formula note after a line break, single spaces.
 *
 *   'Bank Settlement Value (Rs.) \n= SUM(J:R)' -> 'bank settlement value'
 *   'Uninstallation & Packaging Fee (Rs.)'    -> 'uninstallation & packaging fee'
 */
export function normalizeHeader(value: unknown): string {
  return String(value ?? "")
    .replace(/\s*\n[\s\S]*$/, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\((?:rs\.?|inr|₹|%|in\s+kgs)\)/gi, "")
    .replace(/[_\s]+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * A cell as Flipkart writes it. The orders report wraps text in repeated quotes and puts
 * "OI:" in front of an order item ID, while the payment reports write both plainly.
 */
export function cleanCell(value: unknown): string {
  const text = String(value ?? "").trim();
  const unquoted = text.replace(/^"+/, "").replace(/"+$/, "").trim();
  return unquoted === "NA" || unquoted === "null" ? "" : unquoted;
}

/** Flipkart order item IDs are 15 to 20 digits. "OI:" in front of one is a label, not part of it. */
export function orderItemId(value: unknown): string {
  return cleanCell(value).replace(/^OI:/i, "").trim();
}

export const isFlipkartOrderItemId = (value: unknown) => /^\d{15,20}$/.test(orderItemId(value));

/** "OD339332541883174100" is the whole order; its items are numbered separately. */
export const isFlipkartOrderId = (value: unknown) => /^OD\d{15,20}$/i.test(cleanCell(value));

/**
 * The orders report writes a seller SKU as "SKU:ROOC_1" in some exports and "ROOC_1" in
 * others, so both spellings are offered and the one that matches a product is used.
 */
export function skuCandidates(value: unknown): string[] {
  const sku = cleanCell(value);
  if (!sku) return [];
  const withoutPrefix = sku.replace(/^SKU:/i, "").trim();
  return withoutPrefix && withoutPrefix !== sku ? [sku, withoutPrefix] : [sku];
}

/** Flipkart's own wording for an order item, mapped to the statuses this app stores. */
export function orderStatusOf(value: unknown): string {
  const status = cleanCell(value).toLowerCase().replace(/[_-]+/g, " ");
  if (!status) return "Shipped";
  if (status.includes("cancel")) return "Cancelled";
  if (status.includes("return")) return status.includes("courier") || status.includes("logistic") ? "Courier RTO" : "Customer Return";
  if (status.includes("rto")) return "Courier RTO";
  if (status.includes("deliver")) return "Delivered";
  if (status.includes("complet")) return "Delivered";
  if (status.includes("ship") || status.includes("dispatch") || status.includes("transit")) return "Shipped";
  if (status.includes("approv") || status.includes("pack") || status.includes("pending") || status.includes("ready")) return "Shipped";
  return "Shipped";
}

/**
 * Why an order came back. Flipkart calls a courier return "Logistics Return" in its payment
 * reports and "courier_return" in its returns report; both are an RTO.
 */
export function returnTypeOf(...values: unknown[]): string {
  for (const value of values) {
    const text = cleanCell(value).toLowerCase().replace(/[_-]+/g, " ");
    if (!text) continue;
    if (text.includes("logistic") || text.includes("courier") || text.includes("rto")) return "Courier RTO";
    if (text.includes("customer") || text.includes("return")) return "Customer Return";
  }
  return "None";
}

/** How far a reverse shipment has got, in this app's wording. */
export function returnStageOf(status: unknown, completion: unknown): string {
  const text = cleanCell(status).toLowerCase().replace(/[_-]+/g, " ");
  const done = cleanCell(completion).toLowerCase();
  if (text.includes("deliver") && text.includes("out for")) return "Out for Delivery";
  if (text.includes("deliver") || done === "closed" || text.includes("complet")) return "Delivered";
  if (text.includes("lost")) return "Lost";
  if (text.includes("cancel")) return "Cancelled";
  if (text.includes("transit") || text.includes("picked")) return "In Transit";
  return "Return Initiated";
}

/**
 * Dates as the reports write them: "2026-12-05", "2026-11-14 13:06:43" and, in the returns
 * CSV, "14 December, 2026". Returns null for anything that is not a real date.
 */
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

export function flipkartDate(value: unknown): Date | null {
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  if (typeof value === "number" && value > 0) return new Date((value - 25569) * 86400 * 1000);
  const text = cleanCell(value);
  if (!text) return null;

  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (iso) return utc(+iso[1], +iso[2], +iso[3], +(iso[4] ?? 0), +(iso[5] ?? 0), +(iso[6] ?? 0));

  const named = text.match(/^(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})/);
  if (named) {
    const month = MONTHS.findIndex((m) => m.startsWith(named[2].toLowerCase().slice(0, 3)));
    if (month >= 0) return utc(+named[3], month + 1, +named[1]);
  }

  const slash = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (slash) return utc(+slash[3], +slash[2], +slash[1]);
  return null;
}

/** A date Flipkart gives in Indian time, kept as the instant it names. */
function utc(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): Date | null {
  if (year < 2015 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second) - 5.5 * 3600 * 1000);
  return isNaN(date.getTime()) ? null : date;
}

/** YYYY-MM-DD in Indian time, which is how settlements are keyed. */
export function flipkartDay(value: unknown): string | null {
  const date = flipkartDate(value);
  if (!date) return null;
  return new Date(date.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

/** Flipkart writes money owed back to it as a negative number, which this app stores as a cost. */
export function money(value: unknown): number {
  const text = String(value ?? "").replace(/[₹,\s"]/g, "");
  const n = Number(text);
  return Number.isFinite(n) ? n : 0;
}

/** The day a report was made, taken from the timestamp Flipkart puts in its file name. */
export function flipkartReportDate(fileName: string, today: string): string {
  const stamp = fileName.match(/_(\d{13})\./);
  if (stamp) {
    const date = new Date(+stamp[1] + 5.5 * 3600 * 1000);
    if (!isNaN(date.getTime())) return date.toISOString().slice(0, 10);
  }
  return fileName.match(/\d{4}-\d{2}-\d{2}/g)?.pop() ?? today;
}
