import prisma from "@/lib/prisma";
import { stableOrderBy } from "@/lib/order-by";
import { roundToTwo } from "@/lib/utils";

export interface ReturnInspectionInput {
  returnId: string;
  inspectionStatus:
    | "Pending Inspection"
    | "Completed"
    | "Sellable"
    | "Damaged"
    | "Missing"
    | "Restocked"
    | "Disposed";
  productCondition?: string;
  originalProductReceived?: boolean;
  sellableQty: number;
  damagedQty: number;
  missingQty: number;
  createClaim?: boolean;
  claimType?: string;
  claimReason?: string;
  claimAmount?: number;
  notes?: string;
  inspectedBy?: string;
}

export interface ReturnFilterOptions {
  tab?: string; // all, in_transit, out_for_delivery, delivered, lost, no_return_no_charge, disposed
  returnType?: string; // ALL, "Customer Return", "Courier RTO", "No Return No Charge"
  returnStatus?: string;
  inspectionStatus?: string;
  claimStatus?: string;
  recoveryStatus?: string;
  sku?: string;
  categoryId?: string;
  courierPartner?: string;
  search?: string;
  startDate?: string | Date;
  endDate?: string | Date;
  limit?: number;
  offset?: number;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
}

/**
 * Returns summary counts for the 8 Return KPI cards
 */
export async function getReturnSummary() {
  const [returns, pendingClaimsCount] = await Promise.all([
    prisma.returnRecord.findMany({
      select: {
        returnType: true,
        returnStatus: true,
        inventoryRecoveryStatus: true,
        returnShippingFee: true,
      },
    }),
    prisma.claimRecord.count({
      where: {
        status: { in: ["Draft", "Submitted", "Under Review", "Additional Information Required", "Filed"] },
      },
    }),
  ]);

  let totalReturns = returns.length;
  let customerReturns = 0;
  let courierRto = 0;
  let inTransit = 0;
  let delivered = 0;
  let lost = 0;
  let noReturnNoCharge = 0;
  let disposed = 0;
  let pendingInspection = 0;
  let totalShippingFees = 0;

  for (const r of returns) {
    if (r.returnType === "Customer Return") customerReturns++;
    if (r.returnType === "Courier RTO") courierRto++;
    if (r.returnType === "No Return No Charge" || r.returnStatus === "No Return No Charge") noReturnNoCharge++;

    if (r.returnStatus === "In Transit") inTransit++;
    if (r.returnStatus === "Delivered") delivered++;
    if (r.returnStatus === "Lost") lost++;
    if (r.returnStatus === "Disposed") disposed++;

    if (r.inventoryRecoveryStatus === "Pending Inspection" || !r.inventoryRecoveryStatus) {
      pendingInspection++;
    }
    totalShippingFees += r.returnShippingFee;
  }

  return {
    totalReturns,
    customerReturns,
    courierRto,
    inTransit,
    delivered,
    lost,
    noReturnNoCharge,
    disposed,
    pendingInspection,
    pendingClaims: pendingClaimsCount,
    totalShippingFees: roundToTwo(totalShippingFees),
  };
}

/**
 * Server-side filtered and paginated returns query
 */
