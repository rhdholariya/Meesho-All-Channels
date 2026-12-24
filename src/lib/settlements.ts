/** One payment row for a sub order, as a Meesho report lists it. */
export interface SettlementRow {
  subOrderNo: string;
  /** NEFT ID for a payment that was made. "DUE" for money Meesho still owes. */
  payKey: string;
  /** Tells apart several rows of one sub order inside the same payment. */
  part: number;
  paymentDate: string | null;
  neftId: string | null;
  paid: boolean;
  amount: number;
  orderStatus: string;
  saleAmount: number;
  saleReturnAmount: number;
  shippingCharge: number;
  returnShippingCharge: number;
  tax: number;
  claims: number;
  /** The day the report describes. Decides which report is newer. */
  reportDate: string;
}

export type StoredSettlement = Pick<SettlementRow, "subOrderNo" | "payKey" | "part" | "paymentDate" | "paid" | "reportDate">;

export const DUE = "DUE";

/** YYYY-MM-DD, or null for "unscheduled" and anything else that is not a date. */
export function settlementDate(value: unknown): string | null {
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  const text = String(value ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null;
}

/** The last date in a Meesho file name, which is the day the report was made. */
export function reportDateOf(fileName: string, today: string) {
  return fileName.match(/\d{4}-\d{2}-\d{2}/g)?.pop() ?? today;
}

/** Rows of an Outstanding report are never paid yet, even when they repeat the NEFT ID of an earlier payment. */
export function paymentOf(transactionId: string | null, paymentDate: string | null, fileName: string) {
  const id = transactionId?.trim() || null;
  const paid = !!id && !!paymentDate && !/outstanding/i.test(fileName);
  const neftId = paid && id!.toUpperCase() !== "NA" ? id : null; // "NA" is a payout of zero
  return { paid, neftId, payKey: paid ? neftId ?? `NA ${paymentDate}` : DUE };
}

/** Numbers repeated rows of one payment, in file order. */
export function numberParts<T extends { subOrderNo: string; payKey: string }>(rows: T[]): (T & { part: number })[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const key = `${row.subOrderNo}|${row.payKey}`;
    const part = seen.get(key) ?? 0;
    seen.set(key, part + 1);
    return { ...row, part };
  });
}

/**
 * Decides what a report changes for one sub order. Payments that were made are kept for ever.
 * Money still due is replaced by a newer report, and cleared by a payment made since it was reported.
 */
export function mergeSettlements(stored: StoredSettlement[], incoming: SettlementRow[]) {
  const incomingPaid = incoming.filter((r) => r.paid);
  let due = incoming.filter((r) => !r.paid);
  const storedDue = stored.filter((r) => !r.paid);
  const storedDueDate = storedDue.map((r) => r.reportDate).sort().pop();
  const lastPaid = [...stored.filter((r) => r.paid), ...incomingPaid].map((r) => r.paymentDate ?? "").sort().pop() ?? "";

  if (due.length && ((storedDueDate && storedDueDate > due[0].reportDate) || lastPaid >= due[0].reportDate)) due = [];
  const clearDue = due.length > 0 || (!!storedDueDate && lastPaid >= storedDueDate);
  return { save: [...incomingPaid, ...due], clearDue };
}

/** True when a report row is an earlier payment of an order that already has a later one. */
export function isEarlierPayment(
  order: { transactionId: string | null; paymentDate: string | null },
  row: { transactionId: string | null; paymentDate: string | null }
) {
  if (!row.transactionId || !order.transactionId) return false;
  const rowDate = settlementDate(row.paymentDate);
  const orderDate = settlementDate(order.paymentDate);
  if (!rowDate) return false;
  if (!orderDate) return row.transactionId === order.transactionId;
  return rowDate < orderDate;
}

/** Sub orders that were paid and have nothing left to pay. */
export function fullyPaid(rows: { subOrderNo: string; paid: boolean }[]) {
  const due = new Set(rows.filter((r) => !r.paid).map((r) => r.subOrderNo));
  return [...new Set(rows.filter((r) => r.paid).map((r) => r.subOrderNo))].filter((id) => !due.has(id));
}
