import { NextResponse } from "next/server";
import { getImportHistory } from "@/services/excel-import.service";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async () => {
  try {
    const batches = await getImportHistory();
    return NextResponse.json({ success: true, batches });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch import history" },
      { status: 500 }
    );
  }
});
