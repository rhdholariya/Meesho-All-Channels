/**
 * Turning the rows of a Flipkart report into plain objects. Nothing here touches the
 * database, so a report can be read and checked on its own.
 *
 * `src/services/flipkart-import.service.ts` saves what this file reads.
 */

import type ExcelJS from "exceljs";
import { roundToTwo } from "./utils.ts";
import {
  cleanCell,
  flipkartDate,
  flipkartDay,
  isFlipkartOrderItemId,
  money,
  normalizeHeader,
  orderItemId,
  orderStatusOf,
  returnStageOf,
  returnTypeOf,
  skuCandidates,
  type FlipkartReport,
} from "./flipkart.ts";

/** A sheet whose headings have been found, so a column can be read by name. */
export interface Table {
  sheet: ExcelJS.Worksheet;
  /** Normalised heading -> column number. */
  columns: Map<string, number>;
  firstDataRow: number;
}

/**
 * Finds the heading row. The payment reports put a group heading on row 1, the real
 * headings on row 2 and a few sub-headings on row 3, so their data starts on row 4.
 * The orders report has one heading row and starts on row 2.
 */
export function readTable(sheet: ExcelJS.Worksheet): Table | null {
  for (let r = 1; r <= Math.min(5, sheet.rowCount); r++) {
    const columns = new Map<string, number>();
    sheet.getRow(r).eachCell((cell, col) => {
      const name = normalizeHeader(cell.value);
      if (name && !columns.has(name)) columns.set(name, col);
    });
    const isPaymentHeader = columns.has("order item id") && columns.has("bank settlement value");
    // The Profit and Loss report: the only one that says what is still owed per order. It
    // heads its columns twice, a group row above a detail row that repeats most names, so
    // the detail row is told apart by a name only it carries.
    const isPandlHeader = columns.has("amount pending") && columns.has("rvp (customer return)");
    const isOrderHeader = columns.has("order item id") && columns.has("order item status");
    const isReturnHeader = columns.has("order item id") && columns.has("return id");
    if (isPaymentHeader) return { sheet, columns, firstDataRow: r + 2 };
    if (isPandlHeader || isOrderHeader || isReturnHeader) return { sheet, columns, firstDataRow: r + 1 };
  }
  return null;
}

/** Which Flipkart report this is, or null when the file is not one. */
export function detectFlipkartReport(workbook: ExcelJS.Workbook): { report: FlipkartReport; table: Table } | null {
  const sheets = workbook.worksheets;
  const names = sheets.map((s) => s.name.toLowerCase());

  // The Profit and Loss report keeps its rows on their own sheet, beside summaries.
  const pandlSheet = sheets.find((s) => s.name.toLowerCase().includes("orders p&l"));
  if (pandlSheet) {
    const table = readTable(pandlSheet);
    if (table?.columns.has("amount pending")) return { report: "PANDL", table };
  }

  // The payment reports both call their main sheet "Orders" and carry many more besides.
  const ordersSheet = sheets.find((s) => s.name.toLowerCase() === "orders") ?? sheets[0];
  if (!ordersSheet) return null;
  const table = readTable(ordersSheet) ?? sheets.map(readTable).find(Boolean) ?? null;
  if (!table) return null;

  const has = (name: string) => table.columns.has(name);
  if (has("bank settlement value")) {
    // Settled Transactions leads with the NEFT ID; Outstanding leads with the due date.
    const report: FlipkartReport = has("neft id") ? "SETTLED" : "OUTSTANDING";
    return { report, table };
  }
  if (has("order item status") && has("product title")) return { report: "ORDERS", table };
  if (has("return id") && (has("return status") || has("return type"))) return { report: "RETURNS", table };
  if (names.includes("orders")) return { report: "OUTSTANDING", table };
  return null;
}

/** Reads one cell by its heading. */
export const cellOf = (table: Table, row: ExcelJS.Row, heading: string) => {
  const col = table.columns.get(heading);
  return col ? row.getCell(col).value : null;
};

/**
 * The first of these headings that has something in it on this row. A report often has
 * both columns and fills only one: the orders report leaves the delivery partner empty
 * on an order that was never delivered and names the pickup partner instead.
 */
export const firstOf = (table: Table, row: ExcelJS.Row, headings: string[]) => {
  for (const heading of headings) {
    const col = table.columns.get(heading);
    if (!col) continue;
    const value = row.getCell(col).value;
    if (cleanCell(value) !== "") return value;
  }
  return null;
};

