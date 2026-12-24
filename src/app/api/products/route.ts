import { NextRequest, NextResponse } from "next/server";
import { getProducts, createProduct } from "@/services/product.service";
import { ZodError } from "zod";
import { apiError } from "@/lib/api-error";
import { newProductSchema } from "@/lib/schemas";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async (req: NextRequest) => {
  try {
    const { searchParams } = new URL(req.url);
    const categoryId = searchParams.get("categoryId") || undefined;
    const search = searchParams.get("search") || undefined;
    const activeOnly = searchParams.get("activeOnly") === "true";

    const products = await getProducts({ categoryId, search, activeOnly });
    return NextResponse.json({ success: true, products });
  } catch (error: any) {
    if (error instanceof ZodError) return apiError(error, "Check the details and try again");
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch products" },
      { status: 500 }
    );
  }
});

export const POST = withBusiness(async (req: NextRequest) => {
  try {
    const body = newProductSchema.parse(await req.json());
    const product = await createProduct(body);
    return NextResponse.json({ success: true, product });
  } catch (error: any) {
    if (error instanceof ZodError) return apiError(error, "Check the details and try again");
    return NextResponse.json(
      { success: false, error: error.message || "Failed to create product" },
      { status: 500 }
    );
  }
});
