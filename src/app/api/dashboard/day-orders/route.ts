import { NextRequest, NextResponse } from "next/server";
import { getDayOrdersDetail } from "@/services/dashboard.service";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async (req: NextRequest) => {
  try {
    const { searchParams } = new URL(req.url);
    const rawDate = searchParams.get("date");

    if (!rawDate) {
      return NextResponse.json(
        { success: false, error: "Date parameter is required (YYYY-MM-DD)" },
        { status: 400 }
      );
    }

    const date = rawDate.trim().replace(/[^0-9-]/g, "");

    const search = searchParams.get("search") || undefined;
    const sku = searchParams.get("sku") || undefined;
    const orderStatus = searchParams.get("orderStatus") || undefined;
    const paymentStatus = searchParams.get("paymentStatus") || undefined;
    const returnStatus = searchParams.get("returnStatus") || undefined;
    const page = searchParams.get("page") ? parseInt(searchParams.get("page")!, 10) : 1;
    const limit = searchParams.get("limit") ? parseInt(searchParams.get("limit")!, 10) : 15;

    const data = await getDayOrdersDetail({
      date,
      search,
      sku,
      orderStatus,
      paymentStatus,
      returnStatus,
      page,
      limit,
    });

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error("Day Orders API Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch day orders" },
      { status: 500 }
    );
  }
});
