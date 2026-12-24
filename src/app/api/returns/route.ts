import { NextRequest, NextResponse } from "next/server";
import { getReturnSummary, getReturnList } from "@/services/return.service";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async (req: NextRequest) => {
  try {
    const { searchParams } = new URL(req.url);
    const tab = searchParams.get("tab") || "all";
    const returnType = searchParams.get("returnType") || "ALL";
    const returnStatus = searchParams.get("returnStatus") || undefined;
    const inspectionStatus = searchParams.get("inspectionStatus") || undefined;
    const claimStatus = searchParams.get("claimStatus") || undefined;
    const recoveryStatus = searchParams.get("recoveryStatus") || undefined;
    const sku = searchParams.get("sku") || undefined;
    const categoryId = searchParams.get("categoryId") || undefined;
    const courierPartner = searchParams.get("courierPartner") || undefined;
    const search = searchParams.get("search") || undefined;
    const startDate = searchParams.get("startDate") || undefined;
    const endDate = searchParams.get("endDate") || undefined;
    const sortBy = searchParams.get("sortBy") || "createdAt";
    const sortOrder = (searchParams.get("sortOrder") as "asc" | "desc") || "desc";

    const limit = parseInt(searchParams.get("limit") || "25", 10);
    const pageParam = searchParams.get("page");
    let offset = parseInt(searchParams.get("offset") || "0", 10);
    if (pageParam) {
      const pageNum = Math.max(1, parseInt(pageParam, 10));
      offset = (pageNum - 1) * limit;
    }

    const [summary, listResult] = await Promise.all([
      getReturnSummary(),
      getReturnList({
        tab,
        returnType,
        returnStatus,
        inspectionStatus,
        claimStatus,
        recoveryStatus,
        sku,
        categoryId,
        courierPartner,
        search,
        startDate,
        endDate,
        limit,
        offset,
        sortBy,
        sortOrder,
      }),
    ]);

    return NextResponse.json({
      success: true,
      summary,
      ...listResult,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch returns" },
      { status: 500 }
    );
  }
});
