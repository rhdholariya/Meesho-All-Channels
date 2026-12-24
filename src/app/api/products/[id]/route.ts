import { NextRequest, NextResponse } from "next/server";
import { updateProduct, deleteProduct } from "@/services/product.service";
import { ZodError } from "zod";
import { apiError } from "@/lib/api-error";
import { productChangesSchema } from "@/lib/schemas";
import { withBusiness } from "@/lib/with-business";

export const PUT = withBusiness(async (
  req: NextRequest,
  { params }: { params: { id: string } }
) => {
  try {
    const body = productChangesSchema.parse(await req.json());
    const updated = await updateProduct(params.id, body);
    return NextResponse.json({ success: true, product: updated });
  } catch (error: any) {
    if (error instanceof ZodError) return apiError(error, "Check the details and try again");
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update product" },
      { status: 500 }
    );
  }
});

export const DELETE = withBusiness(async (
  req: NextRequest,
  { params }: { params: { id: string } }
) => {
  try {
    await deleteProduct(params.id);
    return NextResponse.json({ success: true, message: "Product deleted" });
  } catch (error: any) {
    if (error instanceof ZodError) return apiError(error, "Check the details and try again");
    return NextResponse.json(
      { success: false, error: error.message || "Failed to delete product" },
      { status: 500 }
    );
  }
});
