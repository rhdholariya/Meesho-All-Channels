export const CATEGORIES = ["Diapers", "Packing Bags", "Label Rolls", "Tape", "Printing", "Printer & Equipment", "Transport", "Rent", "Other"] as const;
export const UNITS = ["Pcs", "Packet", "Bora", "Roll", "Box", "Kg", "Bundle", "Trip", "Month"] as const;
export const PAYMENT_MODES = ["UPI", "Cash", "Bank Transfer", "Card", "Cheque"] as const;

export type ExpenseStatus = "Paid" | "Partially Paid" | "Unpaid";

export interface ItemInput {
  quantity: number;
  rate: number;
  gstPercent: number;
}

const toPaise = (rupees: number) => Math.round((rupees + Number.EPSILON) * 100);
const toRupees = (paise: number) => paise / 100;

/** Works in paise, so totals never drift. `amount` is what the item costs with GST. */
export function calculateBill(items: ItemInput[], ratesIncludeGst: boolean, otherCharges: number) {
  let subtotal = 0;
  let gst = 0;
  const lines = items.map((item) => {
    const entered = toPaise(item.quantity * item.rate);
    const tax = ratesIncludeGst
      ? entered - Math.round((entered * 100) / (100 + item.gstPercent))
      : Math.round((entered * item.gstPercent) / 100);
    const base = ratesIncludeGst ? entered - tax : entered;
    subtotal += base;
    gst += tax;
    return { base: toRupees(base), gst: toRupees(tax), amount: toRupees(base + tax) };
  });
  const other = toPaise(otherCharges);
  return { lines, subtotal: toRupees(subtotal), gst: toRupees(gst), other: toRupees(other), total: toRupees(subtotal + gst + other) };
}

export function paymentState(total: number, payments: { amount: number }[]) {
  const paid = payments.reduce((sum, p) => sum + toPaise(p.amount), 0);
  const balance = toPaise(total) - paid;
  const status: ExpenseStatus = balance <= 0 ? "Paid" : paid > 0 ? "Partially Paid" : "Unpaid";
  return { paid: toRupees(paid), balance: toRupees(balance), status };
}

export const sumRupees = (values: number[]) => toRupees(values.reduce((sum, v) => sum + toPaise(v), 0));

/** Best guess of a category from a short note such as "lahori 12 bora" or "rapido tempo". */
export function guessCategory(details: string): string {
  const text = details.toLowerCase();
  if (/rapido|repido|tempo|transport|auto|porter|bhada|freight/.test(text)) return "Transport";
  if (/printer|machine|scanner/.test(text)) return "Printer & Equipment";
  if (/print|xerox/.test(text)) return "Printing";
  if (/label|\broll\b/.test(text) && !/bag/.test(text)) return "Label Rolls";
  if (/bag|polythene|cover/.test(text)) return "Packing Bags";
  if (/\btap(e)?\b/.test(text)) return "Tape";
  if (/rent/.test(text)) return "Rent";
  if (/diaper|diapar|lahori|bora|\bvr\b/.test(text)) return "Diapers";
  return "Other";
}

export interface SheetRow {
  line: number;
  amount: number;
  details: string;
  category: string;
}

/** Reads rows copied from a sheet: amount then details, as in the old expense sheet. */
export function parseSheet(text: string) {
  const rows: SheetRow[] = [];
  const skipped: { line: number; text: string }[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim()) return;
    const cells = raw.split("\t").length > 1 ? raw.split("\t") : raw.trim().match(/^([₹\d,.\s]*\d)\s+(.*)$/)?.slice(1) ?? [raw];
    const number = (cells[0] ?? "").replace(/[₹,\s]/g, "");
    const amount = /^\d+(\.\d{1,2})?$/.test(number) ? Number(number) : NaN;
    const details = (cells[1] ?? "").trim();
    if (!(amount > 0) || !details) {
      skipped.push({ line: i + 1, text: raw.trim() });
      return;
    }
    rows.push({ line: i + 1, amount, details, category: guessCategory(details) });
  });
  return { rows, skipped };
}

/** The real type of an uploaded file, read from its first bytes. Null when it is not allowed. */
export function fileType(bytes: Uint8Array): string | null {
  const starts = (...b: number[]) => b.every((v, i) => bytes[i] === v);
  if (starts(0x25, 0x50, 0x44, 0x46)) return "application/pdf";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "image/webp";
  return null;
}

/** Hosting limits one request to 4.5 MB. */
export const MAX_FILE_BYTES = 4_000_000;
