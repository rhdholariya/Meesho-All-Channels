import prisma from "@/lib/prisma";
import { stableOrderBy } from "@/lib/order-by";
import { roundToTwo } from "@/lib/utils";
import { calculateOrderNetProfit, settlementFor } from "@/services/dashboard.service";
import { getOrderMoney } from "@/services/payout.service";
import { getBusinessSettings } from "@/services/settings.service";

export interface OrderFilterOptions {
  search?: string;
  orderStatus?: string;
  paymentStatus?: string;
  returnStatus?: string;
  claimStatus?: string;
  recoveryStatus?: string;
  sku?: string;
  categoryId?: string;
  courierPartner?: string;
  period?: "all" | "today" | "yesterday" | "thisWeek" | "lastWeek" | "thisMonth" | "custom" | string;
  startDate?: string | Date;
  endDate?: string | Date;
  limit?: number;
  offset?: number;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
}

export function getDateRangeForFilter(
  period?: string,
  customStart?: string | Date,
  customEnd?: string | Date
): { start?: Date; end?: Date } {
  if (!period || period === "all") return {};

  const now = new Date();
  const startOfDay = (d: Date) =>
    new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));
  const endOfDay = (d: Date) =>
    new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999));

  switch (period) {
    case "today":
      return { start: startOfDay(now), end: endOfDay(now) };
    case "yesterday": {
      const y = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      return { start: startOfDay(y), end: endOfDay(y) };
    }
    case "thisWeek": {
      const day = now.getUTCDay();
      const diff = (day === 0 ? -6 : 1) - day;
      const mon = new Date(now.getTime() + diff * 24 * 60 * 60 * 1000);
      return { start: startOfDay(mon), end: endOfDay(now) };
    }
    case "lastWeek": {
      const day = now.getUTCDay();
      const diff = (day === 0 ? -6 : 1) - day;
      const lastMon = new Date(now.getTime() + (diff - 7) * 24 * 60 * 60 * 1000);
      const lastSun = new Date(lastMon.getTime() + 6 * 24 * 60 * 60 * 1000);
      return { start: startOfDay(lastMon), end: endOfDay(lastSun) };
    }
    case "thisMonth": {
      const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
      return { start: first, end: endOfDay(now) };
    }
    case "custom": {
      if (customStart && customEnd) {
        const s = typeof customStart === "string" ? new Date(customStart + "T00:00:00.000Z") : customStart;
        const e = typeof customEnd === "string" ? new Date(customEnd + "T23:59:59.999Z") : customEnd;
        return { start: s, end: e };
      }
      return {};
    }
    default:
      return {};
  }
}

