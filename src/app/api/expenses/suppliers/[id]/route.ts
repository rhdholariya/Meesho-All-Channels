import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { deleteSupplier, saveSupplier, supplierSchema } from "@/services/expense.service";
import { withBusiness } from "@/lib/with-business";

export const PUT = withBusiness(async (req: NextRequest, { params }: { params: { id: string } }) => {
  try {
    return NextResponse.json({ success: true, supplier: await saveSupplier(supplierSchema.parse(await req.json()), params.id) });
  } catch (error) {
    return apiError(error, "The supplier could not be saved");
  }
});

export const DELETE = withBusiness(async (_req: NextRequest, { params }: { params: { id: string } }) => {
  try {
    await deleteSupplier(params.id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError(error, "The supplier could not be deleted");
  }
});
