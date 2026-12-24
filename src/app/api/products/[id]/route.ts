import { NextRequest, NextResponse } from "next/server";
import { updateProduct, deleteProduct } from "@/services/product.service";
import { withBusiness } from "@/lib/with-business";

export const PUT = withBusiness(async (
  req: NextRequest,
  { params }: { params: { id: string } }
) => {
  try {
    const body = await req.json();
    const updated = await updateProduct(params.id, body);
    return NextResponse.json({ success: true, product: updated });
  } catch (error: any) {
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
    return NextResponse.json(
      { success: false, error: error.message || "Failed to delete product" },
      { status: 500 }
    );
  }
});
