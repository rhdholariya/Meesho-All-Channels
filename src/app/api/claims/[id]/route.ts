import { NextRequest, NextResponse } from "next/server";
import { updateClaim } from "@/services/claim.service";
import { ZodError } from "zod";
import { apiError } from "@/lib/api-error";
import { claimChangesSchema } from "@/lib/schemas";
import { withBusiness } from "@/lib/with-business";

export const PUT = withBusiness(async (
  req: NextRequest,
  { params }: { params: { id: string } }
) => {
  try {
    const body = claimChangesSchema.parse(await req.json());
    const updated = await updateClaim({ id: params.id, ...body });
    return NextResponse.json({ success: true, claim: updated });
  } catch (error: any) {
    if (error instanceof ZodError) return apiError(error, "Check the details and try again");
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update claim" },
      { status: 500 }
    );
  }
});
