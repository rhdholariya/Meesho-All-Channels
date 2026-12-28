import ExcelJS from "exceljs";
import JSZip from "jszip";
import { Readable } from "stream";
import { randomUUID } from "crypto";
import type { Prisma } from "@prisma/client";
import prisma, { type Transaction } from "@/lib/prisma";
import { safeNumber, roundToTwo } from "@/lib/utils";
import { indiaToday } from "@/lib/payout-status";
import { isMessage, isSubOrderNo, reportRowProblem } from "@/lib/validation";
import { BusinessError } from "@/services/business.service";
import { DUE, fullyPaid, isEarlierPayment, mergeSettlements, numberParts, paymentOf, reportDateOf, settlementDate, type SettlementRow } from "@/lib/settlements";

export interface ImportPreviewResult {
  sheetNames: string[];
  selectedSheet: string;
  totalRows: number;
  previewRows: any[];
  identifiedSkus: string[];
  unknownSkus: string[];
  existingSubOrdersCount: number;
  newSubOrdersCount: number;
  /** Rows that will not be saved, and why. */
  errors: string[];
}

export interface ImportExecutionResult {
  batchId: string;
  fileName: string;
  totalRows: number;
  newOrders: number;
  updatedOrders: number;
  duplicateRows: number;
  unknownSkus: string[];
  errors: string[];
}

/**
 * Extracts workbook from buffer, handling zip archives automatically.
 */
export async function getWorkbookFromBuffer(
  buffer: Buffer,
  filename: string
): Promise<{ workbook: ExcelJS.Workbook; extractedFileName: string }> {
  const workbook = new ExcelJS.Workbook();
  let extractedFileName = filename;

  if (filename.toLowerCase().endsWith(".zip")) {
    const zip = await JSZip.loadAsync(buffer);
    const excelFiles = Object.keys(zip.files).filter((name) =>
      name.toLowerCase().endsWith(".xlsx") ||
      name.toLowerCase().endsWith(".xls") ||
      name.toLowerCase().endsWith(".csv")
    );

    if (excelFiles.length === 0) {
      throw new Error("No Excel or CSV file found inside the uploaded ZIP archive.");
    }

    const firstExcelFile = excelFiles[0];
    extractedFileName = firstExcelFile;
    const excelData = await zip.files[firstExcelFile].async("nodebuffer");
    if (firstExcelFile.toLowerCase().endsWith(".csv")) {
      await workbook.csv.read(Readable.from(excelData));
    } else {
      await workbook.xlsx.load(excelData as any);
    }
  } else if (filename.toLowerCase().endsWith(".csv")) {
    await workbook.csv.read(Readable.from(buffer));
  } else {
    await workbook.xlsx.load(buffer as any);
  }

  return { workbook, extractedFileName };
}

/**
 * Parses dates from various formats (Excel serial number, ISO string, 'YYYY-MM-DD HH:mm:ss')
 */
