/**
 * Reading Flipkart Seller Hub reports into the same orders, settlements and returns the
 * Meesho reports fill, so every page works for a Flipkart business without knowing about it.
 *
 * Flipkart splits what Meesho puts in one file:
 *
 *   Fulfilment > Orders       product, SKU, dates, status  (no money)
 *   Payment > Settled         money, NEFT ID, payment date (no product name)
 *   Payment > Outstanding     money and its due date       (no product name)
 *   Fulfilment > Returns      reverse shipments
 *
 * A payment report that names an order this app has not seen creates it with the SKU in
 * place of the product name; uploading the orders report afterwards fills the real title in.
 */

import type ExcelJS from "exceljs";
import { randomUUID } from "crypto";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { roundToTwo } from "@/lib/utils";
import { indiaToday } from "@/lib/payout-status";
import { BusinessError } from "@/services/business.service";
import { DUE, numberParts, type SettlementRow } from "@/lib/settlements";
import {
  getWorkbookFromBuffer,
  refuseEmpty,
  writeImportChunk,
  type ImportExecutionResult,
  type ImportPreviewResult,
  type ParsedRow,
} from "@/services/excel-import.service";
import {
  cleanCell,
  flipkartDate,
  flipkartDay,
  flipkartReportDate,
  isFlipkartOrderItemId,
  money,
  normalizeHeader,
  orderItemId,
  orderStatusOf,
  returnStageOf,
  returnTypeOf,
  skuCandidates,
  type FlipkartReport,
} from "@/lib/flipkart";

/** Rows written per transaction, matching the Meesho import. */
const IMPORT_CHUNK_SIZE = 100;