export async function getReturnList(options?: ReturnFilterOptions) {
  const where: any = {};

  // Tab filter
  if (options?.tab && options.tab !== "all") {
    switch (options.tab) {
      case "in_transit":
        where.returnStatus = "In Transit";
        break;
      case "out_for_delivery":
        where.returnStatus = "Out for Delivery";
        break;
      case "delivered":
        where.returnStatus = "Delivered";
        break;
      case "lost":
        where.returnStatus = "Lost";
        break;
      case "no_return_no_charge":
        where.OR = [
          { returnType: "No Return No Charge" },
          { returnStatus: "No Return No Charge" },
        ];
        break;
      case "disposed":
        where.returnStatus = "Disposed";
        break;
    }
  }

  // Return Type filter
  if (options?.returnType && options.returnType !== "ALL") {
    where.returnType = options.returnType;
  }

  // Return Status filter
  if (options?.returnStatus && options.returnStatus !== "ALL") {
    where.returnStatus = options.returnStatus;
  }

  // Inspection / Recovery Status filter
  if (options?.inspectionStatus && options.inspectionStatus !== "ALL") {
    where.inventoryRecoveryStatus = options.inspectionStatus;
  }
  if (options?.recoveryStatus && options.recoveryStatus !== "ALL") {
    where.inventoryRecoveryStatus = options.recoveryStatus;
  }

  // Claim Status filter
  if (options?.claimStatus && options.claimStatus !== "ALL") {
    where.claimStatus = options.claimStatus;
  }

  // SKU filter
  if (options?.sku && options.sku !== "ALL") {
    where.order = { ...where.order, supplierSku: options.sku };
  }

  // Category filter
  if (options?.categoryId && options.categoryId !== "ALL") {
    where.order = {
      ...where.order,
      product: { categoryId: options.categoryId },
    };
  }

  // Courier Partner filter
  if (options?.courierPartner && options.courierPartner !== "ALL") {
    if (options.courierPartner === "N/A" || options.courierPartner === "NA") {
      where.courierName = null;
    } else {
      where.courierName = options.courierPartner;
    }
  }

  // Date range filter
  if (options?.startDate || options?.endDate) {
    where.createdPickedUpDate = {};
    if (options.startDate) {
      where.createdPickedUpDate.gte =
        typeof options.startDate === "string"
          ? new Date(options.startDate + "T00:00:00.000Z")
          : options.startDate;
    }
    if (options.endDate) {
      where.createdPickedUpDate.lte =
        typeof options.endDate === "string"
          ? new Date(options.endDate + "T23:59:59.999Z")
          : options.endDate;
    }
  }

  // Full-text / Multi-field Search
  if (options?.search && options.search.trim()) {
    const q = options.search.trim();
    where.OR = [
      { subOrderNo: { contains: q, mode: "insensitive" } },
      { awbNumber: { contains: q, mode: "insensitive" } },
      { courierName: { contains: q, mode: "insensitive" } },
      { returnReason: { contains: q, mode: "insensitive" } },
      { order: { supplierSku: { contains: q, mode: "insensitive" } } },
      { order: { productName: { contains: q, mode: "insensitive" } } },
      { order: { catalogId: { contains: q, mode: "insensitive" } } },
      { order: { claimsList: { some: { claimReference: { contains: q, mode: "insensitive" } } } } },
    ];
  }

  const limit = options?.limit || 25;
  const offset = options?.offset || 0;
  const sortBy = options?.sortBy || "createdAt";
  const sortOrder = options?.sortOrder || "desc";

  const [total, returnsData, distinctCouriers] = await Promise.all([
    prisma.returnRecord.count({ where }),
    prisma.returnRecord.findMany({
      where,
      include: {
        order: {
          include: {
            product: {
              include: {
                category: true,
              },
            },
            claimsList: {
              orderBy: { createdAt: "desc" },
            },
          },
        },
      },
      orderBy: stableOrderBy("ReturnRecord", sortBy, sortOrder),
      take: limit,
      skip: offset,
    }),
    prisma.returnRecord.findMany({
      select: { courierName: true },
      distinct: ["courierName"],
      where: { courierName: { not: null } },
    }),
  ]);

  const availableCouriers = distinctCouriers
    .map((c) => c.courierName)
    .filter(Boolean) as string[];

  // Format and compute accurate return financial loss per return
  const returns = returnsData.map((r) => {
    const o = r.order;
    const p = o?.product;

    const baseCost = p
      ? p.purchasePrice +
        p.packingCharge +
        p.shippingLabelCharge +
        p.petrolTransportCharge +
        p.otherCharge
      : 0;

    const totalPadtar = roundToTwo(baseCost * (o?.quantity || 1));
    const returnShippingFee = r.returnShippingFee || 0;

    // Recovered value if inspected as sellable/restocked
    const recoveredValue =
      r.inventoryRecoveryStatus === "Sellable" || r.inventoryRecoveryStatus === "Restocked"
        ? roundToTwo((r.sellableQty || (o?.quantity || 1)) * (p?.purchasePrice || 0))
        : 0;

    // Approved claim payout
    const latestClaim = o?.claimsList?.[0];
    const claimRecovery =
      latestClaim && ["Approved", "Partially Approved", "Paid"].includes(latestClaim.status)
        ? latestClaim.approvedAmount
        : 0;

    // Total Financial Loss = (Padtar Price + Return Shipping Fee) - (Recovered Stock Value + Approved Claim Recovery)
    let netFinancialLoss = 0;
    if (r.returnType === "Customer Return") {
      netFinancialLoss = roundToTwo(
        Math.max(0, totalPadtar + returnShippingFee - recoveredValue - claimRecovery)
      );
    } else if (r.returnType === "Courier RTO") {
      netFinancialLoss = roundToTwo(
        Math.max(0, (totalPadtar - recoveredValue) - claimRecovery)
      );
    } else {
      netFinancialLoss = 0;
    }

    return {
      ...r,
      order: o,
      totalPadtar,
      unitCost: p?.purchasePrice || 0,
      recoveredValue,
      claimRecovery,
      latestClaim,
      netFinancialLoss,
    };
  });

  const totalPages = Math.ceil(total / limit) || 1;
  const page = Math.floor(offset / limit) + 1;

  return {
    total,
    page,
    limit,
    totalPages,
    returns,
    availableCouriers,
  };
}

/**
 * Process return inspection with claim creation
 */