function parseExcelDate(val: any): Date | null {
  if (!val) return null;
  if (val instanceof Date) return val;
  if (typeof val === "number") {
    // Excel date epoch offset
    return new Date((val - 25569) * 86400 * 1000);
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed || trimmed.toLowerCase() === "unscheduled" || trimmed.toLowerCase() === "n/a") {
      return null;
    }
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

/** Refuses a report with nothing to save, so it leaves no trace in the import history. */
export function refuseEmpty(savable: number, errors: string[]) {
  if (savable) return;
  throw new BusinessError(
    errors.length
      ? `None of the ${errors.length} rows in this file can be saved. ${errors[0]}`
      : "This report has no orders for its dates, so there is nothing to import."
  );
}

/**
 * Previews the Excel/ZIP file before importing
 */
export async function previewExcelImport(
  buffer: Buffer,
  filename: string
): Promise<ImportPreviewResult> {
  const { workbook } = await getWorkbookFromBuffer(buffer, filename);

  const sheetNames = workbook.worksheets.map((ws) => ws.name);
  const targetSheetName =
    sheetNames.find((n) => n.toLowerCase().includes("order") && n.toLowerCase().includes("payment")) ||
    sheetNames.find((n) => n.toLowerCase().includes("payment")) ||
    sheetNames[0];

  const worksheet = workbook.getWorksheet(targetSheetName);
  if (!worksheet) {
    throw new Error(`Sheet ${targetSheetName} could not be loaded.`);
  }

  // Detect header row dynamically
  let headerRowIndex = 2;
  let startDataRowIndex = 4;
  for (let r = 1; r <= Math.min(6, worksheet.rowCount); r++) {
    const rowValues = (worksheet.getRow(r).values as any[]) || [];
    const joined = rowValues.map((v) => String(v || "").toLowerCase()).join(" ");
    if (joined.includes("sub order") || joined.includes("sub-order")) {
      headerRowIndex = r;
      startDataRowIndex = r + 1;
      if (r === 2 && !joined.includes("customer state")) {
        startDataRowIndex = 4;
      }
      break;
    }
  }

  const headerRow = worksheet.getRow(headerRowIndex);
  const colMap = new Map<string, number>();
  headerRow.eachCell((cell, colNumber) => {
    colMap.set(String(cell.value || "").trim().toLowerCase(), colNumber);
  });

  const getCol = (names: string[], fallback: number): number => {
    for (const name of names) {
      const idx = colMap.get(name.toLowerCase());
      if (idx !== undefined) return idx;
    }
    return fallback;
  };

  const subOrderCol = getCol(["sub order no", "sub-order id", "sub order id"], 1);
  const orderDateCol = getCol(["order date"], 2);
  const productNameCol = getCol(["product name"], 4);
  const skuCol = getCol(["sku", "supplier sku", "seller sku"], 5);
  const catalogCol = getCol(["catalog id"], 6);
  const statusCol = getCol(["live order status", "reason for credit entry", "order status"], 8);
  const priceCol = getCol(["supplier listed price (incl. gst + commission)", "supplier listed price", "listing price"], 10);
  const qtyCol = getCol(["quantity", "qty"], 11);
  const paymentDateCol = getCol(["payment date"], 13);
  const settlementCol = getCol(["final settlement amount", "expected settlement amount"], 14);

  const previewRows: any[] = [];
  const foundSkus = new Set<string>();
  const foundSubOrders = new Set<string>();

  const errors: string[] = [];

  // Iterate rows starting from data rows
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber < startDataRowIndex) return;
    const subOrderNo = String(row.getCell(subOrderCol).value || "").trim();
    if (!subOrderNo || isMessage(subOrderNo)) return;
    const problem = reportRowProblem({
      subOrderNo,
      orderDate: parseExcelDate(row.getCell(orderDateCol).value),
      productName: row.getCell(productNameCol).value,
      sku: row.getCell(skuCol).value,
      status: row.getCell(statusCol).value,
      quantity: row.getCell(qtyCol).value,
      listingPrice: row.getCell(priceCol).value,
      settlement: row.getCell(settlementCol).value,
      paymentDate: row.getCell(paymentDateCol).value,
    });
    if (problem) {
      errors.push(`Row ${rowNumber}: ${problem}.`);
      return;
    }

    foundSubOrders.add(subOrderNo);
    const sku = String(row.getCell(skuCol).value || "").trim();
    if (sku) foundSkus.add(sku);

    if (previewRows.length < 10) {
      previewRows.push({
        rowNumber,
        subOrderNo,
        orderDate: row.getCell(orderDateCol).value,
        productName: row.getCell(productNameCol).value,
        sku,
        catalogId: row.getCell(catalogCol).value,
        liveOrderStatus: row.getCell(statusCol).value,
        listingPrice: row.getCell(priceCol).value,
        quantity: row.getCell(qtyCol).value,
        paymentDate: row.getCell(paymentDateCol).value,
        finalSettlement: row.getCell(settlementCol).value,
      });
    }
  });

  refuseEmpty(foundSubOrders.size, errors);

  // Check known SKUs in database
  const existingProducts = await prisma.product.findMany({
    where: { sku: { in: Array.from(foundSkus) } },
    select: { sku: true },
  });
  const existingSkuSet = new Set(existingProducts.map((p) => p.sku));

  const identifiedSkus: string[] = [];
  const unknownSkus: string[] = [];
  for (const s of Array.from(foundSkus)) {
    if (existingSkuSet.has(s)) {
      identifiedSkus.push(s);
    } else {
      unknownSkus.push(s);
    }
  }

  // Check existing sub-orders in database
  const existingOrders = await prisma.order.findMany({
    where: { subOrderNo: { in: Array.from(foundSubOrders) } },
    select: { subOrderNo: true },
  });
  const existingSubOrdersCount = existingOrders.length;
  const newSubOrdersCount = foundSubOrders.size - existingSubOrdersCount;

  return {
    sheetNames,
    selectedSheet: targetSheetName,
    totalRows: foundSubOrders.size,
    previewRows,
    identifiedSkus,
    unknownSkus,
    existingSubOrdersCount,
    newSubOrdersCount,
    errors,
  };
}

