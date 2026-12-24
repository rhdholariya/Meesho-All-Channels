import prisma from "@/lib/prisma";
import type { PayoutStatus } from "@/lib/payout-status";
import { roundToTwo } from "@/lib/utils";

export interface Payout {
  key: string;
  /** YYYY-MM-DD, or null while Meesho has not scheduled it. */
  date: string | null;
  status: PayoutStatus;
  neftIds: string[];
  amount: number;
  orders: number;
  delivered: number;
  returns: number;
  rto: number;
  other: number;
}

const statusOf = (s: { paid: boolean; paymentDate: string | null }): PayoutStatus =>
  s.paid ? "Completed" : s.paymentDate ? "Scheduled" : "Unscheduled";

/** One row per payment date and status, as Meesho lists its payouts. */
export async function getPayouts(): Promise<Payout[]> {
  const groups = await prisma.orderSettlement.groupBy({
    by: ["paymentDate", "paid", "neftId", "orderStatus"],
    _count: { _all: true },
    _sum: { amount: true },
  });

  const payouts = new Map<string, Payout>();
  for (const group of groups) {
    const date = group.paymentDate;
    const status = statusOf(group);
    const key = `${date ?? "unscheduled"}|${status}`;
    const payout = payouts.get(key) ?? { key, date, status, neftIds: [], amount: 0, orders: 0, delivered: 0, returns: 0, rto: 0, other: 0 };
    payouts.set(key, payout);

    const count = group._count._all;
    payout.amount += group._sum.amount ?? 0;
    payout.orders += count;
    if (group.neftId && !payout.neftIds.includes(group.neftId)) payout.neftIds.push(group.neftId);
    if (group.orderStatus === "Delivered") payout.delivered += count;
    else if (group.orderStatus === "Return") payout.returns += count;
    else if (group.orderStatus === "RTO") payout.rto += count;
    else payout.other += count;
  }
  return [...payouts.values()].map((p) => ({ ...p, amount: roundToTwo(p.amount) }));
}

/** Every sub order inside one payout, with the parts that add up to its settlement. */
export async function getPayoutOrders(date: string | null, status: PayoutStatus) {
  const rows = await prisma.orderSettlement.findMany({ where: { paymentDate: date, paid: status === "Completed" } });
  const subOrderNos = [...new Set(rows.map((r) => r.subOrderNo))];
  const [orders, payments] = await Promise.all([
    prisma.order.findMany({
      where: { subOrderNo: { in: subOrderNos } },
      select: { subOrderNo: true, orderDate: true, productName: true, supplierSku: true, quantity: true },
    }),
    prisma.orderSettlement.findMany({
      where: { subOrderNo: { in: subOrderNos } },
      select: { id: true, subOrderNo: true, paymentDate: true, paid: true, neftId: true, amount: true },
      orderBy: { paymentDate: "asc" },
    }),
  ]);
  const orderOf = new Map(orders.map((o) => [o.subOrderNo, o]));
  const paymentsOf = new Map<string, typeof payments>();
  for (const payment of payments) paymentsOf.set(payment.subOrderNo, [...(paymentsOf.get(payment.subOrderNo) ?? []), payment]);

  return rows
    .map((r) => {
      const order = orderOf.get(r.subOrderNo);
      const settlement = roundToTwo(r.amount);
      const parts = r.saleAmount + r.saleReturnAmount + r.shippingCharge + r.returnShippingCharge + r.tax + r.claims;
      return {
        id: r.id,
        subOrderNo: r.subOrderNo,
        orderDate: order?.orderDate ?? null,
        productName: order?.productName ?? "Order not imported",
        supplierSku: order?.supplierSku ?? "N/A",
        quantity: order?.quantity ?? 1,
        orderStatus: r.orderStatus,
        neftId: r.neftId,
        sale: r.saleAmount,
        saleReturn: r.saleReturnAmount,
        shipping: r.shippingCharge,
        returnShipping: r.returnShippingCharge,
        tax: r.tax,
        claims: r.claims,
        otherAdjustments: roundToTwo(settlement - parts),
        settlement,
        otherPayments: (paymentsOf.get(r.subOrderNo) ?? [])
          .filter((p) => p.id !== r.id)
          .map((p) => ({ date: p.paymentDate, status: statusOf(p), neftId: p.neftId, amount: roundToTwo(p.amount) })),
      };
    })
    .sort((a, b) => (b.orderDate?.getTime() ?? 0) - (a.orderDate?.getTime() ?? 0) || a.subOrderNo.localeCompare(b.subOrderNo));
}

export type PayoutOrder = Awaited<ReturnType<typeof getPayoutOrders>>[number];

export interface OrderMoney {
  received: number;
  due: number;
  /** Meesho has paid it or set a payment date. */
  processed: boolean;
}

/** What Meesho has paid and still owes, for all orders or only these. */
export async function getOrderMoney(subOrderNos?: string[]) {
  const groups = await prisma.orderSettlement.groupBy({
    by: ["subOrderNo", "paid", "paymentDate"],
    _sum: { amount: true },
    where: subOrderNos && { subOrderNo: { in: subOrderNos } },
  });
  const money = new Map<string, OrderMoney>();
  for (const group of groups) {
    const entry = money.get(group.subOrderNo) ?? { received: 0, due: 0, processed: false };
    if (group.paid || group.paymentDate) entry.processed = true;
    entry[group.paid ? "received" : "due"] += group._sum.amount ?? 0;
    money.set(group.subOrderNo, entry);
  }

  /** Orders without payment history fall back to their own settlement and recorded bank receipts. */
  return (order: { subOrderNo: string; expectedSettlement: number; actualSettlement: number; paymentDate?: string | null }): OrderMoney & { expected: number } => {
    const bank = Math.max(0, order.actualSettlement);
    const entry = money.get(order.subOrderNo);
    if (!entry) return { received: bank, due: order.expectedSettlement - bank, expected: order.expectedSettlement, processed: /^\d{4}-/.test(order.paymentDate ?? "") };
    const expected = entry.received + entry.due;
    // A receipt recorded before Meesho's report confirms it must not be lost or counted twice.
    const received = bank > 0 && bank > entry.received ? bank : entry.received; // deductions stay negative
    return { received, due: expected - received, expected, processed: entry.processed };
  };
}
