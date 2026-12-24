import { NextRequest, NextResponse } from "next/server";
import { updateClaim } from "@/services/claim.service";
import { withBusiness } from "@/lib/with-business";

export const PUT = withBusiness(async (
  req: NextRequest,
  { params }: { params: { id: string } }
) => {
  try {
    const body = await req.json();
    const updated = await updateClaim({ id: params.id, ...body });
    return NextResponse.json({ success: true, claim: updated });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update claim" },
      { status: 500 }
    );
  }
});
