import { NextRequest, NextResponse } from "next/server";
import { runForBusiness } from "@/lib/business-context";
import { businessesToSync, runFlipkartSync } from "@/services/flipkart/flipkart-sync.service";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * The daily pull, called by the schedule in vercel.json.
 *
 * Vercel signs its own cron calls with CRON_SECRET when that variable is set. Without it
 * anyone who knows the path could start a sync, so the route refuses unless it is set and
 * matches: a public endpoint that hammers Flipkart on demand is worse than no schedule.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ success: false, error: "Set CRON_SECRET before the scheduled sync can run." }, { status: 503 });
  }
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ success: false, error: "Not authorised." }, { status: 401 });
  }

  const businesses = await businessesToSync();
  const results: { business: string; ok: boolean; detail: string }[] = [];

  for (const business of businesses) {
    try {
      const { outcomes } = await runForBusiness(business.id, () => runFlipkartSync());
      const failed = outcomes.filter((o) => !o.ok);
      results.push({
        business: business.businessName,
        ok: failed.length === 0,
        detail: failed.length ? failed.map((o) => `${o.label}: ${o.detail}`).join("; ") : outcomes.map((o) => `${o.label}: ${o.detail}`).join("; "),
      });
    } catch (error: any) {
      results.push({ business: business.businessName, ok: false, detail: error?.message ?? "Failed" });
    }
  }

  return NextResponse.json({ success: true, ran: businesses.length, results });
}