export interface ParsedRow {
  rowNumber: number;
  subOrderNo: string;
  orderDate: Date;
  dispatchDate: Date | null;
  productName: string;
  supplierSku: string;
  catalogId: string | null;
  orderSource: string;
  liveOrderStatus: string;
  productGst: number;
  listingPrice: number;
  quantity: number;
  transactionId: string | null;
  paymentDateStr: string;
  expectedSettlement: number;
  priceType: string;
  totalSaleAmount: number;
  totalSaleReturnAmount: number;
  fixedFee: number;
  warehousingFee: number;
  returnPremium: number;
  returnPremiumOfReturn: number;
  meeshoCommissionPercentage: number;
  meeshoCommission: number;
  meeshoGoldFee: number;
  meeshoMallFee: number;
  returnShippingCharge: number;
  shippingCharge: number;
  netOtherServiceCharges: number;
  gstOnNetOtherCharges: number;
  tcs: number;
  tds: number;
  compensation: number;
  claims: number;
  recovery: number;
  compensationReason: string | null;
  claimsReason: string | null;
  recoveryReason: string | null;
  matchedProduct: { purchasePrice: number } | undefined;
  productId: string | null;
  orderNotes: string | null;
  paymentStatus: string;
  returnStatus: string;
  /** False for a report that lists no money, such as Flipkart's orders report. */
  carriesMoney?: boolean;
  /** False for a report that says nothing about what became of the order. */
  knowsStatus?: boolean;
}

/** Rows written per transaction. Each transaction either fully applies or not at all. */
const IMPORT_CHUNK_SIZE = 100;

/**
 * Writes one chunk of parsed rows in a single transaction. Related data is read once
 * and inserts are grouped, so the number of queries does not grow with every new row.
 */
