import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { createBusiness, listBusinesses, newBusinessSchema } from "@/services/business.service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ success: true, businesses: await listBusinesses() });
  } catch (error) {
    return apiError(error, "Your businesses could not be loaded");
  }
}

export async function POST(req: NextRequest) {
  try {
    return NextResponse.json({ success: true, business: await createBusiness(newBusinessSchema.parse(await req.json())) });
  } catch (error) {
    return apiError(error, "The business could not be added");
  }
}
