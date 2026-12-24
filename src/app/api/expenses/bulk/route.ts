import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { addSheetRows, bulkSchema } from "@/services/expense.service";
import { withBusiness } from "@/lib/with-business";

export const maxDuration = 60;

export const POST = withBusiness(async (req: NextRequest) => {
  try {
    return NextResponse.json({ success: true, added: await addSheetRows(bulkSchema.parse(await req.json())) });
  } catch (error) {
    return apiError(error, "The rows could not be saved, so nothing was added");
  }
});
