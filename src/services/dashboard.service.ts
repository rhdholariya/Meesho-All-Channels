import prisma from "@/lib/prisma";
import { DEFAULT_CUSTOMER_RETURN_RATE, DEFAULT_RTO_RATE } from "@/lib/pricing-calculator";
import { roundToTwo } from "@/lib/utils";
import { getOrderMoney } from "./payout.service";
import { getBusinessSettings } from "./settings.service";

export interface DashboardFilter {
  period?: "today" | "yesterday" | "last7" | "last30" | "thisMonth" | "lastMonth" | "custom" | "all";
  startDate?: Date;
  endDate?: Date;
  categoryId?: string;
  sku?: string;
  month?: number; // 1 to 12
  year?: number;  // e.g. 2026
}

export interface DayOrdersFilter {
  date: string; // YYYY-MM-DD
  search?: string;
  sku?: string;
  orderStatus?: string;
  paymentStatus?: string;
  returnStatus?: string;
  page?: number;
  limit?: number;
}

/**
 * Format a Date object to YYYY-MM-DD in Asia/Kolkata timezone
 */
export function getIstDateString(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(date);
}

/**
 * Get UTC Date range bounds for a single calendar day in Asia/Kolkata timezone
 */
export function getIstDayBounds(dateStr: string): { start: Date; end: Date } {
  const match = String(dateStr).match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (!match) {
    const fallback = new Date(dateStr);
    if (!isNaN(fallback.getTime())) {
      const start = new Date(fallback.setHours(0, 0, 0, 0));
      const end = new Date(fallback.setHours(23, 59, 59, 999));
      return { start, end };
    }
    const now = new Date();
    return {
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999),
    };
  }
  const y = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const d = parseInt(match[3], 10);
  // IST is UTC + 5:30 -> UTC = IST - 5:30
  const start = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0) - 5.5 * 3600 * 1000);
  const end = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999) - 5.5 * 3600 * 1000);
  return { start, end };
}

/**
 * Get UTC Date range bounds for an entire month in Asia/Kolkata timezone
 */
export function getIstMonthBounds(year: number, month: number): { start: Date; end: Date; daysInMonth: number } {
  const daysInMonth = new Date(year, month, 0).getDate();
  const start = getIstDayBounds(`${year}-${String(month).padStart(2, "0")}-01`).start;
  const end = getIstDayBounds(`${year}-${String(month).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`).end;
  return { start, end, daysInMonth };
}

/**
 * Reusable single order net profit calculation using existing margin & return logic
 */
/**
 * What an order is worth. A channel reports the money days or weeks after an order ships,
 * and Flipkart's profit report stops a few days short of today, so the newest orders have
 * none yet. Counting their revenue as zero books the cost as a straight loss and makes
 * recent weeks look far worse than they are, so the SKU's usual settlement stands in and
 * the figure is marked as an estimate. Everything that shows money to a person uses this,
 * so a row cannot show a profit built on revenue it says is zero.
 */
export function settlementFor(order: {
  expectedSettlement: number;
  quantity: number;
  product?: { defaultSettlement: number } | null;
}): { amount: number; estimated: boolean } {
  if (order.expectedSettlement !== 0) return { amount: order.expectedSettlement, estimated: false };
  const usual = (order.product?.defaultSettlement ?? 0) * order.quantity;
  return usual > 0 ? { amount: usual, estimated: true } : { amount: 0, estimated: false };
}

