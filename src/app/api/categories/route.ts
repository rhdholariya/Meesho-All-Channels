import { NextRequest, NextResponse } from "next/server";
import { getCategories, createCategory } from "@/services/product.service";
import { ZodError } from "zod";
import { apiError } from "@/lib/api-error";
import { categorySchema } from "@/lib/schemas";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async () => {
  try {
    const categories = await getCategories();
    return NextResponse.json({ success: true, categories });
  } catch (error: any) {
    if (error instanceof ZodError) return apiError(error, "Check the details and try again");
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch categories" },
      { status: 500 }
    );
  }
});

export const POST = withBusiness(async (req: NextRequest) => {
  try {
    const { name, description } = categorySchema.parse(await req.json());
    const category = await createCategory(name, description);
    return NextResponse.json({ success: true, category });
  } catch (error: any) {
    if (error instanceof ZodError) return apiError(error, "Check the details and try again");
    return NextResponse.json(
      { success: false, error: error.message || "Failed to create category" },
      { status: 500 }
    );
  }
});
