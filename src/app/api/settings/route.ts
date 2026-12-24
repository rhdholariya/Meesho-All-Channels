import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { getBusinessSettings, settingsSchema, updateBusinessSettings } from "@/services/settings.service";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async () => {
  try {
    const settings = await getBusinessSettings();
    return NextResponse.json({ success: true, settings });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch settings" },
      { status: 500 }
    );
  }
});

export const PUT = withBusiness(async (req: NextRequest) => {
  try {
    const updated = await updateBusinessSettings(settingsSchema.parse(await req.json()));
    return NextResponse.json({ success: true, settings: updated });
  } catch (error) {
    return apiError(error, "Failed to update settings");
  }
});