export function calculateOrderNetProfit(
  order: {
    expectedSettlement: number;
    quantity: number;
    liveOrderStatus?: string | null;
    returnStatus?: string | null;
    product?: {
      purchasePrice: number;
      packingCharge: number;
      shippingLabelCharge: number;
      petrolTransportCharge: number;
      otherCharge: number;
      customerReturnCharge: number;
      /** What this SKU usually settles at, used until the channel reports the real figure. */
      defaultSettlement: number;
      // Required, so a query that forgets to load the SKU's saved rates does not compile
      rtoRate: number | null;
      customerReturnRate: number | null;
    } | null;
  },
  defaultCustomerReturnCharge = 175
): number {
  const p = order.product;
  const basePadtar = p
    ? p.purchasePrice +
      p.packingCharge +
      p.shippingLabelCharge +
      p.petrolTransportCharge +
      p.otherCharge
    : 0;
  const orderCost = basePadtar * order.quantity;
  const grossMargin = settlementFor(order).amount - orderCost;

  const retStatus = (order.returnStatus || "").toLowerCase();
  const orderStatus = (order.liveOrderStatus || "").toLowerCase();

  let profit = 0;
  if (retStatus.includes("courier rto") || orderStatus.includes("rto") || orderStatus === "cancelled") {
    profit = 0;
  } else if (retStatus.includes("customer return") || orderStatus.includes("return")) {
    const rc = p?.customerReturnCharge ?? defaultCustomerReturnCharge;
    profit = -rc;
  } else if (orderStatus === "delivered" || retStatus === "delivered") {
    profit = roundToTwo(grossMargin);
  } else {
    // Shipped / In-transit: Use Net Margin model with the SKU's saved RTO & Customer Return risk
    const R = (p?.rtoRate ?? DEFAULT_RTO_RATE) / 100;
    const C = (p?.customerReturnRate ?? DEFAULT_CUSTOMER_RETURN_RATE) / 100;
    const RC = p?.customerReturnCharge ?? defaultCustomerReturnCharge;
    const deliveredRatio = Math.max(0, 1 - R - C);
    profit = roundToTwo(deliveredRatio * grossMargin - order.quantity * C * RC);
  }

  return profit;
}

// Only what the dashboard uses: whole orders are far too much data on a slow connection.
const COST_FIELDS = {
  purchasePrice: true,
  packingCharge: true,
  shippingLabelCharge: true,
  petrolTransportCharge: true,
  otherCharge: true,
  customerReturnCharge: true,
  defaultSettlement: true,
  rtoRate: true,
  customerReturnRate: true,
} as const;

const PROFIT_FIELDS = {
  subOrderNo: true,
  orderDate: true,
  supplierSku: true,
  quantity: true,
  expectedSettlement: true,
  liveOrderStatus: true,
  returnStatus: true,
} as const;

