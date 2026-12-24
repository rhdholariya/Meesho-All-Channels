import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { saveSupplier, supplierSchema } from "@/services/expense.service";
import { withBusiness } from "@/lib/with-business";

export const POST = withBusiness(async (req: NextRequest) => {
  try {
    return NextResponse.json({ success: true, supplier: await saveSupplier(supplierSchema.parse(await req.json())) });
  } catch (error) {
    return apiError(error, "The supplier could not be saved");
  }
});
