import { NextRequest, NextResponse } from "next/server";
import { getPaymentSummary, getPaymentList } from "@/services/payment.service";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async (req: NextRequest) => {
  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") || undefined;
    const reconciliationStatus = searchParams.get("reconciliationStatus") || undefined;
    const search = searchParams.get("search") || undefined;
    const sku = searchParams.get("sku") || undefined;
    const categoryId = searchParams.get("categoryId") || undefined;
    const startDate = searchParams.get("startDate") || undefined;
    const endDate = searchParams.get("endDate") || undefined;
    const sortBy = searchParams.get("sortBy") || "orderDate";
    const sortOrder = (searchParams.get("sortOrder") as "asc" | "desc") || "desc";

    const limit = parseInt(searchParams.get("limit") || "25", 10);
    const pageParam = searchParams.get("page");
    let offset = parseInt(searchParams.get("offset") || "0", 10);
    if (pageParam) {
      const pageNum = Math.max(1, parseInt(pageParam, 10));
      offset = (pageNum - 1) * limit;
    }

    const filterOptions = {
      status,
      reconciliationStatus,
      search,
      sku,
      categoryId,
      startDate,
      endDate,
      limit,
      offset,
      sortBy,
      sortOrder,
    };

    const [summary, listResult] = await Promise.all([
      getPaymentSummary(filterOptions),
      getPaymentList(filterOptions),
    ]);

    return NextResponse.json({
      success: true,
      summary,
      ...listResult,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch payments" },
      { status: 500 }
    );
  }
});
