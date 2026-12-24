import prisma from "@/lib/prisma";
import { stableOrderBy } from "@/lib/order-by";
import { roundToTwo } from "@/lib/utils";
import { parseStatementDate } from "@/lib/validation";
import { getOrderMoney } from "./payout.service";

export interface RecordPaymentInput {
  orderId?: string;
  subOrderNo?: string;
  amount: number;
  paymentDate?: Date;
  paymentMode?: string;
  referenceNo?: string;
  notes?: string;
  createdBy?: string;
}

export interface CombinedPaymentAllocation {
  referenceNo: string;
  totalAmount: number;
  paymentDate?: Date;
  paymentMode?: string;
  notes?: string;
  allocations: Array<{
    subOrderNo: string;
    amount: number;
  }>;
}

export interface BankStatementTransaction {
  date: string | Date;
  narration: string;
  referenceNo?: string;
  creditAmount: number;
  debitAmount?: number;
}

export interface PaymentFilterOptions {
  status?: string; // ALL, Pending, Received, Scheduled, Partially Received, Needs Reconciliation
  reconciliationStatus?: string;
  search?: string;
  sku?: string;
  categoryId?: string;
  startDate?: string | Date;
  endDate?: string | Date;
  limit?: number;
  offset?: number;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
}

/**
 * Helper to build Prisma where filter for payments queries
 */
function buildPaymentWhere(filters?: PaymentFilterOptions) {
  const where: any = {};

  if (filters?.status && filters.status !== "ALL") {
    if (filters.status === "Needs Reconciliation" || filters.status === "Reconciliation Required") {
      where.paymentStatus = { in: ["Needs Reconciliation", "Reconciliation Required"] };
    } else {
      where.paymentStatus = filters.status;
    }
  }

  if (filters?.reconciliationStatus && filters.reconciliationStatus !== "ALL") {
    if (filters.reconciliationStatus === "Reconciled") {
      where.actualSettlement = { gt: 0 };
    } else if (filters.reconciliationStatus === "Unreconciled") {
      where.actualSettlement = 0;
    } else if (filters.reconciliationStatus === "Difference") {
      where.AND = [
        { expectedSettlement: { gt: 0 } },
        { actualSettlement: 0 },
      ];
    }
  }

  if (filters?.sku && filters.sku !== "ALL") {
    where.supplierSku = filters.sku;
  }

  if (filters?.categoryId && filters.categoryId !== "ALL") {
    where.product = { categoryId: filters.categoryId };
  }

  // Date range filter applied to orderDate
  if (filters?.startDate || filters?.endDate) {
    where.orderDate = {};
    if (filters.startDate) {
      where.orderDate.gte =
        typeof filters.startDate === "string"
          ? new Date(filters.startDate + "T00:00:00.000Z")
          : filters.startDate;
    }
    if (filters.endDate) {
      where.orderDate.lte =
        typeof filters.endDate === "string"
          ? new Date(filters.endDate + "T23:59:59.999Z")
          : filters.endDate;
    }
  }

  // Multi-field search
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim();
    where.OR = [
      { subOrderNo: { contains: q, mode: "insensitive" } },
      { supplierSku: { contains: q, mode: "insensitive" } },
      { transactionId: { contains: q, mode: "insensitive" } },
      { productName: { contains: q, mode: "insensitive" } },
      { courierName: { contains: q, mode: "insensitive" } },
      { payments: { some: { referenceNo: { contains: q, mode: "insensitive" } } } },
    ];
  }

  return where;
}

/**
 * Returns dynamic summary of payments: Expected, Actual Received (verified bank credits), Pending, and Difference
 * Dynamically updates based on active filters
 */
