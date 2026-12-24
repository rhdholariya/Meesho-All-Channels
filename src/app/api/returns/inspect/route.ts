import { NextRequest, NextResponse } from "next/server";
import { processReturnInspection } from "@/services/return.service";
import { ZodError } from "zod";
import { apiError } from "@/lib/api-error";
import { inspectionSchema } from "@/lib/schemas";
import { withBusiness } from "@/lib/with-business";

export const POST = withBusiness(async (req: NextRequest) => {
  try {
    const body = inspectionSchema.parse(await req.json());
    const result = await processReturnInspection(body);
    return NextResponse.json(result);
  } catch (error: any) {
    if (error instanceof ZodError) return apiError(error, "Check the details and try again");
    return NextResponse.json(
      { success: false, error: error.message || "Failed to process return inspection" },
      { status: 500 }
    );
  }
});