export async function writeImportChunk(rows: ParsedRow[], batchId: string, settlements: Map<string, SettlementRow[]>) {
  const subOrderNos = rows.map((r) => r.subOrderNo);
  const skus = Array.from(new Set(rows.map((r) => r.supplierSku)));

  return prisma.$transaction(async (tx) => {
    const existingOrders = await tx.order.findMany({ where: { subOrderNo: { in: subOrderNos } } });
    const orderBySub = new Map(existingOrders.map((o) => [o.subOrderNo, o]));
    const existingReturns = await tx.returnRecord.findMany({
      where: { orderId: { in: existingOrders.map((o) => o.id) } },
    });
    const returnByOrder = new Map(existingReturns.map((r) => [r.orderId, r]));
    const existingClaims = await tx.claimRecord.findMany({
      where: { subOrderNo: { in: subOrderNos } },
      select: { id: true, subOrderNo: true, orderId: true, ticketId: true, status: true, claimAmount: true, approvedAmount: true },
    });
    const claimedSubs = new Set(existingClaims.map((c) => c.subOrderNo));

    const newOrders: Prisma.OrderCreateManyInput[] = [];
    const timelines: Prisma.OrderTimelineCreateManyInput[] = [];
    const returns: Prisma.ReturnRecordCreateManyInput[] = [];
    const claimRecords: Prisma.ClaimRecordCreateManyInput[] = [];
    const importRows: Prisma.ImportRowCreateManyInput[] = [];
    let updated = 0;

    for (const parsed of rows) {
      const { rowNumber, subOrderNo, orderDate, dispatchDate, productName, supplierSku, catalogId, orderSource, liveOrderStatus, productGst, listingPrice, quantity, transactionId, paymentDateStr, expectedSettlement, priceType, totalSaleAmount, totalSaleReturnAmount, fixedFee, warehousingFee, returnPremium, returnPremiumOfReturn, meeshoCommissionPercentage, meeshoCommission, meeshoGoldFee, meeshoMallFee, returnShippingCharge, shippingCharge, netOtherServiceCharges, gstOnNetOtherCharges, tcs, tds, compensation, claims, recovery, compensationReason, claimsReason, recoveryReason, matchedProduct, productId, orderNotes, paymentStatus, returnStatus, carriesMoney, knowsStatus } = parsed;
      const existing = orderBySub.get(subOrderNo);
      const orderId = existing?.id ?? randomUUID();
      const existingReturn = returnByOrder.get(orderId);

      if (existing) {
        // Safe update: don't overwrite manual notes if set
        const updatedNotes = existing.notes ? existing.notes : orderNotes;

        // An older report adds its payment to the history, but must not undo a later one.
        const earlier = isEarlierPayment(existing, { transactionId, paymentDate: paymentDateStr });
        // Flipkart splits its reports: the orders one lists no money at all. Saving its
        // zeros would wipe a settlement an earlier payment report had already recorded,
        // so a row that carries no money only updates what it actually knows.
        const money = carriesMoney !== false
          ? {
              expectedSettlement,
              paymentDate: paymentDateStr,
              paymentStatus:
                existing.actualSettlement >= expectedSettlement && expectedSettlement > 0
                  ? "Received"
                  : existing.actualSettlement > 0
                  ? "Partially Received"
                  : paymentStatus,
              actualSettlement: existing.actualSettlement,
              transactionId: transactionId || existing.transactionId,
              priceType,
              totalSaleAmount,
              totalSaleReturnAmount,
              returnShippingCharge,
              shippingCharge,
              tcs,
              tds,
              compensation,
              claims,
              recovery,
              compensationReason,
              claimsReason,
              recoveryReason,
            }
          : {};

        // A report that says only "returned" cannot tell a courier return from a customer
        // one. When the order already knows which it was, that stands: otherwise a courier
        // return would be relabelled a customer return and counted as both.
        const knownReturn = (existing.returnStatus ?? "None") !== "None" ? existing.returnStatus : null;
        const agreedStatus =
          // A settlement report lists money, not outcomes. Its stand-in "Shipped" must not
          // overwrite a Delivered this app already knows, or delivered orders quietly become
          // in-transit ones and their profit is discounted for a risk that has passed.
          knowsStatus === false
            ? existing.liveOrderStatus
            : knownReturn && /return|rto/i.test(liveOrderStatus) && liveOrderStatus !== knownReturn
            ? knownReturn
            : liveOrderStatus;

        if (!earlier) await tx.order.update({
          where: { id: existing.id },
          data: {
            liveOrderStatus: agreedStatus,
            ...money,
            // The orders report is the only one that knows these, so it always fills them in.
            ...(dispatchDate && { dispatchDate }),
            ...(productName && { productName }),
            ...(catalogId && { catalogId }),
            notes: updatedNotes,
            // An order that has now come back. A status already set is never replaced.
            ...(returnStatus !== "None" && (existing.returnStatus ?? "None") === "None" && {
              returnStatus,
              ...(existing.inventoryRecoveryStatus === "Not Applicable" && { inventoryRecoveryStatus: "Pending Inspection" }),
            }),
            importBatchId: batchId,
          },
        });
        if (!earlier) timelines.push({
          orderId,
          subOrderNo,
          eventType: "Payment Scheduled",
          title: "Order Updated via Import",
          description: `Updated status to ${liveOrderStatus}, expected settlement: ₹${expectedSettlement} (${paymentDateStr})`,
        });
        updated++;
      } else {
        newOrders.push({
          id: orderId,
          subOrderNo,
          orderDate,
          dispatchDate,
          productName,
          supplierSku,
          productId,
          catalogId,
          orderSource,
          liveOrderStatus,
          productGst,
          listingPrice,
          quantity,
          transactionId,
          paymentDate: paymentDateStr,
          paymentStatus,
          expectedSettlement,
          actualSettlement: 0,
          priceType,
          totalSaleAmount,
          totalSaleReturnAmount,
          fixedFee,
          warehousingFee,
          returnPremium,
          returnPremiumOfReturn,
          meeshoCommissionPercentage,
          meeshoCommission,
          meeshoGoldFee,
          meeshoMallFee,
          returnShippingCharge,
          shippingCharge,
          netOtherServiceCharges,
          gstOnNetOtherCharges,
          tcs,
          tds,
          compensation,
          claims,
          recovery,
          compensationReason,
          claimsReason,
          recoveryReason,
          returnStatus,
          inventoryRecoveryStatus: returnStatus !== "None" ? "Pending Inspection" : "Not Applicable",
          importBatchId: batchId,
          notes: orderNotes,
        });
        timelines.push({
          orderId,
          subOrderNo,
          eventType: "Order Created",
          title: "Order Created from Report",
          description: `Order for ${quantity}x ${supplierSku} recorded with status ${liveOrderStatus}`,
        });

      }

      if (returnStatus !== "None") {
        if (existingReturn) {
          await tx.returnRecord.update({
            where: { id: existingReturn.id },
            data: {
              returnType: returnStatus,
              returnShippingFee:
                returnShippingCharge > 0 ? returnShippingCharge : existingReturn.returnShippingFee,
            },
          });
        } else {
          returns.push({
            orderId,
            subOrderNo,
            returnType: returnStatus,
            returnStatus: "Return Initiated",
            returnReason:
              claimsReason || (existing ? "Reported in return/payment sheet" : "Reported in payment sheet"),
            returnShippingFee: returnShippingCharge,
            inventoryRecoveryStatus: "Pending Inspection",
          });
        }
      }

      // Record ClaimRecord if claims amount or claimsReason is present
      const hasClaim =
        claims > 0 || (claimsReason && claimsReason.toLowerCase() !== "na" && claimsReason.trim() !== "");
      if (hasClaim && !claimedSubs.has(subOrderNo)) {
        claimRecords.push({
          orderId,
          subOrderNo,
          sku: supplierSku,
          claimType: claimsReason || "Settlement Claim",
          claimAmount: claims,
          approvedAmount: claims,
          claimReference: `CLM-${Date.now().toString().slice(-6)}`,
          status: "Approved",
          notes: `Auto-recorded from settlement report: ${claimsReason || "Claim Payout"}`,
        });
      }

      importRows.push({
        batchId,
        rowNumber,
        subOrderNo,
        sku: supplierSku,
        status: existing ? "Updated" : orderNotes ? "Mapping Required" : "Success",
        message: existing
          ? "Existing order updated with latest settlement and status."
          : orderNotes
          ? "New order created; SKU mapping required."
          : "New order created successfully.",
      });
    }

    await tx.order.createMany({ data: newOrders });
    await tx.orderTimeline.createMany({ data: timelines });
    await tx.returnRecord.createMany({ data: returns });
    await tx.claimRecord.createMany({ data: claimRecords });

    // Claims from support tickets: link the ones that were waiting for their order, and record the payout
    for (const c of existingClaims) {
      const row = rows.find((r) => r.subOrderNo === c.subOrderNo)!;
      const orderId = orderBySub.get(c.subOrderNo)?.id ?? newOrders.find((o) => o.subOrderNo === c.subOrderNo)?.id;
      const linkTo = c.orderId ? undefined : orderId;
      const onlyClaim = existingClaims.filter((x) => x.subOrderNo === c.subOrderNo).length === 1;
      const payout = c.ticketId && onlyClaim && row.claims > 0 && c.approvedAmount === 0 && c.status !== "Paid" ? row.claims : 0;
      if (!linkTo && !payout) continue;
      const status = payout ? (c.status === "Under Review" ? "Partially Approved" : c.status) : c.status;
      await tx.claimRecord.update({
        where: { id: c.id },
        data: {
          ...(linkTo && { orderId: linkTo }),
          ...(payout && { approvedAmount: payout, claimAmount: c.claimAmount || payout, status }),
        },
      });
      if (orderId) {
        await tx.order.update({ where: { id: orderId }, data: { claimStatus: status } });
        await tx.returnRecord.updateMany({ where: { orderId }, data: { claimStatus: status, claimRequired: true } });
      }
    }
    await tx.importRow.createMany({ data: importRows });
    await writeSettlements(tx, subOrderNos, settlements);
    await markReceived(tx, subOrderNos);

    return { created: newOrders.length, updated };
  });
}