export async function getDashboardData(filters?: DashboardFilter) {
  const settings = await getBusinessSettings();
  const defaultCustomerReturnCharge = settings?.defaultCustomerReturnCharge || 175;
  const defaultCourierRtoCharge = settings?.defaultCourierRtoCharge || 0;

  // 1. Date filtering for overall KPI and breakdown
  const now = new Date();
  let start: Date | undefined;
  let end: Date | undefined;

  if (filters?.period) {
    const todayStr = getIstDateString(now);
    const todayBounds = getIstDayBounds(todayStr);

    switch (filters.period) {
      case "today":
        start = todayBounds.start;
        end = todayBounds.end;
        break;
      case "yesterday": {
        const yDate = new Date(now.getTime() - 24 * 3600 * 1000);
        const yStr = getIstDateString(yDate);
        const yBounds = getIstDayBounds(yStr);
        start = yBounds.start;
        end = yBounds.end;
        break;
      }
      case "last7":
        start = new Date(now.getTime() - 7 * 86400000);
        end = now;
        break;
      case "last30":
        start = new Date(now.getTime() - 30 * 86400000);
        end = now;
        break;
      case "thisMonth": {
        const [y, m] = todayStr.split("-").map(Number);
        const mBounds = getIstMonthBounds(y, m);
        start = mBounds.start;
        end = now;
        break;
      }
      case "lastMonth": {
        let [y, m] = todayStr.split("-").map(Number);
        m -= 1;
        if (m < 1) {
          m = 12;
          y -= 1;
        }
        const mBounds = getIstMonthBounds(y, m);
        start = mBounds.start;
        end = mBounds.end;
        break;
      }
      case "custom":
        start = filters.startDate;
        end = filters.endDate;
        break;
      case "all":
      default:
        break;
    }
  }

  const where: any = {};
  if (start || end) {
    where.orderDate = {};
    if (start) where.orderDate.gte = start;
    if (end) where.orderDate.lte = end;
  }

  if (filters?.sku && filters.sku !== "ALL") {
    where.supplierSku = filters.sku;
  }
  if (filters?.categoryId && filters.categoryId !== "ALL") {
    where.product = { categoryId: filters.categoryId };
  }

  // 2. Fetch all orders matching the global filter
  const [orders, moneyOf] = await Promise.all([
    prisma.order.findMany({
      where,
      select: {
        ...PROFIT_FIELDS,
        productName: true,
        listingPrice: true,
        actualSettlement: true,
        paymentDate: true,
        product: { select: { ...COST_FIELDS, category: { select: { name: true } } } },
      },
      orderBy: { orderDate: "desc" },
    }),
    getOrderMoney(),
  ]);

  // Calculate unique subOrders count to prevent duplicate imported rows inflating metrics
  const uniqueSubOrders = new Set<string>();
  let totalExpectedSettlement = 0;
  let totalActualReceived = 0;
  let totalDelivered = 0;
  let processedReturns = 0;
  let processedRto = 0;
  let totalCustomerReturns = 0;
  let totalCourierRto = 0;
  let totalLost = 0;
  let totalLostValue = 0;
  let totalNetProfit = 0;

  // SKU Sales Map for Top SKU Performance (vertical chart)
  const skuMap = new Map<string, { sku: string; name: string; orders: number; profit: number }>();
  // Category Map for Category Share donut chart
  const categoryMap = new Map<string, { category: string; orders: number }>();

  for (const o of orders) {
    if (uniqueSubOrders.has(o.subOrderNo)) continue;
    uniqueSubOrders.add(o.subOrderNo);

    // Received: only payouts Meesho has completed. Scheduled and unscheduled money stays pending.
    const money = moneyOf(o);
    totalExpectedSettlement += money.expected;
    totalActualReceived += money.received;

    const status = (o.liveOrderStatus || "").toLowerCase();
    const retStatus = (o.returnStatus || "").toLowerCase();

    // An order is a courier return or a customer return, never both. A channel that reports
    // only "returned" would otherwise land in both counts and the two would not add up to
    // the returns the channel itself shows.
    const isRto = retStatus.includes("courier rto") || status.includes("rto");
    const isReturn = !isRto && (retStatus.includes("customer return") || status.includes("return"));

    // Owner's rule: every unique sub order whose payment is completed or scheduled, including
    // returns and RTO. On Meesho an order enters the payment cycle once it is delivered, so
    // that stands in for delivery. Flipkart pays later and says outright what became of an
    // order, so a status that reports the parcel reaching the customer counts too; otherwise
    // an order delivered this week would be missing until its payment report arrives.
    if (money.processed || status.includes("deliver") || isReturn || isRto) totalDelivered++;
    if (isReturn) totalCustomerReturns++;
    if (isRto) totalCourierRto++;
    // Rates compare like with like: only orders that are in the delivered count.
    if (isReturn && money.processed) processedReturns++;
    if (isRto && money.processed) processedRto++;
    if (retStatus.includes("lost") || status.includes("lost")) {
      totalLost++;
      totalLostValue += o.expectedSettlement > 0 ? o.expectedSettlement : o.listingPrice * o.quantity;
    }

    // Order Net Profit
    const profit = calculateOrderNetProfit(o, defaultCustomerReturnCharge);
    totalNetProfit += profit;

    // SKU aggregation
    const skuKey = o.supplierSku || "Unknown";
    if (!skuMap.has(skuKey)) {
      skuMap.set(skuKey, {
        sku: skuKey,
        name: o.productName ? o.productName.slice(0, 32) : skuKey,
        orders: 0,
        profit: 0,
      });
    }
    const skuObj = skuMap.get(skuKey)!;
    skuObj.orders += 1;
    skuObj.profit += profit;

    // Category aggregation
    const catName = o.product?.category?.name || "Uncategorized";
    if (!categoryMap.has(catName)) {
      categoryMap.set(catName, { category: catName, orders: 0 });
    }
    const catObj = categoryMap.get(catName)!;
    catObj.orders += 1;
  }

  const totalOrders = uniqueSubOrders.size;
  const pendingSettlement = roundToTwo(Math.max(0, totalExpectedSettlement - totalActualReceived));
  const estimatedNetProfit = roundToTwo(totalNetProfit);
  const avgProfitPerOrder = totalOrders > 0 ? roundToTwo(estimatedNetProfit / totalOrders) : 0;

  // The rate is worked out from the same count the card shows, so the two agree.
  const returnRate = totalDelivered > 0 ? roundToTwo((totalCustomerReturns / totalDelivered) * 100) : 0;
  const rtoRate = totalDelivered > 0 ? roundToTwo((totalCourierRto / totalDelivered) * 100) : 0;

  // 3. Claims count & amount
  const pendingClaimsData = await prisma.claimRecord.aggregate({
    where: {
      status: { in: ["Draft", "Submitted", "Under Review"] },
    },
    _count: true,
    _sum: {
      claimAmount: true,
    },
  });
  const pendingClaimsCount = pendingClaimsData._count || 0;
  const pendingClaimsAmount = roundToTwo(pendingClaimsData._sum.claimAmount || 0);

  // 4. Available Years dynamically generated from order dates
  const yearAgg = await prisma.order.aggregate({
    _min: { orderDate: true },
    _max: { orderDate: true },
  });

  const availableYearsSet = new Set<number>();
  const currentYear = now.getFullYear();
  availableYearsSet.add(currentYear);

  if (yearAgg._min.orderDate) {
    availableYearsSet.add(yearAgg._min.orderDate.getFullYear());
  }
  if (yearAgg._max.orderDate) {
    availableYearsSet.add(yearAgg._max.orderDate.getFullYear());
  }
  const availableYears = Array.from(availableYearsSet).sort((a, b) => b - a);

  // 6. Target Month & Year for Daily Orders Trend & Day-wise Profit Summary Table
  // Default to the month of the latest order, or current month
  let targetYear = filters?.year || (yearAgg._max.orderDate ? yearAgg._max.orderDate.getFullYear() : currentYear);
  let targetMonth = filters?.month || (yearAgg._max.orderDate ? yearAgg._max.orderDate.getMonth() + 1 : now.getMonth() + 1);

  // Bounds for selected month in IST
  const { start: monthStart, end: monthEnd, daysInMonth } = getIstMonthBounds(targetYear, targetMonth);

  // Fetch orders for this specific month (respecting SKU & Category filters if applied)
  const monthOrderWhere: any = {
    orderDate: { gte: monthStart, lte: monthEnd },
  };
  if (filters?.sku && filters.sku !== "ALL") {
    monthOrderWhere.supplierSku = filters.sku;
  }
  if (filters?.categoryId && filters.categoryId !== "ALL") {
    monthOrderWhere.product = { categoryId: filters.categoryId };
  }

  const monthOrders = await prisma.order.findMany({
    where: monthOrderWhere,
    select: { ...PROFIT_FIELDS, product: { select: COST_FIELDS } },
    orderBy: { orderDate: "asc" },
  });

  // Group month orders by day (1 .. daysInMonth)
  // Ensure every single date of the month is represented (zero-order days visible)
  const monthDayMap = new Map<
    string,
    {
      date: string; // YYYY-MM-DD
      day: number;
      formattedDate: string; // e.g. 26 Nov 2026
      compactDate: string;   // e.g. 26 Nov
      dayOfWeek: string;     // e.g. Thursday
      orders: number;
      profit: number;
      skus: Map<string, number>;
    }
  >();

  const monthShortNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const monthShort = monthShortNames[targetMonth - 1];

  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${targetYear}-${String(targetMonth).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const dayDate = new Date(targetYear, targetMonth - 1, d);
    const dayOfWeek = weekdays[dayDate.getDay()];
    const compactDate = `${String(d).padStart(2, "0")} ${monthShort}`;
    const formattedDate = `${String(d).padStart(2, "0")} ${monthShort} ${targetYear}`;

    monthDayMap.set(dStr, {
      date: dStr,
      day: d,
      formattedDate,
      compactDate,
      dayOfWeek,
      orders: 0,
      profit: 0,
      skus: new Map(),
    });
  }

  const uniqueMonthSubOrders = new Set<string>();
  for (const o of monthOrders) {
    if (uniqueMonthSubOrders.has(o.subOrderNo)) continue;
    uniqueMonthSubOrders.add(o.subOrderNo);

    const dStr = getIstDateString(o.orderDate);
    const dayItem = monthDayMap.get(dStr);
    if (!dayItem) continue;

    dayItem.orders += 1;
    const profit = calculateOrderNetProfit(o, defaultCustomerReturnCharge);
    dayItem.profit += profit;

    const skuKey = o.supplierSku || "UNKNOWN";
    dayItem.skus.set(skuKey, (dayItem.skus.get(skuKey) || 0) + 1);
  }

  // Build Daily Orders & Sales Trend chart data (chronological 1 .. daysInMonth)
  const dailyChart = Array.from(monthDayMap.values()).map((d) => ({
    date: d.compactDate, // X-Axis label e.g. "01 Nov"
    fullDate: d.date,
    tooltipDate: d.formattedDate,
    orders: d.orders,
    profit: roundToTwo(d.profit),
  }));

  // Build Day-wise Profit Summary table data with Profit Trend indicator
  // Calculate trend comparing chronological day d with d-1
  const chronologicalDays = Array.from(monthDayMap.values());
  const dayWiseList = chronologicalDays.map((d, idx) => {
    let profitTrend: "up" | "down" | "flat" | null = null;
    if (idx > 0) {
      const prevProfit = roundToTwo(chronologicalDays[idx - 1].profit);
      const curProfit = roundToTwo(d.profit);
      if (curProfit > prevProfit) profitTrend = "up";
      else if (curProfit < prevProfit) profitTrend = "down";
      else profitTrend = "flat";
    }

    const skuBreakdown = Array.from(d.skus.entries())
      .map(([sku, count]) => ({ sku, count }))
      .sort((a, b) => b.count - a.count);

    const netProfit = roundToTwo(d.profit);
    const avgProfit = d.orders > 0 ? roundToTwo(netProfit / d.orders) : 0;

    return {
      date: d.date,
      formattedDate: d.formattedDate,
      dayOfWeek: d.dayOfWeek,
      totalOrders: d.orders,
      totalNetProfit: netProfit,
      avgProfitPerOrder: avgProfit,
      profitTrend,
      skuBreakdown,
    };
  });

  // Table view: chronological ascending order (e.g. 1 Nov 2026, 2 Nov 2026, ... 30 Nov 2026)
  const dayWiseSummary = dayWiseList;

  // 7. Top SKU Performance (Vertical bar chart, top 10)
  const skuSalesChart = Array.from(skuMap.values())
    .sort((a, b) => b.orders - a.orders)
    .slice(0, 10)
    .map((s) => ({
      sku: s.sku,
      name: s.name,
      orders: s.orders,
      profit: roundToTwo(s.profit),
    }));

  // 8. Category Share (Donut chart with names and percentages)
  const categoryChart = Array.from(categoryMap.values())
    .sort((a, b) => b.orders - a.orders)
    .map((c) => ({
      category: c.category,
      orders: c.orders,
      percentage: totalOrders > 0 ? roundToTwo((c.orders / totalOrders) * 100) : 0,
    }));

  return {
    kpis: {
      totalOrders,
      totalExpectedSettlement: roundToTwo(totalExpectedSettlement),
      totalActualReceived: roundToTwo(totalActualReceived),
      pendingSettlement,
      estimatedNetProfit,
      avgProfitPerOrder,
      totalDelivered,
      totalCustomerReturns,
      returnRate,
      customerReturnFee: defaultCustomerReturnCharge,
      totalCourierRto,
      rtoRate,
      courierRtoFee: defaultCourierRtoCharge,
      pendingClaimsCount,
      pendingClaimsAmount,
      totalLost,
      totalLostValue: roundToTwo(totalLostValue),
    },
    charts: {
      dailyChart,
      skuSalesChart,
      categoryChart,
    },
    dayWiseSummary,
    availableYears,
    selectedMonth: targetMonth,
    selectedYear: targetYear,
  };
}

