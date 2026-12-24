import { NextRequest, NextResponse } from "next/server";
import { getUnknownSkus, mapUnknownSku } from "@/services/product.service";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async () => {
  try {
    const unknownSkus = await getUnknownSkus();
    return NextResponse.json({ success: true, unknownSkus });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch unknown SKUs" },
      { status: 500 }
    );
  }
});

export const POST = withBusiness(async (req: NextRequest) => {
  try {
    const { sku, productId } = await req.json();
    if (!sku || !productId) {
      return NextResponse.json(
        { success: false, error: "sku and productId are required" },
        { status: 400 }
      );
    }
    const result = await mapUnknownSku(sku, productId);
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to map unknown SKU" },
      { status: 500 }
    );
  }
});
