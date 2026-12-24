import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { currentBusinessId } from "@/lib/business-context";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async () => {
  try {
    const settings = await prisma.business.findUnique({
      where: { id: currentBusinessId() },
      select: {
        businessName: true,
        meeshoConnected: true,
        meeshoSessionStatus: true,
        meeshoSellerName: true,
        meeshoLastSyncAt: true,
        meeshoAutoSyncEnabled: true,
        meeshoSyncIntervalHours: true,
      },
    });

    return NextResponse.json({
      success: true,
      config: {
        autoSyncEnabled: settings?.meeshoAutoSyncEnabled ?? false,
        syncIntervalHours: settings?.meeshoSyncIntervalHours ?? 6,
        lastSyncAt: settings?.meeshoLastSyncAt ?? null,
        sellerName: settings?.meeshoSellerName ?? settings?.businessName ?? "",
        connected: settings?.meeshoConnected ?? false,
        sessionStatus: settings?.meeshoSessionStatus ?? "DISCONNECTED",
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch Meesho config" },
      { status: 500 }
    );
  }
});

export const PUT = withBusiness(async (req: NextRequest) => {
  try {
    const body = await req.json();
    const { autoSyncEnabled, syncIntervalHours } = body;

    const updated = await prisma.business.update({
      where: { id: currentBusinessId() },
      data: {
        ...(typeof autoSyncEnabled === "boolean" && {
          meeshoAutoSyncEnabled: autoSyncEnabled,
        }),
        ...(typeof syncIntervalHours === "number" && {
          meeshoSyncIntervalHours: Math.max(1, Math.min(72, syncIntervalHours)),
        }),
      },
    });

    return NextResponse.json({
      success: true,
      config: {
        autoSyncEnabled: updated.meeshoAutoSyncEnabled,
        syncIntervalHours: updated.meeshoSyncIntervalHours,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update Meesho config" },
      { status: 500 }
    );
  }
});
