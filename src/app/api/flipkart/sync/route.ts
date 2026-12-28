import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { withBusiness } from "@/lib/with-business";
import { BusinessError } from "@/services/business.service";
import { runFlipkartSync } from "@/services/flipkart/flipkart-sync.service";

// Four reports, each polled until Flipkart finishes building it.
export const maxDuration = 300;

export const POST = withBusiness(async () => {
  try {
    const { outcomes, logId } = await runFlipkartSync();
    return NextResponse.json({ success: true, outcomes, logId });
  } catch (error: any) {
    if (error instanceof BusinessError) return apiError(error, error.message);
    return NextResponse.json({ success: false, error: error.message ?? "The Flipkart sync failed" }, { status: 500 });
  }
});