export async function getPaymentSummary(filters?: PaymentFilterOptions) {
  const where = buildPaymentWhere(filters);

  const orders = await prisma.order.findMany({
    where,
    select: {
      subOrderNo: true,
      expectedSettlement: true,
      actualSettlement: true,
      paymentStatus: true,
    },
  });
  const moneyOf = await getOrderMoney();

  let totalExpected = 0;
  let totalReceived = 0;
  let receivedCount = 0;
  let pendingCount = 0;
  let scheduledCount = 0;
  let partialCount = 0;
  let needsReconCount = 0;

  for (const o of orders) {
    const money = moneyOf(o);
    totalExpected += money.expected;
    totalReceived += money.received;

    if (o.paymentStatus === "Received") receivedCount++;
    else if (o.paymentStatus === "Pending") pendingCount++;
    else if (o.paymentStatus === "Scheduled") scheduledCount++;
    else if (o.paymentStatus === "Partially Received") partialCount++;
    else if (o.paymentStatus === "Needs Reconciliation" || o.paymentStatus === "Reconciliation Required") {
      needsReconCount++;
    }
  }

  totalExpected = roundToTwo(totalExpected);
  totalReceived = roundToTwo(totalReceived);
  const totalPending = roundToTwo(Math.max(0, totalExpected - totalReceived));
  const settlementDifference = roundToTwo(totalExpected - totalReceived);

  return {
    totalExpected,
    totalReceived,
    totalPending,
    settlementDifference,
    totalOrders: orders.length,
    counts: {
      received: receivedCount,
      pending: pendingCount,
      scheduled: scheduledCount,
      partiallyReceived: partialCount,
      needsReconciliation: needsReconCount,
    },
  };
}

/**
 * Paginated and filtered payment list with product pricing, total padtar, and net profit
 */
export async function getPaymentList(options?: PaymentFilterOptions) {
  const where = buildPaymentWhere(options);

  const limit = options?.limit || 25;
  const offset = options?.offset || 0;
  const sortBy = options?.sortBy || "orderDate";
  const sortOrder = options?.sortOrder || "desc";

  const [total, orders, distinctSkus, categories] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      select: {
        id: true,
        subOrderNo: true,
        orderDate: true,
        supplierSku: true,
        productName: true,
        quantity: true,
        courierName: true,
        expectedSettlement: true,
        actualSettlement: true,
        paymentDate: true,
        paymentStatus: true,
        transactionId: true,
        liveOrderStatus: true,
        returnStatus: true,
        product: {
          select: {
            purchasePrice: true,
            packingCharge: true,
            shippingLabelCharge: true,
            petrolTransportCharge: true,
            otherCharge: true,
            category: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
        payments: {
          orderBy: { paymentDate: "desc" },
          take: 3,
        },
      },
      orderBy: stableOrderBy("Order", sortBy, sortOrder),
      take: limit,
      skip: offset,
    }),
    prisma.order.findMany({
      select: { supplierSku: true },
      distinct: ["supplierSku"],
      where: { supplierSku: { not: "" } },
    }),
    prisma.productCategory.findMany({
      select: { id: true, name: true },
    }),
  ]);

  const availableSkus = distinctSkus.map((s: { supplierSku: string }) => s.supplierSku).filter(Boolean) as string[];

  const moneyOf = await getOrderMoney(orders.map((o) => o.subOrderNo));
  const formatted = orders.map((o: any) => {
    const p = o.product;
    const baseUnitPadtar = p
      ? p.purchasePrice +
        p.packingCharge +
        p.shippingLabelCharge +
        p.petrolTransportCharge +
        p.otherCharge
      : 0;

    const totalPadtar = roundToTwo(baseUnitPadtar * (o.quantity || 1));
    const money = moneyOf(o);
    const expectedSettlement = roundToTwo(o.expectedSettlement);
    const actualBankReceived = roundToTwo(money.received);

    // Net Profit = Expected Settlement - Total Padtar
    const netProfit = roundToTwo(expectedSettlement - totalPadtar);
    const difference = roundToTwo(money.due);

    const latestPayment = o.payments?.[0] || null;

    return {
      id: o.id,
      subOrderNo: o.subOrderNo,
      orderDate: o.orderDate,
      supplierSku: o.supplierSku,
      productName: o.productName,
      quantity: o.quantity || 1,
      courierName: o.courierName,
      expectedSettlement,
      totalPadtar,
      actualBankReceived,
      netProfit,
      settlementDifference: difference,
      paymentDate: o.paymentDate,
      paymentStatus: o.paymentStatus,
      transactionId: o.transactionId,
      liveOrderStatus: o.liveOrderStatus,
      returnStatus: o.returnStatus,
      latestPayment,
      paymentsCount: o.payments.length,
    };
  });

  const totalPages = Math.ceil(total / limit) || 1;
  const page = Math.floor(offset / limit) + 1;

  return {
    total,
    page,
    limit,
    totalPages,
    orders: formatted,
    availableSkus,
    availableCategories: categories,
  };
}

