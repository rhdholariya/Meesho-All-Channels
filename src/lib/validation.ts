/** What counts as real data. Used by uploads and forms. The database repeats the basics in its own checks. */

/** Meesho writes "No data is available for these dates." in place of rows. */
export const isMessage = (value: unknown) => /no data (?:is )?(?:available|found)/i.test(String(value ?? ""));

/** Empty-cell markers and spreadsheet errors that must never be saved as a name or an ID. */
const isFiller = (text: string) => /^(?:null|undefined|nan|n\/?a|none|unknown|-+|#(?:n\/a|ref!|value!|name\?|div\/0!|null!|num!))$/i.test(text);

/** Text a person would recognise as a name, SKU or reason. */
export function isRealText(value: unknown, max = 500): value is string {
  const text = String(value ?? "").trim();
  return text.length > 0 && text.length <= max && !isMessage(text) && !isFiller(text);
}

/** Meesho sub order numbers look like 357397100892863040_1. */
export const isSubOrderNo = (value: unknown) => /^\d{15,20}_\d{1,3}$/.test(String(value ?? "").trim());

export const isTicketId = (value: unknown) => /^\d{6,20}$/.test(String(value ?? "").trim());

/** Quotes an unreadable value in an error, without letting a long one through. */
const quote = (value: unknown) => `"${String(value ?? "").trim().slice(0, 40)}"`;

/** Empty is allowed; text where a number belongs is not. */
function isNumberOrEmpty(value: unknown) {
  if (value === null || value === undefined) return true;
  const text = String(value).replace(/[₹,%\s]/g, "");
  return text === "" || isFiller(text) || Number.isFinite(Number(text));
}

export interface ReportRow {
  subOrderNo: string;
  orderDate: Date | null;
  productName: unknown;
  sku: unknown;
  status: unknown;
  quantity: unknown;
  listingPrice: unknown;
  settlement: unknown;
  paymentDate: unknown;
}

/** Why a report row cannot be saved, or null when it is fine. */
export function reportRowProblem(row: ReportRow): string | null {
  if (!isSubOrderNo(row.subOrderNo)) return `${quote(row.subOrderNo)} is not a Sub Order ID`;
  if (!row.orderDate || isNaN(row.orderDate.getTime()) || row.orderDate.getFullYear() < 2015 || row.orderDate.getFullYear() > 2100) return "The order date is missing or not a date";
  if (!isRealText(row.sku, 120)) return "The SKU is missing";
  if (!isRealText(row.productName, 1000)) return "The product name is missing";
  if (isMessage(row.status) || String(row.status ?? "").length > 60) return "The order status is not valid";
  if (!isNumberOrEmpty(row.quantity) || (row.quantity && !(Number(row.quantity) >= 1 && Number(row.quantity) <= 1000))) return "The quantity is not valid";
  if (!isNumberOrEmpty(row.listingPrice) || Number(row.listingPrice) < 0) return "The listing price is not valid";
  if (!isNumberOrEmpty(row.settlement)) return "The settlement amount is not a number";
  const payment = String(row.paymentDate instanceof Date ? row.paymentDate.toISOString() : row.paymentDate ?? "").trim();
  if (payment && !/^(?:unscheduled|\d{4}-\d{2}-\d{2}.*)$/i.test(payment) && !isFiller(payment)) return "The payment date is not valid";
  return null;
}

/** Dates as Indian bank statements write them: day first. Null when it is not a real date. */
export function parseStatementDate(value: unknown): Date | null {
  const text = String(value ?? "").trim();
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/);
  const local = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/);
  const named = text.match(/^(\d{1,2})[ -]([a-z]{3})[a-z]*[ -](\d{4}|\d{2})$/i);
  const month = named && ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(named[2].toLowerCase()) + 1;
  const parts = iso ? [iso[1], iso[2], iso[3]] : local ? [local[3], local[2], local[1]] : named && month ? [named[3], String(month), named[1]] : null;
  if (!parts) return null;
  const [y, m, d] = parts.map(Number);
  const year = y < 100 ? 2000 + y : y;
  const date = new Date(Date.UTC(year, m - 1, d));
  return year >= 2015 && year <= 2100 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date : null;
}
