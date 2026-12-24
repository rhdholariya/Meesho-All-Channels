import { NextRequest, NextResponse } from "next/server";
import { processReturnInspection } from "@/services/return.service";
import { withBusiness } from "@/lib/with-business";

export const POST = withBusiness(async (req: NextRequest) => {
  try {
    const body = await req.json();
    const result = await processReturnInspection(body);
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to process return inspection" },
      { status: 500 }
    );
  }
});