/**
 * Fetch detailed payment reconciliation information for slide-over drawer
 */
export async function getPaymentDetails(subOrderNoOrId: string) {
  const order = await prisma.order.findFirst({
    where: {
      OR: [{ id: subOrderNoOrId }, { subOrderNo: subOrderNoOrId }],
    },
    include: {
      product: {
        include: {
          category: true,
        },
      },
      payments: {
        orderBy: { paymentDate: "desc" },
      },
      timeline: {
        orderBy: { timestamp: "asc" },
      },
    },
  });

  if (!order) return null;

  const p = order.product;
  const baseCost = p
    ? p.purchasePrice +
      p.packingCharge +
      p.shippingLabelCharge +
      p.petrolTransportCharge +
      p.otherCharge
    : 0;

  const totalPadtar = roundToTwo(baseCost * order.quantity);
  const expectedSettlement = roundToTwo(order.expectedSettlement);
  const money = (await getOrderMoney([order.subOrderNo]))(order);
  const actualBankReceived = roundToTwo(money.received);
  const netProfit = roundToTwo(expectedSettlement - totalPadtar);
  const differenceAmount = roundToTwo(money.due);

  // Determine diagnosis explanation
  let diagnosis = "";
  if (order.paymentStatus === "Received") {
    const latest = order.payments[0];
    diagnosis = !latest ? `Meesho reports ₹${actualBankReceived} paid${order.transactionId && order.transactionId !== "NA" ? ` under NEFT ID ${order.transactionId}` : ""}. No bank statement entry has been matched yet.` : `Settlement of ${expectedSettlement > 0 ? "₹" + expectedSettlement : "₹0.00"} is fully received and reconciled in bank account via ${latest?.paymentMode || "Bank Transfer"} (Ref: ${latest?.referenceNo || order.transactionId || "Verified"}).`;
  } else if (order.paymentStatus === "Scheduled") {
    diagnosis = `Payout of ₹${expectedSettlement} is scheduled by Meesho for payout date ${order.paymentDate || "upcoming"}. Bank credit is awaiting disbursement.`;
  } else if (order.paymentStatus === "Partially Received") {
    diagnosis = `Partial bank credit of ₹${actualBankReceived} received against expected payout ₹${expectedSettlement}. Outstanding pending balance: ₹${differenceAmount}.`;
  } else if (order.paymentStatus === "Needs Reconciliation" || order.paymentStatus === "Reconciliation Required") {
    diagnosis = `Discrepancy detected: Expected ₹${expectedSettlement} vs Actual Received ₹${actualBankReceived} (Difference: ₹${differenceAmount}). Manual verification recommended.`;
  } else {
    diagnosis = `Order was dispatched; settlement payout is unscheduled in Meesho portal and awaiting inclusion in the next payment cycle.`;
  }

  return {
    order: {
      id: order.id,
      subOrderNo: order.subOrderNo,
      orderDate: order.orderDate,
      dispatchDate: order.dispatchDate,
      supplierSku: order.supplierSku,
      productName: order.productName,
      quantity: order.quantity,
      listingPrice: order.listingPrice,
      liveOrderStatus: order.liveOrderStatus,
      returnStatus: order.returnStatus,
      courierName: order.courierName,
      categoryName: p?.category?.name || "General",
    },
    financials: {
      expectedSettlement,
      actualBankReceived,
      purchasePrice: p?.purchasePrice || 0,
      packingCharge: p?.packingCharge || 0,
      shippingLabelCharge: p?.shippingLabelCharge || 0,
      petrolTransportCharge: p?.petrolTransportCharge || 0,
      otherCharge: p?.otherCharge || 0,
      totalPadtar,
      netProfit,
      differenceAmount,
      totalSaleAmount: order.totalSaleAmount,
      totalSaleReturnAmount: order.totalSaleReturnAmount,
      returnShippingCharge: order.returnShippingCharge,
      meeshoCommission: order.meeshoCommission,
      tcs: order.tcs,
      tds: order.tds,
    },
    reconciliation: {
      paymentStatus: order.paymentStatus,
      paymentDate: order.paymentDate,
      transactionId: order.transactionId || "N/A",
      bankReference: order.payments[0]?.referenceNo || order.transactionId || "N/A",
      settlementReference: order.transactionId || order.subOrderNo,
      diagnosis,
    },
    paymentsList: order.payments,
    timeline: order.timeline,
  };
}

