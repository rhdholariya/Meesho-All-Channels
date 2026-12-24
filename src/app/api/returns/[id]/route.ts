import { NextRequest, NextResponse } from "next/server";
import { getReturnDetails } from "@/services/return.service";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async (
  req: NextRequest,
  { params }: { params: { id: string } }
) => {
  try {
    const details = await getReturnDetails(params.id);
    if (!details) {
      return NextResponse.json(
        { success: false, error: "Return record not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: details,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch return details" },
      { status: 500 }
    );
  }
});
