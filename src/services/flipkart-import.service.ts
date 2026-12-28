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
import { flipkartReportDate, isFlipkartOrderItemId, type FlipkartReport } from "@/lib/flipkart";
import {
  dataRows,
  detectFlipkartReport,
  returnRows,
  rowProblem,
  type FlipkartRow,
  type ReturnRow,
  type Table,
} from "@/lib/flipkart-report";

/** Opens a Flipkart file, whatever it is called, or returns null when it is not one. */
export async function readFlipkartReport(buffer: Buffer, fileName: string) {
  const { workbook, extractedFileName } = await getWorkbookFromBuffer(buffer, fileName);
  const found = detectFlipkartReport(workbook);
  return found && { ...found, workbook, extractedFileName };
}

/** Rows written per transaction, matching the Meesho import. */
const IMPORT_CHUNK_SIZE = 100;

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
    // The orders report has no money in it; only the payment reports do.
    carriesMoney: row.hasMoney,
    // The settlement reports say nothing about what became of the order.
    knowsStatus: row.knowsStatus,
  };
}

/** Every payment of one order item, as this report lists it. */
function toSettlementRow(row: FlipkartRow, report: FlipkartReport, reportDate: string, override?: { paid: boolean; amount: number }): Omit<SettlementRow, "part"> {
  const paid = override ? override.paid : report === "SETTLED" && !!row.neftId && !!row.paymentDay;
  return {
    subOrderNo: row.subOrderNo,
    payKey: paid ? row.neftId ?? `NA ${row.paymentDay}` : DUE,
    paid,
    neftId: paid ? row.neftId : null,
    paymentDate: row.paymentDay,
    amount: override ? override.amount : row.settlement,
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

/**
 * The Profit and Loss report splits one order's money in two: what Flipkart has paid and
 * what it still owes. It is the only report that says what is owed per order, so each side
 * becomes its own settlement row.
 */
function pandlSettlementRows(row: FlipkartRow, reportDate: string): Omit<SettlementRow, "part">[] {
  const rows: Omit<SettlementRow, "part">[] = [];
  if (row.settled !== 0 && row.neftId && row.paymentDay) {
    rows.push(toSettlementRow(row, "PANDL", reportDate, { paid: true, amount: row.settled }));
  }
  if (row.pending !== 0) {
    rows.push(toSettlementRow(row, "PANDL", reportDate, { paid: false, amount: row.pending }));
  }
  return rows;
}

/**
 * Which spelling of a row's SKU this business actually sells. The orders report writes
 * "SKU:ROOC_1" where the payment reports write "ROOC_1", so both are offered and whichever
 * matches a product wins. Preview and import must agree here, or a file the import would
 * accept gets refused before it is ever read.
 */
function resolveSku(options: string[], products: Map<string, { id: string }>) {
  const hit = options.find((s) => products.has(s.trim().toLowerCase()));
  return { sku: hit ?? options[0] ?? "", productId: hit ? products.get(hit.trim().toLowerCase())!.id : null };
}

/** The products of this business, by SKU in lower case. */
async function productsBySku() {
  const products = await prisma.product.findMany({ select: { id: true, sku: true } });
  return new Map(products.map((p) => [p.sku.trim().toLowerCase(), p]));
}

export async function previewFlipkartImport(buffer: Buffer, fileName: string): Promise<ImportPreviewResult & { flipkartReport: FlipkartReport }> {
  const found = await readFlipkartReport(buffer, fileName);
  if (!found) throw new BusinessError("This file is not a Flipkart orders, settlement or returns report.");
  const { report, table, workbook } = found;

  if (report === "RETURNS") return { flipkartReport: report, ...(await previewReturns(table, workbook)) };

  const errors: string[] = [];
  const products = await productsBySku();
  const identified = new Set<string>();
  const unknown = new Set<string>();
  const subOrders = new Set<string>();
  const previewRows: any[] = [];

  for (const row of dataRows(table, report)) {
    const problem = rowProblem(row);
    if (problem) {
      errors.push(`Row ${row.rowNumber}: ${problem}.`);
      continue;
    }
    subOrders.add(row.subOrderNo);
    const resolved = resolveSku(row.skuOptions, products);
    row.sku = resolved.sku;
    (resolved.productId ? identified : unknown).add(resolved.sku);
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

  await checkSkusBelongHere(Array.from(unknown), products.size, identified);
  const identifiedSkus = Array.from(identified);
  const unknownSkus = Array.from(unknown);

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
  const created = new Map<string, Prisma.ReturnRecordCreateManyInput>();
  let updated = 0;
  let waiting = 0;

  // An order has one return record, but a file can list several reverse shipments for it
  // (a pickup that failed, then another). Each row replaces the one before, so the last
  // row of an order item wins and the newest stage of its return is what is kept.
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
    const pending = created.get(order.id);
    if (pending) {
      // A second row for an order not yet written: replace what is about to be created.
      created.set(order.id, { ...pending, ...data });
    } else if (already) {
      await prisma.returnRecord.update({ where: { id: already.id }, data });
      updated++;
    } else {
      created.set(order.id, { orderId: order.id, subOrderNo: row.subOrderNo, inventoryRecoveryStatus: "Pending Inspection", ...data });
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
      status: already || pending ? "Updated" : "Success",
      message: `${data.returnType} recorded as ${row.returnStatus}.`,
    });
  }

  if (created.size) await prisma.returnRecord.createMany({ data: [...created.values()] });
  if (importRows.length) await prisma.importRow.createMany({ data: importRows });

  if (waiting) errors.push(`${waiting} returns are waiting for their orders to be imported.`);

  await prisma.importBatch.update({
    where: { id: batch.id },
    data: {
      totalRows,
      newOrders: created.size,
      updatedOrders: updated,
      duplicateRows: 0,
      status: created.size + updated === 0 ? "Failed" : "Completed",
      notes: errors.length ? `Completed with ${errors.length} notes.` : "Completed cleanly.",
    },
  });

  return {
    batchId: batch.id,
    fileName,
    totalRows,
    newOrders: created.size,
    updatedOrders: updated,
    duplicateRows: 0,
    unknownSkus: [],
    errors,
  };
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

  const productBySku = await productsBySku();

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

    if (report === "PANDL") settlementRows.push(...pandlSettlementRows(row, reportDate));
    else if (row.hasMoney) settlementRows.push(toSettlementRow(row, report, reportDate));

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

    const resolved = resolveSku(row.skuOptions, productBySku);
    row.sku = resolved.sku;
    if (!resolved.productId) unknownSkusSet.add(resolved.sku);

    parsedRows.push(toParsedRow(row, report, resolved.productId, !!resolved.productId));
  }

  refuseEmpty(parsedRows.length, errors);
  await checkSkusBelongHere(
    Array.from(unknownSkusSet),
    productBySku.size,
    new Set(parsedRows.filter((r) => r.productId).map((r) => r.supplierSku))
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
