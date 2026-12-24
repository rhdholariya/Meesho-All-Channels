import { NextRequest, NextResponse } from "next/server";
import { getUnknownSkus, mapUnknownSku } from "@/services/product.service";
import { ZodError } from "zod";
import { apiError } from "@/lib/api-error";
import { skuMappingSchema } from "@/lib/schemas";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async () => {
  try {
    const unknownSkus = await getUnknownSkus();
    return NextResponse.json({ success: true, unknownSkus });
  } catch (error: any) {
    if (error instanceof ZodError) return apiError(error, "Check the details and try again");
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch unknown SKUs" },
      { status: 500 }
    );
  }
});

export const POST = withBusiness(async (req: NextRequest) => {
  try {
    const { sku, productId } = skuMappingSchema.parse(await req.json());
    const result = await mapUnknownSku(sku, productId);
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    if (error instanceof ZodError) return apiError(error, "Check the details and try again");
    return NextResponse.json(
      { success: false, error: error.message || "Failed to map unknown SKU" },
      { status: 500 }
    );
  }
});