export interface FlipkartRow {
  rowNumber: number;
  subOrderNo: string;
  orderId: string;
  orderDate: Date | null;
  dispatchDate: Date | null;
  productName: string;
  sku: string;
  skuOptions: string[];
  catalogId: string | null;
  liveOrderStatus: string;
  quantity: number;
  productGst: number;
  saleAmount: number;
  settlement: number;
  commission: number;
  commissionRate: number;
  fixedFee: number;
  collectionFee: number;
  pickAndPackFee: number;
  shippingFee: number;
  reverseShippingFee: number;
  otherFees: number;
  gstOnFees: number;
  tcs: number;
  tds: number;
  refund: number;
  protectionFund: number;
  neftId: string | null;
  paymentDay: string | null;
  returnStatus: string;
  returnStage: string | null;
  returnReason: string | null;
  courierName: string | null;
  awbNumber: string | null;
  hasMoney: boolean;
  /** Profit and Loss only: money Flipkart has paid, and money it still owes. */
  settled: number;
  pending: number;
  /** True when the report actually states what became of the order. */
  knowsStatus: boolean;
}

/** Why a Flipkart row cannot be saved, or null when it is fine. */
export function rowProblem(row: FlipkartRow): string | null {
  if (!isFlipkartOrderItemId(row.subOrderNo)) return `"${row.subOrderNo.slice(0, 40)}" is not an Order item ID`;
  if (!row.orderDate) return "The order date is missing or not a date";
  if (!row.sku) return "The seller SKU is missing";
  if (row.quantity < 1 || row.quantity > 1000) return "The quantity is not valid";
  return null;
}

/** Reads one row of a Flipkart orders or payment report. */
export function readRow(table: Table, report: FlipkartReport, rowNumber: number): FlipkartRow | null {
  const row = table.sheet.getRow(rowNumber);
  const subOrderNo = orderItemId(firstOf(table, row, ["order item id"]));
  if (!subOrderNo) return null;

  const isPayment = report === "SETTLED" || report === "OUTSTANDING" || report === "PANDL";
  const isPandl = report === "PANDL";
  const skuRaw = firstOf(table, row, ["seller sku", "sku name", "sku"]);
  const options = skuCandidates(skuRaw);
  const quantityRaw = money(firstOf(table, row, ["quantity", "gross units"]));
  const saleAmount = money(firstOf(table, row, ["sale amount", "order item value"]));
  const quantity = Math.max(1, Math.round(quantityRaw || 1));

  const otherFees = roundToTwo(
    ["no cost emi fee reimbursement", "installation fee", "tech visit fee", "uninstallation & packaging fee", "customer add-ons amount recovery", "franchise fee", "shopsy marketing fee", "product cancellation fee"]
      .reduce((sum, name) => sum + money(cellOf(table, row, name)), 0)
  );

  // The P&L counts returned units in their own columns instead of naming a return type.
  const returnType = isPandl
    ? money(cellOf(table, row, "rto (logistics return)")) > 0
      ? "Courier RTO"
      : money(cellOf(table, row, "rvp (customer return)")) > 0
      ? "Customer Return"
      : "None"
    : returnTypeOf(cellOf(table, row, "return type"), cellOf(table, row, "item return status"));

  // Only the orders report says what became of the order. A payment report's "Item Return
  // Status" is about the parcel coming back ("Product Delivered" means it reached the
  // seller), so reading it as the order's own status would mark a return as delivered to
  // the customer. Without the orders report an order stays Shipped, which is the truth:
  // the money is settling, and what happened to the parcel is not in this file.
  // The P&L says RETURNED for a parcel the customer sent back and for one the courier
  // never delivered, so its status alone cannot tell them apart. Its RTO and RVP columns
  // can, and they decide; otherwise every courier return would read as a customer return.
  const pandlStatus = orderStatusOf(cellOf(table, row, "order status"));
  const liveOrderStatus = isPandl
    ? returnType !== "None" && pandlStatus !== "Cancelled"
      ? returnType
      : pandlStatus
    : isPayment
    ? returnType === "None"
      ? "Shipped"
      : returnType
    : orderStatusOf(cellOf(table, row, "order item status"));

  return {
    rowNumber,
    subOrderNo,
    orderId: cleanCell(cellOf(table, row, "order id")),
    orderDate: flipkartDate(firstOf(table, row, ["order date"])),
    dispatchDate: flipkartDate(firstOf(table, row, ["dispatch date", "dispatched date"])),
    productName: cleanCell(firstOf(table, row, ["product title", "product"])),
    sku: options[0] ?? "",
    skuOptions: options,
    catalogId: cleanCell(cellOf(table, row, "fsn")) || null,
    liveOrderStatus,
    quantity,
    productGst: Math.abs(money(cellOf(table, row, "item gst rate"))) || 5,
    saleAmount: roundToTwo(saleAmount),
    settlement: roundToTwo(money(firstOf(table, row, ["bank settlement value", "bank settlement"]))),
    commission: roundToTwo(money(firstOf(table, row, ["commission", "commission fee"]))),
    commissionRate: money(cellOf(table, row, "commission rate")),
    fixedFee: roundToTwo(money(cellOf(table, row, "fixed fee"))),
    collectionFee: roundToTwo(money(cellOf(table, row, "collection fee"))),
    pickAndPackFee: roundToTwo(money(cellOf(table, row, "pick and pack fee"))),
    shippingFee: roundToTwo(money(firstOf(table, row, ["shipping fee", "forward shipping fee"]))),
    reverseShippingFee: roundToTwo(money(cellOf(table, row, "reverse shipping fee"))),
    otherFees,
    gstOnFees: roundToTwo(money(firstOf(table, row, ["gst on mp fees", "taxes (gst)"]))),
    tcs: roundToTwo(money(firstOf(table, row, ["tcs", "taxes (tcs)"]))),
    tds: roundToTwo(money(firstOf(table, row, ["tds", "taxes (tds)"]))),
    refund: roundToTwo(money(cellOf(table, row, "refund"))),
    protectionFund: roundToTwo(money(cellOf(table, row, "protection fund"))),
    neftId: cleanCell(cellOf(table, row, "neft id")) || null,
    paymentDay: report === "OUTSTANDING" ? flipkartDay(cellOf(table, row, "due date")) : flipkartDay(cellOf(table, row, "payment date")),
    returnStatus: returnType,
    returnStage: null,
    returnReason: cleanCell(firstOf(table, row, ["return reason", "cancellation reason"])) || null,
    courierName: cleanCell(firstOf(table, row, ["delivery logistics partner", "pickup logistics partner"])) || null,
    awbNumber: cleanCell(firstOf(table, row, ["delivery tracking id", "tracking id"])) || null,
    hasMoney: isPayment,
    settled: isPandl ? roundToTwo(money(cellOf(table, row, "amount settled"))) : 0,
    pending: isPandl ? roundToTwo(money(cellOf(table, row, "amount pending"))) : 0,
    // The settlement reports carry no order status at all; only these two state one.
    knowsStatus: report === "ORDERS" || isPandl,
  };
}