/**
 * Get detailed orders for a specific selected date (for Day-wise Orders Detail View)
 */
export async function getDayOrdersDetail(options: DayOrdersFilter) {
  const { start, end } = getIstDayBounds(options.date);
  const settings = await getBusinessSettings();
  const defaultCustomerReturnCharge = settings?.defaultCustomerReturnCharge || 175;

  const where: any = {
    orderDate: { gte: start, lte: end },
  };

  if (options.search) {
    const q = options.search.trim();
    where.OR = [
      { subOrderNo: { contains: q, mode: "insensitive" } },
      { supplierSku: { contains: q, mode: "insensitive" } },
      { productName: { contains: q, mode: "insensitive" } },
    ];
  }

  if (options.sku && options.sku !== "ALL") {
    where.supplierSku = options.sku;
  }
  if (options.orderStatus && options.orderStatus !== "ALL") {
    where.liveOrderStatus = options.orderStatus;
  }
  if (options.paymentStatus && options.paymentStatus !== "ALL") {
    where.paymentStatus = options.paymentStatus;
  }
  if (options.returnStatus && options.returnStatus !== "ALL") {
    where.returnStatus = options.returnStatus;
  }

  // Fetch all matching orders on that day
  const rawOrders = await prisma.order.findMany({
    where,
    include: {
      product: true,
    },
    orderBy: { orderDate: "desc" },
  });

  // Unique sub order filtering to prevent duplicate counts
  const uniqueSubOrders = new Set<string>();
  const allOrders: any[] = [];
  const skuSet = new Set<string>();

  const moneyOf = await getOrderMoney(rawOrders.map((o) => o.subOrderNo));
  let dayTotalOrders = 0;
  let dayTotalProfit = 0;
  let dayTotalExpected = 0;
  let dayTotalReceived = 0;

  for (const o of rawOrders) {
    if (uniqueSubOrders.has(o.subOrderNo)) continue;
    uniqueSubOrders.add(o.subOrderNo);

    if (o.supplierSku) skuSet.add(o.supplierSku);

    const profit = calculateOrderNetProfit(o, defaultCustomerReturnCharge);
    dayTotalOrders++;
    dayTotalProfit += profit;
    const money = moneyOf(o);
    dayTotalExpected += money.expected;
    dayTotalReceived += money.received;

    allOrders.push({
      id: o.id,
      subOrderNo: o.subOrderNo,
      orderDate: o.orderDate,
      productName: o.productName,
      sku: o.supplierSku,
      quantity: o.quantity,
      orderStatus: o.liveOrderStatus,
      paymentStatus: o.paymentStatus,
      returnStatus: o.returnStatus,
      expectedSettlement: roundToTwo(money.expected),
      actualSettlement: roundToTwo(money.received),
      profit: roundToTwo(profit),
    });
  }

  const page = options.page || 1;
  const limit = options.limit || 15;
  const total = allOrders.length;
  const totalPages = Math.ceil(total / limit) || 1;
  const offset = (page - 1) * limit;
  const paginatedOrders = allOrders.slice(offset, offset + limit);

  return {
    date: options.date,
    total,
    page,
    limit,
    totalPages,
    orders: paginatedOrders,
    availableSkus: Array.from(skuSet).sort(),
    summary: {
      totalOrders: dayTotalOrders,
      totalNetProfit: roundToTwo(dayTotalProfit),
      totalExpectedSettlement: roundToTwo(dayTotalExpected),
      totalActualReceived: roundToTwo(dayTotalReceived),
    },
  };
}
