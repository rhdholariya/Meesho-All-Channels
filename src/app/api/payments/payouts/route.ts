import { NextRequest, NextResponse } from "next/server";
import { PAYOUT_STATUSES, type PayoutStatus } from "@/lib/payout-status";
import { getPayoutOrders, getPayouts } from "@/services/payout.service";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

/** All payouts, or the sub orders of one when `date` and `status` are given. */
export const GET = withBusiness(async (req: NextRequest) => {
  try {
    const date = req.nextUrl.searchParams.get("date");
    if (!date) return NextResponse.json({ success: true, payouts: await getPayouts() });

    const status = req.nextUrl.searchParams.get("status") as PayoutStatus;
    const unscheduled = date === "unscheduled";
    if (!PAYOUT_STATUSES.includes(status) || unscheduled !== (status === "Unscheduled") || (!unscheduled && !/^\d{4}-\d{2}-\d{2}$/.test(date))) {
      return NextResponse.json({ success: false, error: "Unknown payout" }, { status: 400 });
    }
    return NextResponse.json({ success: true, orders: await getPayoutOrders(unscheduled ? null : date, status) });
  } catch (error: any) {
    console.error("Payouts Error:", error);
    return NextResponse.json({ success: false, error: "Failed to load payouts" }, { status: 500 });
  }
});