export async function getOrders(options?: OrderFilterOptions) {
  const where: any = {};

  if (options?.search) {
    where.OR = [
      { subOrderNo: { contains: options.search, mode: "insensitive" } },
      { supplierSku: { contains: options.search, mode: "insensitive" } },
      { catalogId: { contains: options.search, mode: "insensitive" } },
      { productName: { contains: options.search, mode: "insensitive" } },
      { awbNumber: { contains: options.search, mode: "insensitive" } },
      { courierName: { contains: options.search, mode: "insensitive" } },
    ];
  }

  if (options?.courierPartner && options.courierPartner !== "ALL") {
    if (options.courierPartner === "N/A" || options.courierPartner === "NA") {
      where.courierName = null;
    } else {
      where.courierName = options.courierPartner;
    }
  }

  if (options?.orderStatus && options.orderStatus !== "ALL") {
    where.liveOrderStatus = options.orderStatus;
  }
  if (options?.paymentStatus && options.paymentStatus !== "ALL") {
    where.paymentStatus = options.paymentStatus;
  }
  if (options?.returnStatus && options.returnStatus !== "ALL") {
    where.returnStatus = options.returnStatus;
  }
  if (options?.claimStatus && options.claimStatus !== "ALL") {
    where.claimStatus = options.claimStatus;
  }
  if (options?.recoveryStatus && options.recoveryStatus !== "ALL") {
    where.inventoryRecoveryStatus = options.recoveryStatus;
  }
  if (options?.sku && options.sku !== "ALL") {
    where.supplierSku = options.sku;
  }
  if (options?.categoryId && options.categoryId !== "ALL") {
    where.product = { categoryId: options.categoryId };
  }

  // Date range filtering
  const { start, end } = getDateRangeForFilter(
    options?.period,
    options?.startDate,
    options?.endDate
  );

  if (start || end) {
    where.orderDate = {};
    if (start) where.orderDate.gte = start;
    if (end) where.orderDate.lte = end;
  } else if (options?.startDate || options?.endDate) {
    where.orderDate = {};
    if (options.startDate) {
      where.orderDate.gte =
        typeof options.startDate === "string"
          ? new Date(options.startDate + "T00:00:00.000Z")
          : options.startDate;
    }
    if (options.endDate) {
      where.orderDate.lte =
        typeof options.endDate === "string"
          ? new Date(options.endDate + "T23:59:59.999Z")
          : options.endDate;
    }
  }

  // Map sort keys
  let dbSortKey = options?.sortBy || "orderDate";
  if (dbSortKey === "subOrderId" || dbSortKey === "subOrderNo") dbSortKey = "subOrderNo";
  if (dbSortKey === "productDetails" || dbSortKey === "productName") dbSortKey = "productName";
  if (dbSortKey === "sku" || dbSortKey === "supplierSku") dbSortKey = "supplierSku";
  if (dbSortKey === "orderStatus" || dbSortKey === "liveOrderStatus") dbSortKey = "liveOrderStatus";
  if (dbSortKey === "expectedPayment" || dbSortKey === "expectedSettlement") dbSortKey = "expectedSettlement";
  if (dbSortKey === "totalPadtarPrice" || dbSortKey === "totalOrderCost" || dbSortKey === "padtarPrice") dbSortKey = "totalOrderCost";
  if (dbSortKey === "netProfit" || dbSortKey === "profit" || dbSortKey === "netMargin") dbSortKey = "profit";
  if (dbSortKey === "courierPartner" || dbSortKey === "courierName") dbSortKey = "courierName";

  const isComputedSort =
    dbSortKey === "totalOrderCost" ||
    dbSortKey === "profit" ||
    dbSortKey === "netMargin" ||
    dbSortKey === "padtarPrice";

  const sortOrder = options?.sortOrder || "desc";
  const limit = options?.limit || 25;
  const offset = options?.offset || 0;

  const settings = await getBusinessSettings();
  const defaultCustomerReturnCharge = settings?.defaultCustomerReturnCharge || 175;

  // Query filtered summary and matching orders
  let total = 0;
  let formatted: any[] = [];
  let summary = {
    totalOrders: 0,
    totalReturnOrders: 0,
    totalNetProfit: 0,
    avgProfitPerOrder: 0,
  };

  if (isComputedSort) {
    // For computed columns, fetch matching orders to sort accurately
    const orders = await prisma.order.findMany({
      where,
      include: {
        product: {
          include: {
            category: true,
          },
        },
      },
    });

    total = orders.length;

    let sumReturns = 0;
    let sumNetProfit = 0;

    const allFormatted = orders.map((o) => {
      const product = o.product;
      const baseCost = product
        ? product.purchasePrice +
          product.packingCharge +
          product.shippingLabelCharge +
          product.petrolTransportCharge +
          product.otherCharge
        : 0;

      const totalOrderCost = roundToTwo(baseCost * o.quantity);
      const grossMargin = roundToTwo(o.expectedSettlement - totalOrderCost);
      const profit = calculateOrderNetProfit(o, defaultCustomerReturnCharge);

      const retStatus = (o.returnStatus || "").toLowerCase();
      const orderStatus = (o.liveOrderStatus || "").toLowerCase();
      if (
        retStatus.includes("customer return") ||
        orderStatus.includes("return") ||
        retStatus.includes("courier rto") ||
        orderStatus.includes("rto")
      ) {
        sumReturns++;
      }
      sumNetProfit += profit;

      return {
        ...o,
        totalOrderCost,
        unitPadtarCost: baseCost,
        grossMargin,
        estimatedProfit: profit,
        netMargin: profit,
        profit,
        actualProfit: profit,
      };
    });

    // Sort in memory by computed column
    allFormatted.sort((a, b) => {
      const valA = (a as any)[dbSortKey] ?? 0;
      const valB = (b as any)[dbSortKey] ?? 0;
      return sortOrder === "asc" ? valA - valB : valB - valA;
    });

    formatted = allFormatted.slice(offset, offset + limit);

    summary = {
      totalOrders: total,
      totalReturnOrders: sumReturns,
      totalNetProfit: roundToTwo(sumNetProfit),
      avgProfitPerOrder: total > 0 ? roundToTwo(sumNetProfit / total) : 0,
    };
  } else {
    // Database column sorting: fetch paged orders + summary query
    const [totalCount, pagedOrders, summaryData] = await Promise.all([
      prisma.order.count({ where }),
      prisma.order.findMany({
        where,
        include: {
          product: {
            include: {
              category: true,
            },
          },
        },
        orderBy: stableOrderBy("Order", dbSortKey, sortOrder),
        take: limit,
        skip: offset,
      }),
      prisma.order.findMany({
        where,
        select: {
          subOrderNo: true,
          expectedSettlement: true,
          quantity: true,
          returnStatus: true,
          liveOrderStatus: true,
          product: {
            select: {
              purchasePrice: true,
              packingCharge: true,
              shippingLabelCharge: true,
              petrolTransportCharge: true,
              otherCharge: true,
              customerReturnCharge: true,
              defaultSettlement: true,
              rtoRate: true,
              customerReturnRate: true,
            },
          },
        },
      }),
    ]);

    total = totalCount;

    // Compute summary stats across all matching orders
    let sumReturns = 0;
    let sumNetProfit = 0;

    for (const o of summaryData) {
      const retStatus = (o.returnStatus || "").toLowerCase();
      const orderStatus = (o.liveOrderStatus || "").toLowerCase();
      if (
        retStatus.includes("customer return") ||
        orderStatus.includes("return") ||
        retStatus.includes("courier rto") ||
        orderStatus.includes("rto")
      ) {
        sumReturns++;
      }
      const orderProfit = calculateOrderNetProfit(o, defaultCustomerReturnCharge);
      sumNetProfit += orderProfit;
    }

    summary = {
      totalOrders: total,
      totalReturnOrders: sumReturns,
      totalNetProfit: roundToTwo(sumNetProfit),
      avgProfitPerOrder: total > 0 ? roundToTwo(sumNetProfit / total) : 0,
    };

    // Format the paged orders
    formatted = pagedOrders.map((o) => {
      const product = o.product;
      const baseCost = product
        ? product.purchasePrice +
          product.packingCharge +
          product.shippingLabelCharge +
          product.petrolTransportCharge +
          product.otherCharge
        : 0;

      const totalOrderCost = roundToTwo(baseCost * o.quantity);
      // The same figure the profit is built on, so the two columns agree.
      const settlement = settlementFor(o);
      const grossMargin = roundToTwo(settlement.amount - totalOrderCost);
      const profit = calculateOrderNetProfit(o, defaultCustomerReturnCharge);

      return {
        ...o,
        expectedPayment: roundToTwo(settlement.amount),
        expectedPaymentEstimated: settlement.estimated,
        totalOrderCost,
        unitPadtarCost: baseCost,
        grossMargin,
        estimatedProfit: profit,
        netMargin: profit,
        profit,
        actualProfit: profit,
      };
    });
  }

  const distinctCouriers = await prisma.order.findMany({
    select: { courierName: true },
    distinct: ["courierName"],
    where: { courierName: { not: null } },
  });
  const availableCouriers = distinctCouriers
    .map((c) => c.courierName)
    .filter(Boolean) as string[];

  return { total, orders: formatted, summary, availableCouriers };
}

