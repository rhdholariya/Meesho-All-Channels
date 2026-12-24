import { NextRequest, NextResponse } from "next/server";
import { getClaimsSummary, getClaimsList, createClaim } from "@/services/claim.service";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async (req: NextRequest) => {
  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") || undefined;
    const claimType = searchParams.get("claimType") || undefined;
    const search = searchParams.get("search") || undefined;
    const limit = parseInt(searchParams.get("limit") || "25", 10);
    const offset = parseInt(searchParams.get("offset") || "0", 10);

    const [summary, listResult] = await Promise.all([
      getClaimsSummary(),
      getClaimsList({ status, claimType, search, limit, offset }),
    ]);

    return NextResponse.json({
      success: true,
      summary,
      ...listResult,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch claims" },
      { status: 500 }
    );
  }
});

export const POST = withBusiness(async (req: NextRequest) => {
  try {
    const body = await req.json();
    const claim = await createClaim(body);
    return NextResponse.json({ success: true, claim });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to create claim" },
      { status: 500 }
    );
  }
});
