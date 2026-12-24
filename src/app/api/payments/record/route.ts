import { NextRequest, NextResponse } from "next/server";
import { recordBankPayment } from "@/services/payment.service";
import { withBusiness } from "@/lib/with-business";

export const POST = withBusiness(async (req: NextRequest) => {
  try {
    const body = await req.json();
    const result = await recordBankPayment(body);
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to record payment" },
      { status: 500 }
    );
  }
});