/**
 * Flipkart's returns report: one row per reverse shipment, keyed by the order item ID.
 * A return record belongs to an order, so a return whose order has not been imported yet
 * is reported rather than saved; uploading the orders report first fixes that.
 */
/** Walks the data rows of an orders or payment report. */
export function* dataRows(table: Table, report: FlipkartReport) {
  for (let n = table.firstDataRow; n <= table.sheet.rowCount; n++) {
    const row = readRow(table, report, n);
    if (row) yield row;
  }
}

export interface ReturnRow {
  rowNumber: number;
  subOrderNo: string;
  returnType: string;
  returnStatus: string;
  returnReason: string | null;
  courierName: string | null;
  awbNumber: string | null;
  pickedUp: Date | null;
  expected: Date | null;
  delivered: Date | null;
}

export function readReturnRow(table: Table, rowNumber: number): ReturnRow | null {
  const row = table.sheet.getRow(rowNumber);
  const subOrderNo = orderItemId(cellOf(table, row, "order item id"));
  if (!subOrderNo) return null;

  const reason = [cleanCell(cellOf(table, row, "return reason")), cleanCell(cellOf(table, row, "return sub-reason"))]
    .filter(Boolean)
    .filter((part, i, all) => all.indexOf(part) === i)
    .join(" - ");

  return {
    rowNumber,
    subOrderNo,
    returnType: returnTypeOf(cellOf(table, row, "return type"), cellOf(table, row, "shipment type")),
    returnStatus: returnStageOf(cellOf(table, row, "return status"), cellOf(table, row, "completion status")),
    returnReason: reason || null,
    courierName: cleanCell(firstOf(table, row, ["vendor name", "delivery logistics partner"])) || null,
    awbNumber: cleanCell(cellOf(table, row, "tracking id")) || null,
    pickedUp: flipkartDate(firstOf(table, row, ["picked up date", "return requested date"])),
    expected: flipkartDate(cellOf(table, row, "return delivery promise date")),
    delivered: flipkartDate(firstOf(table, row, ["completed date", "out for delivery date"])),
  };
}

export function* returnRows(table: Table) {
  for (let n = table.firstDataRow; n <= table.sheet.rowCount; n++) {
    const row = readReturnRow(table, n);
    if (row) yield row;
  }
}