export async function getOrderDetails(subOrderNoOrId: string) {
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
      returns: true,
      claimsList: true,
      timeline: {
        orderBy: { timestamp: "asc" },
      },
      importBatch: true,
    },
  });

  if (!order) return null;

  const settings = await getBusinessSettings();
  const defaultCustomerReturnCharge = settings?.defaultCustomerReturnCharge || 175;

  const product = order.product;
  const padtarCost = product
    ? roundToTwo(
        product.purchasePrice +
          product.packingCharge +
          product.shippingLabelCharge +
          product.petrolTransportCharge +
          product.otherCharge
      )
    : 0;

  const totalCost = roundToTwo(padtarCost * order.quantity);
  const estimatedGrossMargin = roundToTwo(order.expectedSettlement - totalCost);
  const marginPercentage =
    order.expectedSettlement > 0
      ? roundToTwo((estimatedGrossMargin / order.expectedSettlement) * 100)
      : 0;

  const profit = calculateOrderNetProfit(order, defaultCustomerReturnCharge);
  const money = (await getOrderMoney([order.subOrderNo]))(order);
  const netMargin = profit;
  const netMarginPercentage =
    order.expectedSettlement > 0
      ? roundToTwo((netMargin / order.expectedSettlement) * 100)
      : 0;

  return {
    ...order,
    receivedAmount: roundToTwo(money.received),
    dueAmount: roundToTwo(money.due),
    padtarCost,
    totalCost,
    estimatedGrossMargin,
    marginPercentage,
    netMargin,
    netMarginPercentage,
    profit,
  };
}

export async function updateOrder(id: string, data: Partial<any>) {
  return await prisma.order.update({
    where: { id },
    data,
  });
}