export async function processReturnInspection(input: ReturnInspectionInput) {
  const ret = await prisma.returnRecord.findUnique({
    where: { id: input.returnId },
    include: { order: { include: { product: true } } },
  });

  if (!ret) throw new Error("Return record not found");

  const order = ret.order;
  const now = new Date();
  if (input.sellableQty + input.damagedQty + input.missingQty > order.quantity) {
    throw new Error(`This order has ${order.quantity} ${order.quantity === 1 ? "unit" : "units"}. The sellable, damaged and missing quantities add up to more.`);
  }

  // Any sellable unit counts as recovered value, even when the rest of the parcel was damaged
  const finalStatus = input.sellableQty > 0 ? "Sellable" : input.inspectionStatus;

  // Execute inside atomic database transaction
  await prisma.$transaction(async (tx) => {
    // 1. Update ReturnRecord
    await tx.returnRecord.update({
      where: { id: ret.id },
      data: {
        inventoryRecoveryStatus: finalStatus,
        sellableQty: input.sellableQty,
        damagedQty: input.damagedQty,
        missingQty: input.missingQty,
        inspectionDate: now,
        inspectionNotes: input.notes,
        actualDeliveryDate: ret.actualDeliveryDate || now,
        returnStatus: ret.returnStatus === "In Transit" || ret.returnStatus === "Out for Delivery" ? "Delivered" : ret.returnStatus,
      },
    });

    // 2. Update Order recovery status
    await tx.order.update({
      where: { id: order.id },
      data: {
        inventoryRecoveryStatus: finalStatus,
      },
    });

    // 3. If createClaim: create ClaimRecord and set claimStatus = Draft
    if (input.createClaim) {
      const claimAmt = input.claimAmount || (order.listingPrice > 0 ? order.listingPrice : 399);
      const claimRef = `CLM-${Date.now().toString().slice(-6)}`;

      await tx.claimRecord.create({
        data: {
          orderId: order.id,
          subOrderNo: order.subOrderNo,
          sku: order.supplierSku,
          claimType:
            input.claimType ||
            (input.missingQty > 0
              ? "Missing Product"
              : input.damagedQty > 0
              ? "Damaged Product"
              : "Return Not Received"),
          claimAmount: claimAmt,
          claimReference: claimRef,
          status: "Draft",
          notes: input.claimReason || input.notes || "Return inspection damage/loss",
        },
      });

      await tx.order.update({
        where: { id: order.id },
        data: { claimStatus: "Draft" },
      });

      await tx.returnRecord.update({
        where: { id: ret.id },
        data: { claimRequired: true, claimStatus: "Draft" },
      });

      await tx.orderTimeline.create({
        data: {
          orderId: order.id,
          subOrderNo: order.subOrderNo,
          eventType: "Claim Submitted",
          title: "Claim Draft Created",
          description: `Draft claim of ₹${claimAmt} created for return inspection issue: ${input.claimReason || input.notes || "Damaged/Missing product"}`,
        },
      });
    }

    // 4. Timeline entry for inspection
    await tx.orderTimeline.create({
      data: {
        orderId: order.id,
        subOrderNo: order.subOrderNo,
        eventType: "Return Inspected",
        title: "Return Inspection Completed",
        description: `Condition: ${input.productCondition || finalStatus}. Sellable: ${input.sellableQty}, Damaged: ${input.damagedQty}, Missing: ${input.missingQty}.`,
      },
    });
  });

  return { success: true };
}

/**
 * Fetch detailed return information for slide-over drawer
 */
export async function getReturnDetails(subOrderNoOrId: string) {
  const returnRecord = await prisma.returnRecord.findFirst({
    where: {
      OR: [{ id: subOrderNoOrId }, { subOrderNo: subOrderNoOrId }],
    },
    include: {
      order: {
        include: {
          product: {
            include: {
              category: true,
            },
          },
          payments: {
            orderBy: { paymentDate: "desc" },
          },
          claimsList: {
            orderBy: { createdAt: "desc" },
          },
          timeline: {
            orderBy: { timestamp: "asc" },
          },
        },
      },
    },
  });

  if (!returnRecord) return null;

  const o = returnRecord.order;
  const p = o.product;

  const baseCost = p
    ? p.purchasePrice +
      p.packingCharge +
      p.shippingLabelCharge +
      p.petrolTransportCharge +
      p.otherCharge
    : 0;

  const totalPadtar = roundToTwo(baseCost * o.quantity);
  const returnShippingFee = returnRecord.returnShippingFee;
  const recoveredValue =
    returnRecord.inventoryRecoveryStatus === "Sellable" || returnRecord.inventoryRecoveryStatus === "Restocked"
      ? roundToTwo((returnRecord.sellableQty || o.quantity) * (p?.purchasePrice || 0))
      : 0;

  const latestClaim = o.claimsList?.[0];
  const claimRecovery =
    latestClaim && ["Approved", "Partially Approved", "Paid"].includes(latestClaim.status)
      ? latestClaim.approvedAmount
      : 0;

  const financialLoss = roundToTwo(
    Math.max(0, totalPadtar + returnShippingFee - recoveredValue - claimRecovery)
  );

  return {
    returnRecord,
    order: o,
    financials: {
      purchasePrice: p?.purchasePrice || 0,
      packingCharge: p?.packingCharge || 0,
      shippingLabelCharge: p?.shippingLabelCharge || 0,
      petrolTransportCharge: p?.petrolTransportCharge || 0,
      otherCharge: p?.otherCharge || 0,
      totalPadtar,
      returnShippingFee,
      recoveredValue,
      claimRecovery,
      financialLoss,
      expectedSettlement: o.expectedSettlement,
      actualSettlement: o.actualSettlement,
    },
  };
}
