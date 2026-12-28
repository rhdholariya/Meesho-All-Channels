import { NextRequest, NextResponse } from "next/server";
import {
  getMeeshoSessionStatus,
  startInteractiveLogin,
  disconnectMeesho,
  checkSessionValidity,
  isMeeshoAutomationUnavailable,
  MEESHO_UNAVAILABLE_MESSAGE,
} from "@/services/meesho/meesho-auth.service";
import { checkMeeshoOnly } from "@/lib/check-upload";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async () => {
  try {
    const status = await getMeeshoSessionStatus();
    return NextResponse.json({ success: true, ...status });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to get Meesho status" },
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
    const body = await req.json().catch(() => ({}));
    const action = body.action || "connect";

    if (action === "connect") {
      // Launch interactive login window
      const result = await startInteractiveLogin();
      return NextResponse.json(result);
    } else if (action === "disconnect") {
      const result = await disconnectMeesho();
      return NextResponse.json(result);
    } else if (action === "check") {
      const result = await checkSessionValidity();
      return NextResponse.json({ success: true, ...result });
    }

    return NextResponse.json(
      { success: false, error: `Invalid action: ${action}` },
      { status: 400 }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Authentication action failed" },
      { status: 500 }
    );
  }
});
