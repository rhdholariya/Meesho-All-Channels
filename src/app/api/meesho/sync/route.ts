import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { runMeeshoSync } from "@/services/meesho/meesho-sync.service";
import {
  getMeeshoSessionStatus,
  isMeeshoAutomationUnavailable,
  MEESHO_UNAVAILABLE_MESSAGE,
} from "@/services/meesho/meesho-auth.service";
import { checkMeeshoOnly } from "@/lib/check-upload";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async () => {
  try {
    const session = await getMeeshoSessionStatus();
    const latestLog = await prisma.meeshoSyncLog.findFirst({
      orderBy: { startedAt: "desc" },
    });

    const isRunning = latestLog?.status === "RUNNING";

    return NextResponse.json({
      success: true,
      isRunning,
      session,
      latestLog,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch sync status" },
      { status: 500 }
    );
  }
});

export const POST = withBusiness(async (req: NextRequest) => {
  try {
    if (isMeeshoAutomationUnavailable()) {
      return NextResponse.json(
        { success: false, error: MEESHO_UNAVAILABLE_MESSAGE },
        { status: 501 }
      );
    }

    await checkMeeshoOnly();
    const session = await getMeeshoSessionStatus();

    if (!session.connected && !session.hasSessionFile) {
      return NextResponse.json(
        {
          success: false,
          error: "Meesho account is not connected. Please connect your seller account first.",
        },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const syncType = body.syncType || "MANUAL";

    // Check if another sync is currently running (with 10-minute stale guard)
    const runningLog = await prisma.meeshoSyncLog.findFirst({
      where: {
        status: "RUNNING",
        startedAt: {
          gte: new Date(Date.now() - 10 * 60 * 1000), // 10 minutes ago
        },
      },
    });

    if (runningLog) {
      return NextResponse.json(
        {
          success: false,
          error: "A synchronization is already running. Please wait for it to finish.",
          runningLogId: runningLog.id,
        },
        { status: 409 }
      );
    }

    const result = await runMeeshoSync({ syncType });
    return NextResponse.json({ success: true, result });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Sync execution failed" },
      { status: 500 }
    );
  }
});