/** A sheet whose headings have been found, so a column can be read by name. */
interface Table {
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
function readTable(sheet: ExcelJS.Worksheet): Table | null {
  for (let r = 1; r <= Math.min(5, sheet.rowCount); r++) {
    const columns = new Map<string, number>();
    sheet.getRow(r).eachCell((cell, col) => {
      const name = normalizeHeader(cell.value);
      if (name && !columns.has(name)) columns.set(name, col);
    });
    const isPaymentHeader = columns.has("order item id") && columns.has("bank settlement value");
    const isOrderHeader = columns.has("order item id") && columns.has("order item status");
    const isReturnHeader = columns.has("order item id") && columns.has("return id");
    if (isPaymentHeader) return { sheet, columns, firstDataRow: r + 2 };
    if (isOrderHeader || isReturnHeader) return { sheet, columns, firstDataRow: r + 1 };
  }
  return null;
}

/** Which Flipkart report this is, or null when the file is not one. */
export function detectFlipkartReport(workbook: ExcelJS.Workbook): { report: FlipkartReport; table: Table } | null {
  const sheets = workbook.worksheets;
  const names = sheets.map((s) => s.name.toLowerCase());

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

/** Opens a Flipkart file, whatever it is called, or returns null when it is not one. */
export async function readFlipkartReport(buffer: Buffer, fileName: string) {
  const { workbook, extractedFileName } = await getWorkbookFromBuffer(buffer, fileName);
  const found = detectFlipkartReport(workbook);
  return found && { ...found, workbook, extractedFileName };
}

/** Reads one cell by its heading. */
const cellOf = (table: Table, row: ExcelJS.Row, heading: string) => {
  const col = table.columns.get(heading);
  return col ? row.getCell(col).value : null;
};

/** The first heading of these that the report has. */
const firstOf = (table: Table, row: ExcelJS.Row, headings: string[]) => {
  for (const heading of headings) {
    const col = table.columns.get(heading);
    if (col) return row.getCell(col).value;
  }
  return null;
};

interface FlipkartRow {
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
}

/** Why a Flipkart row cannot be saved, or null when it is fine. */
function rowProblem(row: FlipkartRow): string | null {
  if (!isFlipkartOrderItemId(row.subOrderNo)) return `"${row.subOrderNo.slice(0, 40)}" is not an Order item ID`;
  if (!row.orderDate) return "The order date is missing or not a date";
  if (!row.sku) return "The seller SKU is missing";
  if (row.quantity < 1 || row.quantity > 1000) return "The quantity is not valid";
  return null;
}

/** Reads one row of a Flipkart orders or payment report. */
function readRow(table: Table, report: FlipkartReport, rowNumber: number): FlipkartRow | null {
  const row = table.sheet.getRow(rowNumber);
  const subOrderNo = orderItemId(firstOf(table, row, ["order item id"]));
  if (!subOrderNo) return null;

  const isPayment = report === "SETTLED" || report === "OUTSTANDING";
  const skuRaw = firstOf(table, row, ["seller sku", "sku"]);
  const options = skuCandidates(skuRaw);
  const quantityRaw = money(cellOf(table, row, "quantity"));
  const saleAmount = money(firstOf(table, row, ["sale amount"]));
  const quantity = Math.max(1, Math.round(quantityRaw || 1));

  const otherFees = roundToTwo(
    ["no cost emi fee reimbursement", "installation fee", "tech visit fee", "uninstallation & packaging fee", "customer add-ons amount recovery", "franchise fee", "shopsy marketing fee", "product cancellation fee"]
      .reduce((sum, name) => sum + money(cellOf(table, row, name)), 0)
  );

  const returnType = returnTypeOf(cellOf(table, row, "return type"), cellOf(table, row, "item return status"));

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
    liveOrderStatus: orderStatusOf(firstOf(table, row, ["order item status", "item return status"])),
    quantity,
    productGst: Math.abs(money(cellOf(table, row, "item gst rate"))) || 5,
    saleAmount: roundToTwo(saleAmount),
    settlement: roundToTwo(money(cellOf(table, row, "bank settlement value"))),
    commission: roundToTwo(money(cellOf(table, row, "commission"))),
    commissionRate: money(cellOf(table, row, "commission rate")),
    fixedFee: roundToTwo(money(cellOf(table, row, "fixed fee"))),
    collectionFee: roundToTwo(money(cellOf(table, row, "collection fee"))),
    pickAndPackFee: roundToTwo(money(cellOf(table, row, "pick and pack fee"))),
    shippingFee: roundToTwo(money(cellOf(table, row, "shipping fee"))),
    reverseShippingFee: roundToTwo(money(cellOf(table, row, "reverse shipping fee"))),
    otherFees,
    gstOnFees: roundToTwo(money(cellOf(table, row, "gst on mp fees"))),
    tcs: roundToTwo(money(cellOf(table, row, "tcs"))),
    tds: roundToTwo(money(cellOf(table, row, "tds"))),
    refund: roundToTwo(money(cellOf(table, row, "refund"))),
    protectionFund: roundToTwo(money(cellOf(table, row, "protection fund"))),
    neftId: cleanCell(cellOf(table, row, "neft id")) || null,
    paymentDay: report === "SETTLED" ? flipkartDay(cellOf(table, row, "payment date")) : flipkartDay(cellOf(table, row, "due date")),
    returnStatus: returnType,
    returnStage: null,
    returnReason: cleanCell(firstOf(table, row, ["return reason", "cancellation reason"])) || null,
    courierName: cleanCell(firstOf(table, row, ["delivery logistics partner", "pickup logistics partner"])) || null,
    awbNumber: cleanCell(firstOf(table, row, ["delivery tracking id", "tracking id"])) || null,
    hasMoney: isPayment,
  };
}

/** The Flipkart row as this app stores an order. */
function toParsedRow(row: FlipkartRow, report: FlipkartReport, productId: string | null, matched: boolean): ParsedRow {
  // Flipkart owes money until it pays it, and only the Settled report names the transfer.
  const paid = report === "SETTLED" && !!row.neftId && !!row.paymentDay;
  const paymentDateStr = paid ? row.paymentDay! : row.paymentDay ?? "unscheduled";

  return {
    rowNumber: row.rowNumber,
    subOrderNo: row.subOrderNo,
    orderDate: row.orderDate!,
    dispatchDate: row.dispatchDate,
    // A payment report carries no title, so the SKU stands in until the orders report arrives.
    productName: row.productName || row.sku,
    supplierSku: row.sku,
    catalogId: row.catalogId,
    orderSource: "Flipkart",
    liveOrderStatus: row.liveOrderStatus,
    // A returned row carries a negative sale amount; a price is never below zero.
    productGst: Math.min(100, Math.max(0, row.productGst)),
    listingPrice: roundToTwo(Math.abs(row.saleAmount) / Math.max(1, row.quantity)),
    quantity: row.quantity,
    transactionId: row.neftId,
    paymentDateStr,
    expectedSettlement: row.settlement,
    priceType: "BASIC",
    totalSaleAmount: row.saleAmount,
    // Flipkart writes a refund on a returned order instead of a separate sale-return amount.
    totalSaleReturnAmount: Math.abs(row.refund),
    fixedFee: Math.abs(row.fixedFee),
    warehousingFee: Math.abs(row.pickAndPackFee),
    returnPremium: 0,
    returnPremiumOfReturn: 0,
    meeshoCommissionPercentage: row.commissionRate,
    meeshoCommission: Math.abs(row.commission),
    meeshoGoldFee: 0,
    meeshoMallFee: 0,
    returnShippingCharge: Math.abs(row.reverseShippingFee),
    shippingCharge: Math.abs(row.shippingFee),
    netOtherServiceCharges: roundToTwo(Math.abs(row.collectionFee) + Math.abs(row.otherFees)),
    gstOnNetOtherCharges: Math.abs(row.gstOnFees),
    tcs: Math.abs(row.tcs),
    tds: Math.abs(row.tds),
    compensation: Math.max(0, row.protectionFund),
    claims: 0,
    recovery: 0,
    compensationReason: row.protectionFund > 0 ? "Flipkart Protection Fund" : null,
    claimsReason: null,
    recoveryReason: null,
    matchedProduct: undefined,
    productId,
    orderNotes: matched ? null : "SKU Mapping Required",
    paymentStatus: paid ? "Received" : row.paymentDay ? "Scheduled" : "Pending",
    returnStatus: row.returnStatus,
  };
}

/** Every payment of one order item, as this report lists it. */
function toSettlementRow(row: FlipkartRow, report: FlipkartReport, reportDate: string): Omit<SettlementRow, "part"> {
  const paid = report === "SETTLED" && !!row.neftId && !!row.paymentDay;
  return {
    subOrderNo: row.subOrderNo,
    payKey: paid ? row.neftId! : DUE,
    paid,
    neftId: paid ? row.neftId : null,
    paymentDate: row.paymentDay,
    amount: row.settlement,
    orderStatus: row.liveOrderStatus,
    saleAmount: row.saleAmount,
    saleReturnAmount: Math.abs(row.refund),
    shippingCharge: Math.abs(row.shippingFee),
    returnShippingCharge: Math.abs(row.reverseShippingFee),
    tax: roundToTwo(Math.abs(row.tcs) + Math.abs(row.tds)),
    claims: Math.max(0, row.protectionFund),
    reportDate,
  };
}

/** Walks the data rows of a report. */
function* dataRows(table: Table, report: FlipkartReport) {
  for (let n = table.firstDataRow; n <= table.sheet.rowCount; n++) {
    const row = readRow(table, report, n);
    if (row) yield row;
  }
}

export async function previewFlipkartImport(buffer: Buffer, fileName: string): Promise<ImportPreviewResult & { flipkartReport: FlipkartReport }> {
  const found = await readFlipkartReport(buffer, fileName);
  if (!found) throw new BusinessError("This file is not a Flipkart orders, settlement or returns report.");
  const { report, table, workbook } = found;

  if (report === "RETURNS") return { flipkartReport: report, ...(await previewReturns(table, workbook)) };

  const errors: string[] = [];
  const skus = new Set<string>();
  const subOrders = new Set<string>();
  const previewRows: any[] = [];

  for (const row of dataRows(table, report)) {
    const problem = rowProblem(row);
    if (problem) {
      errors.push(`Row ${row.rowNumber}: ${problem}.`);
      continue;
    }
    subOrders.add(row.subOrderNo);
    skus.add(row.sku);
    if (previewRows.length < 10) {
      previewRows.push({
        rowNumber: row.rowNumber,
        subOrderNo: row.subOrderNo,
        orderDate: row.orderDate?.toISOString().slice(0, 10),
        productName: row.productName || row.sku,
        sku: row.sku,
        catalogId: row.catalogId,
        liveOrderStatus: row.liveOrderStatus,
        listingPrice: roundToTwo(row.saleAmount / Math.max(1, row.quantity)),
        quantity: row.quantity,
        paymentDate: row.paymentDay ?? "unscheduled",
        finalSettlement: row.settlement,
      });
    }
  }

  refuseEmpty(subOrders.size, errors);

  const known = await knownSkus(Array.from(skus));
  await checkSkusBelongHere(Array.from(skus), await prisma.product.count(), known);
  const identifiedSkus = Array.from(skus).filter((s) => known.has(s.toLowerCase()));
  const unknownSkus = Array.from(skus).filter((s) => !known.has(s.toLowerCase()));

  const existing = await prisma.order.findMany({
    where: { subOrderNo: { in: Array.from(subOrders) } },
    select: { subOrderNo: true },
  });

  return {
    flipkartReport: report,
    sheetNames: workbook.worksheets.map((s) => s.name),
    selectedSheet: table.sheet.name,
    totalRows: subOrders.size,
    previewRows,
    identifiedSkus,
    unknownSkus,
    existingSubOrdersCount: existing.length,
    newSubOrdersCount: subOrders.size - existing.length,
    errors,
  };
}

/**
 * Flipkart's returns report: one row per reverse shipment, keyed by the order item ID.
 * A return record belongs to an order, so a return whose order has not been imported yet
 * is reported rather than saved; uploading the orders report first fixes that.
 */
interface ReturnRow {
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

function readReturnRow(table: Table, rowNumber: number): ReturnRow | null {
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

function* returnRows(table: Table) {
  for (let n = table.firstDataRow; n <= table.sheet.rowCount; n++) {
    const row = readReturnRow(table, n);
    if (row) yield row;
  }
}

async function previewReturns(table: Table, workbook: ExcelJS.Workbook): Promise<ImportPreviewResult> {
  const rows: ReturnRow[] = [];
  const errors: string[] = [];
  for (const row of returnRows(table)) {
    if (!isFlipkartOrderItemId(row.subOrderNo)) {
      errors.push(`Row ${row.rowNumber}: "${row.subOrderNo.slice(0, 40)}" is not an Order item ID.`);
      continue;
    }
    rows.push(row);
  }
  refuseEmpty(rows.length, errors);

  const subOrders = Array.from(new Set(rows.map((r) => r.subOrderNo)));
  const known = await prisma.order.findMany({ where: { subOrderNo: { in: subOrders } }, select: { subOrderNo: true } });
  const knownSet = new Set(known.map((o) => o.subOrderNo));
  const waiting = subOrders.filter((id) => !knownSet.has(id));
  if (waiting.length) {
    errors.push(`${waiting.length} of ${subOrders.length} returns are for orders that are not imported yet. Upload the orders or settlement report first, then this file.`);
  }

  return {
    sheetNames: workbook.worksheets.map((s) => s.name),
    selectedSheet: table.sheet.name,
    totalRows: subOrders.length,
    previewRows: rows.slice(0, 10).map((r) => ({
      rowNumber: r.rowNumber,
      subOrderNo: r.subOrderNo,
      orderDate: r.pickedUp?.toISOString().slice(0, 10),
      productName: r.returnReason ?? "-",
      sku: r.returnType,
      liveOrderStatus: r.returnStatus,
      finalSettlement: 0,
    })),
    identifiedSkus: [],
    unknownSkus: [],
    existingSubOrdersCount: knownSet.size,
    newSubOrdersCount: waiting.length,
    errors,
  };
}

async function executeReturns(table: Table, fileName: string, fileSize: number, notes?: string): Promise<ImportExecutionResult> {
  const rows: ReturnRow[] = [];
  const errors: string[] = [];
  let totalRows = 0;
  for (const row of returnRows(table)) {
    totalRows++;
    if (!isFlipkartOrderItemId(row.subOrderNo)) {
      errors.push(`Row ${row.rowNumber}: "${row.subOrderNo.slice(0, 40)}" is not an Order item ID.`);
      continue;
    }
    rows.push(row);
  }
  refuseEmpty(rows.length, errors);

  const batch = await prisma.importBatch.create({
    data: { fileName, fileType: "RETURNS", fileSize, status: "Processing", notes },
  });

  const orders = await prisma.order.findMany({
    where: { subOrderNo: { in: rows.map((r) => r.subOrderNo) } },
    select: { id: true, subOrderNo: true, returnStatus: true, inventoryRecoveryStatus: true },
  });
  const orderBySub = new Map(orders.map((o) => [o.subOrderNo, o]));
  const existing = await prisma.returnRecord.findMany({ where: { orderId: { in: orders.map((o) => o.id) } } });
  const returnByOrder = new Map(existing.map((r) => [r.orderId, r]));

  const importRows: Prisma.ImportRowCreateManyInput[] = [];
  const created: Prisma.ReturnRecordCreateManyInput[] = [];
  let updated = 0;
  let waiting = 0;

  // The last row of a repeated order item wins, so the newest stage of a return is kept.
  for (const row of rows) {
    const order = orderBySub.get(row.subOrderNo);
    if (!order) {
      waiting++;
      importRows.push({
        batchId: batch.id,
        rowNumber: row.rowNumber,
        subOrderNo: row.subOrderNo,
        status: "Mapping Required",
        message: "The order for this return is not imported yet. Upload the orders or settlement report, then this file again.",
      });
      continue;
    }

    const data = {
      returnType: row.returnType === "None" ? "Customer Return" : row.returnType,
      returnStatus: row.returnStatus,
      returnReason: row.returnReason,
      courierName: row.courierName,
      awbNumber: row.awbNumber,
      createdPickedUpDate: row.pickedUp,
      expectedDeliveryDate: row.expected,
      actualDeliveryDate: row.returnStatus === "Delivered" ? row.delivered : null,
    };

    const already = returnByOrder.get(order.id);
    if (already) {
      await prisma.returnRecord.update({ where: { id: already.id }, data });
      updated++;
    } else {
      created.push({ orderId: order.id, subOrderNo: row.subOrderNo, inventoryRecoveryStatus: "Pending Inspection", ...data });
      returnByOrder.set(order.id, { id: "pending" } as any);
    }

    await prisma.order.update({
      where: { id: order.id },
      data: {
        returnStatus: data.returnType,
        courierName: row.courierName ?? undefined,
        awbNumber: row.awbNumber ?? undefined,
        returnReason: row.returnReason ?? undefined,
        actualReturnDeliveryDate: data.actualDeliveryDate,
        ...(order.inventoryRecoveryStatus === "Not Applicable" && { inventoryRecoveryStatus: "Pending Inspection" }),
      },
    });

    importRows.push({
      batchId: batch.id,
      rowNumber: row.rowNumber,
      subOrderNo: row.subOrderNo,
      status: already ? "Updated" : "Success",
      message: `${data.returnType} recorded as ${row.returnStatus}.`,
    });
  }

  if (created.length) await prisma.returnRecord.createMany({ data: created });
  if (importRows.length) await prisma.importRow.createMany({ data: importRows });

  if (waiting) errors.push(`${waiting} returns are waiting for their orders to be imported.`);

  await prisma.importBatch.update({
    where: { id: batch.id },
    data: {
      totalRows,
      newOrders: created.length,
      updatedOrders: updated,
      duplicateRows: 0,
      status: created.length + updated === 0 ? "Failed" : "Completed",
      notes: errors.length ? `Completed with ${errors.length} notes.` : "Completed cleanly.",
    },
  });

  return {
    batchId: batch.id,
    fileName,
    totalRows,
    newOrders: created.length,
    updatedOrders: updated,
    duplicateRows: 0,
    unknownSkus: [],
    errors,
  };
}

/** SKUs this business already sells, in lower case. */
async function knownSkus(skus: string[]) {
  if (!skus.length) return new Set<string>();
  const products = await prisma.product.findMany({ select: { sku: true } });
  const all = new Set(products.map((p) => p.sku.trim().toLowerCase()));
  return new Set(skus.filter((s) => all.has(s.trim().toLowerCase())).map((s) => s.toLowerCase()));
}

/**
 * Stops a report going into the wrong Flipkart business. Flipkart puts no seller ID in its
 * files, so the SKUs stand in for one: a business that already has a catalogue must
 * recognise at least one SKU in the file. A business with no products yet takes anything,
 * which is how its first report gets in.
 */
async function checkSkusBelongHere(skus: string[], productCount: number, known: Set<string>) {
  if (!productCount || !skus.length || known.size) return;
  const shown = skus.slice(0, 3).join(", ");
  throw new BusinessError(
    `None of the ${skus.length} SKUs in this file (${shown}${skus.length > 3 ? ", ..." : ""}) belong to this business. ` +
      `Check that you picked the right Flipkart business, or add these SKUs under Products first. Nothing was imported.`
  );
}

export async function executeFlipkartImport(
  buffer: Buffer,
  fileName: string,
  options?: { notes?: string }
): Promise<ImportExecutionResult & { flipkartReport: FlipkartReport }> {
  const found = await readFlipkartReport(buffer, fileName);
  if (!found) throw new BusinessError("This file is not a Flipkart orders, settlement or returns report.");
  const { report, table, extractedFileName } = found;

  if (report === "RETURNS") return { flipkartReport: report, ...(await executeReturns(table, extractedFileName, buffer.length, options?.notes)) };

  const batch = { id: randomUUID() };
  const reportDate = flipkartReportDate(extractedFileName, indiaToday());

  const products = await prisma.product.findMany({ select: { id: true, sku: true } });
  const productBySku = new Map(products.map((p) => [p.sku.trim().toLowerCase(), p]));

  const parsedRows: ParsedRow[] = [];
  const settlementRows: Omit<SettlementRow, "part">[] = [];
  const extraRows: Prisma.ImportRowCreateManyInput[] = [];
  const unknownSkusSet = new Set<string>();
  const seen = new Set<string>();
  const errors: string[] = [];
  let totalRows = 0;
  let duplicateRows = 0;

  for (const row of dataRows(table, report)) {
    totalRows++;
    const problem = rowProblem(row);
    if (problem) {
      errors.push(`Row ${row.rowNumber}: ${problem}.`);
      extraRows.push({
        batchId: batch.id,
        rowNumber: row.rowNumber,
        subOrderNo: isFlipkartOrderItemId(row.subOrderNo) ? row.subOrderNo : null,
        status: "Error",
        message: problem,
      });
      continue;
    }

    if (row.hasMoney) settlementRows.push(toSettlementRow(row, report, reportDate));

    if (seen.has(row.subOrderNo)) {
      duplicateRows++;
      extraRows.push({
        batchId: batch.id,
        rowNumber: row.rowNumber,
        subOrderNo: row.subOrderNo,
        status: "Duplicate",
        message: "Order item ID repeated in the same file; order kept from its first row, payment saved.",
      });
      continue;
    }
    seen.add(row.subOrderNo);

    // "SKU:ROOC_1" and "ROOC_1" are both tried, and the spelling that matches a product wins.
    const match = row.skuOptions.map((s) => productBySku.get(s.trim().toLowerCase())).find(Boolean);
    if (match) row.sku = row.skuOptions.find((s) => productBySku.get(s.trim().toLowerCase()))!;
    else unknownSkusSet.add(row.sku);

    parsedRows.push(toParsedRow(row, report, match?.id ?? null, !!match));
  }

  refuseEmpty(parsedRows.length, errors);
  await checkSkusBelongHere(
    Array.from(unknownSkusSet),
    products.length,
    new Set(parsedRows.filter((r) => r.productId).map((r) => r.supplierSku.toLowerCase()))
  );

  await prisma.importBatch.create({
    data: {
      id: batch.id,
      fileName: extractedFileName,
      fileType: fileName.toLowerCase().endsWith(".zip") ? "ZIP" : fileName.toLowerCase().endsWith(".csv") ? "CSV" : "EXCEL",
      fileSize: buffer.length,
      status: "Processing",
      notes: options?.notes,
    },
  });

  const settlements = new Map<string, SettlementRow[]>();
  for (const row of numberParts(settlementRows)) settlements.set(row.subOrderNo, [...(settlements.get(row.subOrderNo) ?? []), row]);

  let newOrders = 0;
  let updatedOrders = 0;
  for (let i = 0; i < parsedRows.length; i += IMPORT_CHUNK_SIZE) {
    const chunk = parsedRows.slice(i, i + IMPORT_CHUNK_SIZE);
    try {
      const result = await writeImportChunk(chunk, batch.id, settlements);
      newOrders += result.created;
      updatedOrders += result.updated;
    } catch {
      // The chunk rolled back: retry row by row so one bad row cannot block the rest.
      for (const row of chunk) {
        try {
          const result = await writeImportChunk([row], batch.id, settlements);
          newOrders += result.created;
          updatedOrders += result.updated;
        } catch (rowErr: any) {
          const message = rowErr?.message || "Failed to process row.";
          errors.push(`Row ${row.rowNumber} (${row.subOrderNo}): ${message}`);
          extraRows.push({ batchId: batch.id, rowNumber: row.rowNumber, subOrderNo: row.subOrderNo, status: "Error", message });
        }
      }
    }
  }
  if (extraRows.length) await prisma.importRow.createMany({ data: extraRows });

  const unknownSkus = Array.from(unknownSkusSet);
  await prisma.importBatch.update({
    where: { id: batch.id },
    data: {
      totalRows,
      newOrders,
      updatedOrders,
      duplicateRows,
      unknownSkusCount: unknownSkus.length,
      status: errors.length > 0 && newOrders === 0 ? "Failed" : "Completed",
      notes: errors.length > 0 ? `Completed with ${errors.length} errors.` : "Completed cleanly.",
    },
  });

  return {
    flipkartReport: report,
    batchId: batch.id,
    fileName: extractedFileName,
    totalRows,
    newOrders,
    updatedOrders,
    duplicateRows,
    unknownSkus,
    errors,
  };
}
