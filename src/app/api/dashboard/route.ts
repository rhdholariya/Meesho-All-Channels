import { NextRequest, NextResponse } from "next/server";
import { getDashboardData } from "@/services/dashboard.service";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async (req: NextRequest) => {
  try {
    const { searchParams } = new URL(req.url);
    const period = searchParams.get("period") as any;
    const categoryId = searchParams.get("categoryId") || undefined;
    const sku = searchParams.get("sku") || undefined;
    const startDateStr = searchParams.get("startDate");
    const endDateStr = searchParams.get("endDate");
    const monthStr = searchParams.get("month");
    const yearStr = searchParams.get("year");

    const data = await getDashboardData({
      period: period || "all",
      categoryId,
      sku,
      startDate: startDateStr ? new Date(startDateStr) : undefined,
      endDate: endDateStr ? new Date(endDateStr) : undefined,
      month: monthStr ? parseInt(monthStr, 10) : undefined,
      year: yearStr ? parseInt(yearStr, 10) : undefined,
    });

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error("Dashboard API Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch dashboard data" },
      { status: 500 }
    );
  }
});
