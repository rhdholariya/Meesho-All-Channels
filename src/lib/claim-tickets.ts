/** Reading Meesho's support ticket export ("Supplier-…_Status-all_….csv"). No database access here. */

import { isMessage, isRealText, isSubOrderNo, isTicketId } from "./validation.ts";

export interface TicketRow {
  rowNumber: number;
  ticketId: string;
  ticketStatus: string;
  subOrderNo: string;
  orderNumber: string | null;
  sku: string;
  productName: string | null;
  variation: string | null;
  quantity: number | null;
  meeshoProductId: string | null;
  createdDate: Date | null;
  issue: string;
  lastUpdate: string | null;
  reopenUntil: Date | null;
  cppFlag: string | null;
  /** From Meesho's own "Your claim of Rs. X … scheduled on D" message, when present. */
  approvedAmount: number | null;
  scheduledDate: Date | null;
}

/** CSV with quoted fields that may contain commas, quotes and line breaks. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

/** Meesho writes empty values as "" or "null". */
const clean = (value?: string): string | null => {
  const v = (value ?? "").trim();
  return v && v.toLowerCase() !== "null" ? v : null;
};

/** Meesho's times are Indian local time without a zone. */
function parseIst(value: string | null): Date | null {
  if (!value) return null;
  const m = value.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2})?))?/);
  if (!m) return null;
  const d = new Date(`${m[1]}T${m[2] ?? "00:00"}${m[2]?.length === 8 ? "" : ":00"}+05:30`);
  return isNaN(d.getTime()) ? null : d;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Only Meesho's own approval sentence counts: sellers also quote amounts in their replies. */
export function parseApproval(message: string | null): { amount: number | null; date: Date | null } {
  const amount = message?.match(/your claim of rs\.?\s*([\d,]+(?:\.\d+)?)/i);
  if (!message || !amount) return { amount: null, date: null };
  const when = message.match(/scheduled on (\d{1,2}) ([a-z]{3})[a-z]* (\d{4})/i);
  const month = when ? MONTHS.indexOf(when[2].toLowerCase()) + 1 : 0;
  return {
    amount: Math.round((parseFloat(amount[1].replace(/,/g, "")) + Number.EPSILON) * 100) / 100,
    date: when && month ? parseIst(`${when[3]}-${String(month).padStart(2, "0")}-${when[1].padStart(2, "0")}`) : null,
  };
}

/** Null when the grid is not a ticket export. */
export function parseTicketRows(grid: string[][]): { tickets: TicketRow[]; duplicates: number; errors: string[] } | null {
  const header = (grid[0] ?? []).map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);
  if (col("ticket id") < 0 || col("suborder number") < 0 || col("ticket status") < 0) return null;

  const tickets = new Map<string, TicketRow>();
  const errors: string[] = [];
  let duplicates = 0;

  grid.slice(1).forEach((cells, i) => {
    const rowNumber = i + 2;
    const get = (name: string) => (col(name) >= 0 ? clean(cells[col(name)]) : null);
    const ticketId = get("ticket id");
    const subOrderNo = get("suborder number");
    if (isMessage(cells.join(" ")) && !isTicketId(ticketId)) return; // Meesho's "no data" line
    if (!isTicketId(ticketId) || !isSubOrderNo(subOrderNo)) {
      errors.push(`Row ${rowNumber}: the ticket ID or sub order number is missing or not valid.`);
      return;
    }
    if (!isRealText(get("ticket status"), 60)) {
      errors.push(`Row ${rowNumber}: the ticket status is missing.`);
      return;
    }
    if (tickets.has(ticketId!)) duplicates++;
    const lastUpdate = get("last update");
    const approval = parseApproval(lastUpdate);
    const quantity = parseInt(get("qty") ?? "", 10);
    tickets.set(ticketId!, {
      rowNumber,
      ticketId: ticketId!,
      subOrderNo: subOrderNo!,
      ticketStatus: get("ticket status")!,
      orderNumber: get("order number"),
      sku: get("sku") ?? "",
      productName: get("product name"),
      variation: get("variation"),
      quantity: isNaN(quantity) ? null : quantity,
      meeshoProductId: get("meesho pid"),
      createdDate: parseIst(get("created date")),
      issue: get("issue") ?? "Claim",
      lastUpdate,
      reopenUntil: parseIst(get("reopen validity")),
      cppFlag: get("cpp flag"),
      approvedAmount: approval.amount,
      scheduledDate: approval.date,
    });
  });
  return { tickets: Array.from(tickets.values()), duplicates, errors };
}

/** Meesho's wording → the claim types used in the app. Unknown issues keep Meesho's wording. */
export function claimTypeFromIssue(issue: string): string {
  const s = issue.toLowerCase();
  if (s.includes("wrong")) return "Wrong Product Received";
  if (s.includes("missing")) return "Missing Product";
  if (s.includes("damage") || s.includes("used")) return "Damaged Product";
  if (s.includes("not received") || s.includes("not delivered")) return "Return Not Received";
  if (s.includes("lost")) return "Lost Shipment";
  return issue;
}

interface ExistingClaim {
  status: string;
  claimType: string;
  claimAmount: number;
  approvedAmount: number;
  settlementDate: Date | null;
}

/** What the app should record for a ticket, given any claim already on file. Money never goes down to unknown. */
export function resolveClaim(ticket: TicketRow, existing?: ExistingClaim) {
  const approvedAmount = ticket.approvedAmount ?? existing?.approvedAmount ?? 0;
  const s = ticket.ticketStatus.toLowerCase();

  let status: string;
  if (existing?.status === "Paid") status = "Paid"; // confirmed in the bank; a ticket cannot undo it
  else if (s.includes("partial")) status = "Partially Approved";
  else if (s.includes("approve")) status = "Approved";
  else if (s.includes("reject") || s.includes("declin")) status = "Rejected";
  else if (s.includes("info") || s.includes("await") || s.includes("need")) status = "Additional Information Required";
  else if (s.includes("close") || s.includes("resolve")) status = approvedAmount > 0 ? "Approved" : "Closed";
  // Still open although Meesho already approved some money: the seller is disputing the amount
  else status = approvedAmount > 0 ? "Partially Approved" : "Under Review";

  return {
    status,
    claimType: claimTypeFromIssue(ticket.issue),
    claimAmount: existing?.claimAmount || approvedAmount,
    approvedAmount,
    settlementDate: ticket.scheduledDate ?? existing?.settlementDate ?? null,
  };
}
