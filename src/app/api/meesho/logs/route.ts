import { NextRequest, NextResponse } from "next/server";
import {
  getMeeshoSyncLogs,
  getMeeshoSyncDashboardMetrics,
} from "@/services/meesho/meesho-sync.service";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async (req: NextRequest) => {
  try {
    const { searchParams } = new URL(req.url);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "20")));
    const page = Math.max(1, parseInt(searchParams.get("page") || "1"));
    const offset = (page - 1) * limit;

    const [logsResult, metrics] = await Promise.all([
      getMeeshoSyncLogs({ limit, offset }),
      getMeeshoSyncDashboardMetrics(),
    ]);

    return NextResponse.json({
      success: true,
      total: logsResult.total,
      page,
      limit,
      logs: logsResult.logs,
      metrics,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch sync logs" },
      { status: 500 }
    );
  }
});
