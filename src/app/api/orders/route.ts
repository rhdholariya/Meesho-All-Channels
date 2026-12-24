import { NextRequest, NextResponse } from "next/server";
import { getOrders } from "@/services/order.service";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async (req: NextRequest) => {
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || undefined;
    const orderStatus = searchParams.get("orderStatus") || undefined;
    const paymentStatus = searchParams.get("paymentStatus") || undefined;
    const returnStatus = searchParams.get("returnStatus") || undefined;
    const claimStatus = searchParams.get("claimStatus") || undefined;
    const recoveryStatus = searchParams.get("recoveryStatus") || undefined;
    const sku = searchParams.get("sku") || undefined;
    const categoryId = searchParams.get("categoryId") || undefined;
    const courierPartner = searchParams.get("courierPartner") || undefined;
    const period = searchParams.get("period") || undefined;
    const startDate = searchParams.get("startDate") || undefined;
    const endDate = searchParams.get("endDate") || undefined;
    const limit = parseInt(searchParams.get("limit") || "25", 10);
    const offset = parseInt(searchParams.get("offset") || "0", 10);
    const sortBy = searchParams.get("sortBy") || "orderDate";
    const sortOrder = (searchParams.get("sortOrder") as "asc" | "desc") || "desc";

    const result = await getOrders({
      search,
      orderStatus,
      paymentStatus,
      returnStatus,
      claimStatus,
      recoveryStatus,
      sku,
      categoryId,
      courierPartner,
      period,
      startDate,
      endDate,
      limit,
      offset,
      sortBy,
      sortOrder,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    console.error("Orders API Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch orders" },
      { status: 500 }
    );
  }
});
