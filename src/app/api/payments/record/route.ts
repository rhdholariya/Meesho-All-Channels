import { NextRequest, NextResponse } from "next/server";
import { recordBankPayment } from "@/services/payment.service";
import { ZodError } from "zod";
import { apiError } from "@/lib/api-error";
import { paymentSchema } from "@/lib/schemas";
import { withBusiness } from "@/lib/with-business";

export const POST = withBusiness(async (req: NextRequest) => {
  try {
    const body = paymentSchema.parse(await req.json());
    const result = await recordBankPayment(body);
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    if (error instanceof ZodError) return apiError(error, "Check the details and try again");
    return NextResponse.json(
      { success: false, error: error.message || "Failed to record payment" },
      { status: 500 }
    );
  }
});