/** Keeps every payment of these sub orders. Uploading the same report again changes nothing. */
async function writeSettlements(tx: Transaction, subOrderNos: string[], settlements: Map<string, SettlementRow[]>) {
  if (!settlements.size) return;
  const stored = await tx.orderSettlement.findMany({ where: { subOrderNo: { in: subOrderNos } } });
  const clear: string[] = [];
  const save: SettlementRow[] = [];
  for (const subOrderNo of subOrderNos) {
    const result = mergeSettlements(stored.filter((s) => s.subOrderNo === subOrderNo), settlements.get(subOrderNo) ?? []);
    if (result.clearDue) clear.push(subOrderNo);
    save.push(...result.save);
  }
  if (clear.length) await tx.orderSettlement.deleteMany({ where: { subOrderNo: { in: clear }, payKey: DUE } });

  const known = new Map(stored.filter((s) => s.paid).map((s) => [`${s.subOrderNo}|${s.payKey}|${s.part}`, s]));
  const fresh = save.filter((row) => !known.has(`${row.subOrderNo}|${row.payKey}|${row.part}`));
  if (fresh.length) await tx.orderSettlement.createMany({ data: fresh });
  for (const row of save) {
    const old = known.get(`${row.subOrderNo}|${row.payKey}|${row.part}`);
    if (old && (old.amount !== row.amount || old.orderStatus !== row.orderStatus) && row.reportDate >= old.reportDate) {
      await tx.orderSettlement.update({ where: { id: old.id }, data: row });
    }
  }
}

/** Marks orders as received once Meesho has paid them and owes nothing more. Manual reconciliation statuses are left alone. */
async function markReceived(tx: Transaction, subOrderNos: string[]) {
  const rows = await tx.orderSettlement.findMany({
    where: { subOrderNo: { in: subOrderNos } },
    select: { subOrderNo: true, paid: true },
  });
  await tx.order.updateMany({
    where: { subOrderNo: { in: fullyPaid(rows) }, paymentStatus: { in: ["Pending", "Scheduled"] } },
    data: { paymentStatus: "Received" },
  });
}