/**
 * Record a single bank receipt against an order with duplicate check and audit trail
 */
export async function recordBankPayment(input: RecordPaymentInput) {
  const order = await prisma.order.findFirst({
    where: input.orderId
      ? { id: input.orderId }
      : { subOrderNo: input.subOrderNo },
    include: { payments: true },
  });

  if (!order) {
    throw new Error("Order not found");
  }

  const paymentAmount = roundToTwo(input.amount);
  if (paymentAmount <= 0) {
    throw new Error("Payment amount must be greater than zero");
  }

  // Prevent duplicate payment entry with identical reference number
  if (input.referenceNo) {
    const existingTx = order.payments.find(
      (p) => p.referenceNo && p.referenceNo.toLowerCase() === input.referenceNo?.trim().toLowerCase()
    );
    if (existingTx) {
      throw new Error(`Payment with reference number "${input.referenceNo}" is already recorded for this order.`);
    }
  }

  // Calculate new total actual bank receipts
  const currentTotal = order.payments.reduce((sum, p) => sum + p.amount, 0);
  const newTotalReceived = roundToTwo(currentTotal + paymentAmount);

  // Determine updated payment reconciliation status
  let newStatus = "Partially Received";
  if (newTotalReceived >= order.expectedSettlement) {
    newStatus = "Received";
  } else if (newTotalReceived > 0) {
    newStatus = "Partially Received";
  } else if (order.paymentDate && order.paymentDate.toLowerCase() !== "unscheduled" && order.paymentDate.toLowerCase() !== "pending") {
    newStatus = "Scheduled";
  } else {
    newStatus = "Pending";
  }

  // Atomic database transaction
  const [createdTransaction, updatedOrder] = await prisma.$transaction([
    prisma.paymentTransaction.create({
      data: {
        orderId: order.id,
        subOrderNo: order.subOrderNo,
        amount: paymentAmount,
        paymentDate: input.paymentDate || new Date(),
        paymentMode: input.paymentMode || "Bank Transfer",
        referenceNo: input.referenceNo?.trim(),
        notes: input.notes,
        createdBy: input.createdBy || "Bank Statement Reconciliation",
      },
    }),
    prisma.order.update({
      where: { id: order.id },
      data: {
        actualSettlement: newTotalReceived,
        paymentStatus: newStatus,
      },
    }),
    prisma.orderTimeline.create({
      data: {
        orderId: order.id,
        subOrderNo: order.subOrderNo,
        eventType: "Payment Received",
        title: "Bank Payment Reconciled",
        description: `Verified ₹${paymentAmount} via ${input.paymentMode || "Bank Transfer"} (Ref: ${input.referenceNo || "N/A"}). Total Received: ₹${newTotalReceived} / ₹${order.expectedSettlement}`,
      },
    }),
  ]);

  return { transaction: createdTransaction, order: updatedOrder };
}

/**
 * Allocate a combined bank credit (e.g. ₹10,000 lump sum) across multiple Sub Order IDs
 */
