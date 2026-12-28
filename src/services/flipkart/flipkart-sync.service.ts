/**
 * Pulling Flipkart's reports on a schedule instead of downloading them by hand.
 *
 * NOT YET VERIFIED AGAINST THE LIVE API: the Self Access key for this account was still
 * waiting for Flipkart's approval when this was written, so no call here has run for real.
 *
 * The files the API returns are the same ones the Import page takes, so this fetches them
 * and hands each to the importer that already reads it. Nothing new parses anything.
 */

import prisma from "@/lib/prisma";
import { currentBusinessId } from "@/lib/business-context";
import { indiaToday } from "@/lib/payout-status";
import { BusinessError } from "@/services/business.service";
import { executeFlipkartImport } from "@/services/flipkart-import.service";
import {
  FLIPKART_REPORT_TYPES,
  FlipkartApiError,
  fetchReport,
  getAccessToken,
  type FlipkartReportType,
} from "@/services/flipkart/flipkart-api.service";

/** YYYY-MM-DD, n days before today in India. */
function daysAgo(n: number) {
  const date = new Date(new Date(indiaToday()).getTime() - n * 86_400_000);
  return date.toISOString().slice(0, 10);
}

/**
 * What to ask for, in the order the importers need it: orders before returns, because a
 * return attaches to an order that must already exist, and the money last.
 *
 * The windows follow Flipkart's own limits. The profit and loss report takes under 31 days
 * per request and will not cover the last few days at all, because Flipkart waits out the
 * 15-day return window before it will state a profit.
 */
const PLAN: { type: FlipkartReportType; label: string; from: () => string; to: () => string }[] = [
  { type: FLIPKART_REPORT_TYPES.orders, label: "Orders", from: () => daysAgo(7), to: () => indiaToday() },
  { type: FLIPKART_REPORT_TYPES.returns, label: "Returns", from: () => daysAgo(7), to: () => indiaToday() },
  { type: FLIPKART_REPORT_TYPES.profitAndLoss, label: "Profit and Loss", from: () => daysAgo(30), to: () => daysAgo(4) },
  { type: FLIPKART_REPORT_TYPES.settled, label: "Settled Transactions", from: () => daysAgo(30), to: () => indiaToday() },
];

export interface SyncOutcome {
  label: string;
  ok: boolean;
  detail: string;
  newOrders?: number;
  updatedOrders?: number;
}

/** The credentials of the business this request is for, or a message saying what is missing. */
async function credentialsFor(businessId: string) {
  const business = await prisma.business.findUniqueOrThrow({
    where: { id: businessId },
    select: {
      platform: true,
      businessName: true,
      flipkartApiKey: true,
      flipkartApiSecret: true,
      flipkartAccessToken: true,
      flipkartTokenExpiresAt: true,
    },
  });
  if (business.platform !== "FLIPKART") throw new BusinessError("Only a Flipkart business can sync from the Flipkart API.");
  if (!business.flipkartApiKey || !business.flipkartApiSecret) {
    throw new BusinessError("Add the Flipkart API key and secret under Settings first. They come from Manage Profile > Developer Access > Self Access in the Seller Hub.");
  }
  return business;
}

/** A token that is still good, or a fresh one. */
async function tokenFor(businessId: string) {
  const business = await credentialsFor(businessId);
  const cached = business.flipkartAccessToken;
  const expires = business.flipkartTokenExpiresAt;
  if (cached && expires && expires.getTime() > Date.now()) return cached;

  const token = await getAccessToken({ apiKey: business.flipkartApiKey!, apiSecret: business.flipkartApiSecret! });
  await prisma.business.update({
    where: { id: businessId },
    data: {
      flipkartAccessToken: token.accessToken,
      flipkartTokenExpiresAt: token.expiresAt,
      flipkartApiStatus: "ACTIVE",
      flipkartApiMessage: null,
    },
  });
  return token.accessToken;
}

/** Fetches a token and nothing else, so Settings can tell the seller where they stand. */
export async function checkFlipkartConnection(): Promise<{ ok: boolean; status: string; message: string }> {
  const businessId = currentBusinessId();
  try {
    await tokenFor(businessId);
    return { ok: true, status: "ACTIVE", message: "Connected. Flipkart issued a token." };
  } catch (error: any) {
    const pending = error instanceof FlipkartApiError && error.pendingApproval;
    const status = pending ? "PENDING_APPROVAL" : "ERROR";
    await prisma.business.update({
      where: { id: businessId },
      data: { flipkartApiStatus: status, flipkartApiMessage: String(error.message).slice(0, 500) },
    });
    return { ok: false, status, message: error.message };
  }
}

/**
 * Pulls every report and imports it. One report failing does not stop the rest: a seller is
 * better off with today's orders and no settlements than with nothing at all.
 */
export async function runFlipkartSync(): Promise<{ outcomes: SyncOutcome[]; logId: string }> {
  const businessId = currentBusinessId();
  const log = await prisma.meeshoSyncLog.create({ data: { syncType: "ALL", status: "RUNNING" } });
  const outcomes: SyncOutcome[] = [];
  let newOrders = 0;
  let updatedOrders = 0;
  let failures = 0;

  try {
    const token = await tokenFor(businessId);

    for (const step of PLAN) {
      try {
        const { fileName, buffer } = await fetchReport(token, step.type, step.from(), step.to());
        const result = await executeFlipkartImport(buffer, fileName, { notes: `Synced from the Flipkart API` });
        newOrders += result.newOrders;
        updatedOrders += result.updatedOrders;
        outcomes.push({
          label: step.label,
          ok: true,
          detail: `${result.totalRows} rows, ${result.newOrders} new, ${result.updatedOrders} updated`,
          newOrders: result.newOrders,
          updatedOrders: result.updatedOrders,
        });
      } catch (error: any) {
        failures++;
        // A report with nothing in it is normal, not a failure: Settled Transactions is
        // empty whenever Flipkart has paid nothing in the window.
        const empty = /nothing to import|no orders for its dates/i.test(error?.message ?? "");
        if (empty) failures--;
        outcomes.push({ label: step.label, ok: empty, detail: error?.message ?? "Failed" });
      }
    }

    await prisma.business.update({ where: { id: businessId }, data: { flipkartLastSyncAt: new Date() } });
    await prisma.meeshoSyncLog.update({
      where: { id: log.id },
      data: {
        status: failures === 0 ? "SUCCESS" : failures < PLAN.length ? "PARTIAL" : "FAILED",
        completedAt: new Date(),
        ordersSynced: newOrders + updatedOrders,
        failedCount: failures,
        errorDetails: JSON.stringify(outcomes).slice(0, 4000),
      },
    });
  } catch (error: any) {
    await prisma.meeshoSyncLog.update({
      where: { id: log.id },
      data: { status: "FAILED", completedAt: new Date(), failedCount: 1, errorMessage: String(error.message).slice(0, 500) },
    });
    throw error;
  }

  return { outcomes, logId: log.id };
}

/** Every Flipkart business that has asked to be synced on a schedule. */
export async function businessesToSync() {
  return prisma.business.findMany({
    where: { platform: "FLIPKART", flipkartAutoSyncEnabled: true, flipkartApiKey: { not: null } },
    select: { id: true, businessName: true },
  });
}