/**
 * Executes the full Excel Import with atomic duplicate handling
 */
export async function executeExcelImport(
  buffer: Buffer,
  filename: string,
  options?: { selectedSheet?: string; notes?: string }
): Promise<ImportExecutionResult> {
  const { workbook, extractedFileName } = await getWorkbookFromBuffer(buffer, filename);

  const sheetNames = workbook.worksheets.map((ws) => ws.name);
  const targetSheetName =
    options?.selectedSheet ||
    sheetNames.find((n) => n.toLowerCase().includes("order") && n.toLowerCase().includes("payment")) ||
    sheetNames[0];

  const worksheet = workbook.getWorksheet(targetSheetName);
  if (!worksheet) {
    throw new Error(`Sheet ${targetSheetName} not found.`);
  }

  // Saved further down, once the file is known to have orders
  const batch = { id: randomUUID() };

  // Pre-load all products to quickly match SKUs
  const allProducts = await prisma.product.findMany();
  const productMap = new Map<string, typeof allProducts[0]>();
  for (const p of allProducts) {
    productMap.set(p.sku.trim().toLowerCase(), p);
  }

  let totalRows = 0;
  let newOrders = 0;
  let updatedOrders = 0;
  let duplicateRows = 0;
  const unknownSkusSet = new Set<string>();
  const errors: string[] = [];
  const processedInThisFile = new Set<string>();
  const recordRowError = (rowNumber: number, subOrderNo: string, err: any) => {
    const message = err?.message || "Failed to process row.";
    errors.push(isSubOrderNo(subOrderNo) ? `Row ${rowNumber} (${subOrderNo}): ${message}` : `Row ${rowNumber}: ${message}`);
    extraRows.push({ batchId: batch.id, rowNumber, subOrderNo: isSubOrderNo(subOrderNo) ? subOrderNo : null, status: "Error", message });
  };

  // Detect header row dynamically
  let headerRowIndex = 2;
  let startDataRowIndex = 4;
  for (let r = 1; r <= Math.min(6, worksheet.rowCount); r++) {
    const rowValues = (worksheet.getRow(r).values as any[]) || [];
    const joined = rowValues.map((v) => String(v || "").toLowerCase()).join(" ");
    if (joined.includes("sub order") || joined.includes("sub-order")) {
      headerRowIndex = r;
      startDataRowIndex = r + 1;
      if (r === 2 && !joined.includes("customer state")) {
        startDataRowIndex = 4;
      }
      break;
    }
  }

  const headerRow = worksheet.getRow(headerRowIndex);
  const colMap = new Map<string, number>();
  headerRow.eachCell((cell, colNumber) => {
    colMap.set(String(cell.value || "").trim().toLowerCase(), colNumber);
  });

  const getCol = (names: string[], fallback: number): number => {
    for (const name of names) {
      const idx = colMap.get(name.toLowerCase());
      if (idx !== undefined) return idx;
    }
    return fallback;
  };

  const subOrderCol = getCol(["sub order no", "sub-order id", "sub order id"], 1);
  const orderDateCol = getCol(["order date"], 2);
  const dispatchDateCol = getCol(["dispatch date"], 3);
  const productNameCol = getCol(["product name"], 4);
  const skuCol = getCol(["sku", "supplier sku", "seller sku"], 5);
  const catalogCol = getCol(["catalog id"], 6);
  const sourceCol = getCol(["order source"], 7);
  const statusCol = getCol(["live order status", "reason for credit entry", "order status"], 8);
  const gstCol = getCol(["gst %", "product gst %"], 9);
  const priceCol = getCol(["supplier listed price (incl. gst + commission)", "supplier listed price", "listing price"], 10);
  const qtyCol = getCol(["quantity", "qty"], 11);
  const transIdCol = getCol(["transaction id", "packet id"], 12);
  const paymentDateCol = getCol(["payment date"], 13);
  const settlementCol = getCol(["final settlement amount", "expected settlement amount"], 14);
  const priceTypeCol = getCol(["price type"], 15);
  const reasonCol = getCol(["reason for credit entry"], 0);

  const parsedRows: ParsedRow[] = [];
  const settlementRows: Omit<SettlementRow, "part">[] = [];
  const hasSettlements = colMap.has("final settlement amount");
  const reportDate = reportDateOf(extractedFileName, indiaToday());
  const extraRows: Prisma.ImportRowCreateManyInput[] = [];

  // Loop through rows
  for (let rowNumber = startDataRowIndex; rowNumber <= worksheet.rowCount; rowNumber++) {
    const row = worksheet.getRow(rowNumber);
    const subOrderNo = String(row.getCell(subOrderCol).value || "").trim();
    if (!subOrderNo || isMessage(subOrderNo)) continue;

    totalRows++;

    const problem = reportRowProblem({
      subOrderNo,
      orderDate: parseExcelDate(row.getCell(orderDateCol).value),
      productName: row.getCell(productNameCol).value,
      sku: row.getCell(skuCol).value,
      status: row.getCell(statusCol).value,
      quantity: row.getCell(qtyCol).value,
      listingPrice: row.getCell(priceCol).value,
      settlement: row.getCell(settlementCol).value,
      paymentDate: row.getCell(paymentDateCol).value,
    });
    if (problem) {
      recordRowError(rowNumber, subOrderNo, new Error(problem + "."));
      continue;
    }

    if (hasSettlements) {
      const amountAt = (column: number) => roundToTwo(safeNumber(row.getCell(column).value, 0.0));
      const paymentDate = settlementDate(row.getCell(paymentDateCol).value);
      const transfer = row.getCell(transIdCol).value;
      settlementRows.push({
        subOrderNo,
        ...paymentOf(transfer ? String(transfer) : null, paymentDate, extractedFileName),
        paymentDate,
        amount: amountAt(settlementCol),
        orderStatus: String(row.getCell(statusCol).value || "").trim(),
        saleAmount: amountAt(16),
        saleReturnAmount: amountAt(17),
        shippingCharge: amountAt(30),
        returnShippingCharge: amountAt(28),
        tax: roundToTwo(amountAt(35) + amountAt(37)),
        claims: roundToTwo(amountAt(38) + amountAt(39) + amountAt(40)),
        reportDate,
      });
    }

    // Intra-file duplicate check
    if (processedInThisFile.has(subOrderNo)) {
      duplicateRows++;
      extraRows.push({
        batchId: batch.id,
        rowNumber,
        subOrderNo,
        status: "Duplicate",
        message: "Sub Order ID repeated in the same file; order kept from its first row, payment saved.",
      });
      continue;
    }
    processedInThisFile.add(subOrderNo);

    try {
      const orderDateRaw = row.getCell(orderDateCol).value;
      const orderDate = parseExcelDate(orderDateRaw)!; // checked above
      const dispatchDate = parseExcelDate(row.getCell(dispatchDateCol).value);

      const productName = String(row.getCell(productNameCol).value).trim();
      const supplierSku = String(row.getCell(skuCol).value).trim();
      const catalogId = row.getCell(catalogCol).value ? String(row.getCell(catalogCol).value).trim() : null;
      const orderSource = row.getCell(sourceCol).value ? String(row.getCell(sourceCol).value).trim() : "Organic";
      
      const creditReason = reasonCol > 0 ? String(row.getCell(reasonCol).value || "").trim().toUpperCase() : "";
      let liveOrderStatus = String(row.getCell(statusCol).value || "Shipped").trim();
      if (creditReason === "DELIVERED") liveOrderStatus = "Delivered";
      else if (creditReason === "RETURN") liveOrderStatus = "Customer Return";
      else if (creditReason === "RTO") liveOrderStatus = "Courier RTO";

      const productGst = safeNumber(row.getCell(gstCol).value, 5.0);
      const listingPrice = safeNumber(row.getCell(priceCol).value, 0.0);
      const quantity = Math.max(1, Math.floor(safeNumber(row.getCell(qtyCol).value, 1)));
      const transactionId = row.getCell(transIdCol).value ? String(row.getCell(transIdCol).value).trim() : null;
      
      const paymentDateRaw = row.getCell(paymentDateCol).value;
      const paymentDateStr = settlementDate(paymentDateRaw) ?? "unscheduled";
      let expectedSettlement = roundToTwo(safeNumber(row.getCell(settlementCol).value, 0.0));
      if (expectedSettlement === 0 && listingPrice > 0 && reasonCol > 0) {
        // Pure orders CSV without settlement breakdown: default expected settlement to ~85% of listing price
        expectedSettlement = roundToTwo(listingPrice * 0.85 * quantity);
      }
      const priceType = row.getCell(priceTypeCol).value ? String(row.getCell(priceTypeCol).value).trim() : "BASIC";

      const totalSaleAmount = safeNumber(row.getCell(16).value, 0.0);
      const totalSaleReturnAmount = safeNumber(row.getCell(17).value, 0.0);
      const fixedFee = safeNumber(row.getCell(18).value, 0.0);
      const warehousingFee = safeNumber(row.getCell(19).value, 0.0);
      const returnPremium = safeNumber(row.getCell(20).value, 0.0);
      const returnPremiumOfReturn = safeNumber(row.getCell(21).value, 0.0);
      const meeshoCommissionPercentage = safeNumber(row.getCell(22).value, 0.0);
      const meeshoCommission = safeNumber(row.getCell(23).value, 0.0);
      const meeshoGoldFee = safeNumber(row.getCell(24).value, 0.0);
      const meeshoMallFee = safeNumber(row.getCell(25).value, 0.0);
      const returnShippingCharge = safeNumber(row.getCell(28).value, 0.0);
      const shippingCharge = safeNumber(row.getCell(30).value, 0.0);
      const netOtherServiceCharges = safeNumber(row.getCell(33).value, 0.0);
      const gstOnNetOtherCharges = safeNumber(row.getCell(34).value, 0.0);
      const tcs = safeNumber(row.getCell(35).value, 0.0);
      const tds = safeNumber(row.getCell(37).value, 0.0);
      const compensation = safeNumber(row.getCell(38).value, 0.0);
      const claims = safeNumber(row.getCell(39).value, 0.0);
      const recovery = safeNumber(row.getCell(40).value, 0.0);
      const compensationReason = row.getCell(41).value ? String(row.getCell(41).value).trim() : null;
      const claimsReason = row.getCell(42).value ? String(row.getCell(42).value).trim() : null;
      const recoveryReason = row.getCell(43).value ? String(row.getCell(43).value).trim() : null;

      // Match product
      const matchedProduct = productMap.get(supplierSku.toLowerCase());
      let productId: string | null = null;
      let orderNotes: string | null = null;

      if (matchedProduct) {
        productId = matchedProduct.id;
      } else {
        unknownSkusSet.add(supplierSku);
        orderNotes = "SKU Mapping Required";
      }

      // Determine payment status
      let paymentStatus = "Pending";
      if (paymentDateStr.toLowerCase() === "unscheduled" || !paymentDateStr) {
        paymentStatus = "Pending";
      } else {
        paymentStatus = "Scheduled";
      }

      // Check return indicator
      let returnStatus = "None";
      if (liveOrderStatus.toLowerCase().includes("return")) {
        returnStatus = "Customer Return";
      } else if (liveOrderStatus.toLowerCase().includes("rto")) {
        returnStatus = "Courier RTO";
      } else if (returnShippingCharge > 0 || totalSaleReturnAmount > 0) {
        returnStatus = "Customer Return";
      }

      parsedRows.push({ rowNumber, subOrderNo, orderDate, dispatchDate, productName, supplierSku, catalogId, orderSource, liveOrderStatus, productGst, listingPrice, quantity, transactionId, paymentDateStr, expectedSettlement, priceType, totalSaleAmount, totalSaleReturnAmount, fixedFee, warehousingFee, returnPremium, returnPremiumOfReturn, meeshoCommissionPercentage, meeshoCommission, meeshoGoldFee, meeshoMallFee, returnShippingCharge, shippingCharge, netOtherServiceCharges, gstOnNetOtherCharges, tcs, tds, compensation, claims, recovery, compensationReason, claimsReason, recoveryReason, matchedProduct, productId, orderNotes, paymentStatus, returnStatus });
    } catch (rowErr: any) {
      recordRowError(rowNumber, subOrderNo, rowErr);
    }
  }

  refuseEmpty(parsedRows.length, errors);
  await prisma.importBatch.create({
    data: {
      id: batch.id,
      fileName: extractedFileName,
      fileType: filename.toLowerCase().endsWith(".zip") ? "ZIP" : "EXCEL",
      fileSize: buffer.length,
      status: "Processing",
      notes: options?.notes,
    },
  });

  const settlements = new Map<string, SettlementRow[]>();
  for (const row of numberParts(settlementRows)) settlements.set(row.subOrderNo, [...(settlements.get(row.subOrderNo) ?? []), row]);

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
          recordRowError(row.rowNumber, row.subOrderNo, rowErr);
        }
      }
    }
  }
  await prisma.importRow.createMany({ data: extraRows });

  const unknownSkus = Array.from(unknownSkusSet);

  // Update batch summary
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

export async function getImportHistory(limit = 20) {
  return await prisma.importBatch.findMany({
    orderBy: { importedAt: "desc" },
    take: limit,
    include: {
      _count: {
        select: { orders: true, rows: true },
      },
    },
  });
}