export async function allocateCombinedPayment(input: CombinedPaymentAllocation) {
  if (!input.allocations || input.allocations.length === 0) {
    throw new Error("No sub-orders provided for allocation.");
  }

  const totalAllocated = input.allocations.reduce((sum, a) => sum + a.amount, 0);
  if (roundToTwo(totalAllocated) > roundToTwo(input.totalAmount)) {
    throw new Error(`Total allocated amount (₹${totalAllocated}) exceeds bank transaction credit amount (₹${input.totalAmount}).`);
  }

  const results: any[] = [];

  for (const item of input.allocations) {
    if (item.amount <= 0) continue;
    const res = await recordBankPayment({
      subOrderNo: item.subOrderNo,
      amount: item.amount,
      paymentDate: input.paymentDate || new Date(),
      paymentMode: input.paymentMode || "Combined Bank Credit",
      referenceNo: input.referenceNo,
      notes: input.notes || `Lump sum bank credit allocation of ₹${input.totalAmount}`,
      createdBy: "Combined Bank Credit Allocation",
    });
    results.push(res);
  }

  return { success: true, count: results.length, totalAllocated: roundToTwo(totalAllocated) };
}

/**
 * Reconcile imported Bank Statement transactions against orders
 * Matching rules:
 * 1. Sub Order ID embedded in narration (e.g. "MEESHO 357397100892863040_1")
 * 2. Meesho Transaction ID / Reference match (e.g. "AXISCN1535206455")
 * 3. Exact settlement amount and transaction reference
 * 4. Fallback amount match (flagged for review if ambiguous)
 */
export async function reconcileBankStatement(transactions: BankStatementTransaction[]) {
  const results = {
    total: transactions.length,
    reconciled: 0,
    partiallyMatched: 0,
    reconciliationRequired: 0,
    skipped: 0,
    errors: [] as string[],
  };

  for (const tx of transactions) {
    if (!Number.isFinite(tx.creditAmount) || tx.creditAmount <= 0) {
      results.skipped++;
      continue;
    }

    const date = parseStatementDate(tx.date);
    if (!date) {
      results.errors.push(`"${String(tx.date).slice(0, 30)}" is not a valid date. Use a date like 24/12/2026.`);
      continue;
    }

    try {
      const credit = roundToTwo(tx.creditAmount);
      const narration = (tx.narration || "").trim();
      const ref = (tx.referenceNo || "").trim();

      // Check if this reference is already recorded to avoid duplicate accounting
      if (ref) {
        const existing = await prisma.paymentTransaction.findFirst({
          where: { referenceNo: ref },
        });
        if (existing) {
          results.skipped++;
          continue;
        }
      }

      // Priority 1: Sub Order ID embedded in narration (e.g. "MEESHO 357397100892863040_1")
      let matchedOrder = null;
      const subOrderMatch = narration.match(/35\d{14,18}_\d/);
      if (subOrderMatch) {
        matchedOrder = await prisma.order.findFirst({
          where: { subOrderNo: subOrderMatch[0] },
          include: { payments: true },
        });
      }

      // Priority 2: Meesho Transaction ID match
      if (!matchedOrder && ref) {
        matchedOrder = await prisma.order.findFirst({
          where: { transactionId: ref },
          include: { payments: true },
        });
      }

      // Priority 3: Single exact amount match with scheduled/pending orders
      if (!matchedOrder) {
        const candidates = await prisma.order.findMany({
          where: {
            expectedSettlement: credit,
            actualSettlement: 0,
            // Includes orders Meesho reports as paid that have no bank receipt yet
            paymentStatus: { in: ["Scheduled", "Pending", "Received"] },
          },
          include: { payments: true },
          take: 2,
        });
        if (candidates.length === 1) {
          matchedOrder = candidates[0];
        } else if (candidates.length > 1) {
          // Ambiguous: multiple orders share this exact amount
          results.reconciliationRequired++;
          continue;
        }
      }

      if (matchedOrder) {
        await recordBankPayment({
          orderId: matchedOrder.id,
          amount: credit,
          paymentDate: date,
          paymentMode: "Bank Statement",
          referenceNo: ref || `STMT-${Date.now()}`,
          notes: `Reconciled from bank statement: ${narration}`,
          createdBy: "Bank Statement Reconciliation",
        });
        results.reconciled++;
      } else {
        results.reconciliationRequired++;
      }
    } catch (err: any) {
      results.errors.push(err.message);
    }
  }

  return results;
}
