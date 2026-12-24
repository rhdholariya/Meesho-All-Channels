import prisma from "@/lib/prisma";
import { currentBusinessId } from "@/lib/business-context";
import { MeeshoBrowserService, MeeshoSessionExpiredError } from "./meesho-browser.service";
import { recordMeeshoPayouts } from "./meesho-payout.service";
import { checkReportOwner, rememberSupplierId } from "@/services/business.service";
import { executeExcelImport } from "@/services/excel-import.service";

export interface SyncResult {
  logId: string;
  status: "SUCCESS" | "PARTIAL" | "FAILED";
  ordersSynced: number;
  paymentsSynced: number;
  returnsSynced: number;
  claimsSynced: number;
  failedCount: number;
  message: string;
  durationMs: number;
}

/**
 * Orchestrates full synchronization between Meesho Seller Panel and local database
 */
export async function runMeeshoSync(options?: {
  syncType?: "MANUAL" | "SCHEDULED" | "ORDERS" | "PAYMENTS" | "RETURNS" | "ALL";
}): Promise<SyncResult> {
  const syncType = options?.syncType || "MANUAL";
  const startTime = Date.now();

  // 1. Create a running sync log
  const syncLog = await prisma.meeshoSyncLog.create({
    data: {
      syncType,
      status: "RUNNING",
      startedAt: new Date(),
    },
  });

  const browserService = new MeeshoBrowserService();
  let ordersCount = 0;
  let paymentsCount = 0;
  let returnsCount = 0;
  let claimsCount = 0;
  let failedCount = 0;
  let errorDetails: string[] = [];

  try {
    // 2. Initialize authenticated headless browser
    await browserService.init();

    // 3. Download Orders & Settlements report
    console.log(`[Meesho Sync Job #${syncLog.id}] Attempting Orders report download...`);
    const ordersReport = await browserService.downloadOrdersReport();

    if (ordersReport && ordersReport.buffer.length > 0) {
      console.log(`[Meesho Sync Job #${syncLog.id}] Ingesting report (${ordersReport.buffer.length} bytes): ${ordersReport.filename}`);
      // Stops everything when the saved login belongs to another business.
      const supplierId = await checkReportOwner([ordersReport.filename]);
      const importResult = await executeExcelImport(
        ordersReport.buffer,
        ordersReport.filename
      );

      ordersCount += importResult.newOrders + importResult.updatedOrders;
      if (ordersCount > 0) await rememberSupplierId(supplierId);
      if (importResult.errors && importResult.errors.length > 0) {
        errorDetails.push(...importResult.errors);
        failedCount += importResult.errors.length;
      }
    } else {
      console.log(`[Meesho Sync Job #${syncLog.id}] No ready orders report file returned.`);
    }

    // 4. Fetch Completed Bank Payments (NEFT IDs, dates, verified amounts)
    try {
      console.log(`[Meesho Sync Job #${syncLog.id}] Fetching completed bank payouts...`);
      const completedPayments = await browserService.fetchCompletedPayments();
      
      const payouts = await recordMeeshoPayouts(completedPayments);
      paymentsCount = payouts.saved;
      failedCount += payouts.errors.length;
      errorDetails.push(...payouts.errors);
    } catch (payErr: any) {
      console.warn(`[Meesho Sync Job #${syncLog.id}] Payment fetch error:`, payErr.message);
      failedCount++;
      errorDetails.push(`Payouts: ${payErr.message}`);
    }

    // 5. Fetch Active Return & RTO Tracking
    try {
      console.log(`[Meesho Sync Job #${syncLog.id}] Fetching active returns & RTOs...`);
      const activeReturns = await browserService.fetchActiveReturns();

      if (activeReturns && activeReturns.length > 0) {
        for (const ret of activeReturns) {
          const existingOrder = await prisma.order.findFirst({
            where: { subOrderNo: ret.subOrderNo },
          });

          if (existingOrder) {
            await prisma.order.update({
              where: { id: existingOrder.id },
              data: {
                returnStatus: ret.returnType,
                courierName: ret.courierPartner || existingOrder.courierName,
                awbNumber: ret.awbNumber || existingOrder.awbNumber,
              },
            });
            returnsCount++;
          }
        }
      }
    } catch (retErr: any) {
      console.warn(`[Meesho Sync Job #${syncLog.id}] Return tracking fetch error:`, retErr.message);
    }

    // 6. Update summary & sync log
    const durationMs = Date.now() - startTime;
    const finalStatus = failedCount > 0 && ordersCount === 0 ? "FAILED" : failedCount > 0 ? "PARTIAL" : "SUCCESS";

    await prisma.meeshoSyncLog.update({
      where: { id: syncLog.id },
      data: {
        status: finalStatus,
        completedAt: new Date(),
        ordersSynced: ordersCount,
        paymentsSynced: paymentsCount,
        returnsSynced: returnsCount,
        claimsSynced: claimsCount,
        failedCount,
        errorDetails: errorDetails.length > 0 ? JSON.stringify(errorDetails) : null,
      },
    });

    // Update settings timestamp
    await prisma.business.update({
      where: { id: currentBusinessId() },
      data: {
        meeshoLastSyncAt: new Date(),
        meeshoSessionStatus: "ACTIVE",
      },
    });

    return {
      logId: syncLog.id,
      status: finalStatus,
      ordersSynced: ordersCount,
      paymentsSynced: paymentsCount,
      returnsSynced: returnsCount,
      claimsSynced: claimsCount,
      failedCount,
      message: `Synchronization completed in ${(durationMs / 1000).toFixed(1)}s. ${ordersCount} orders, ${paymentsCount} new payouts, and ${returnsCount} returns synchronized.`,
      durationMs,
    };
  } catch (error: any) {
    const durationMs = Date.now() - startTime;
    const isSessionExpired = error instanceof MeeshoSessionExpiredError;

    const errorMsg = error.message || "Synchronization encountered an unexpected error.";
    console.error(`[Meesho Sync Job #${syncLog.id}] Error:`, error);

    await prisma.meeshoSyncLog.update({
      where: { id: syncLog.id },
      data: {
        status: "FAILED",
        completedAt: new Date(),
        errorMessage: isSessionExpired
          ? "Meesho session expired. Please re-authenticate."
          : errorMsg,
        errorDetails: JSON.stringify({ error: errorMsg, stack: error.stack }),
      },
    });

    if (isSessionExpired) {
      await prisma.business.update({
        where: { id: currentBusinessId() },
        data: { meeshoSessionStatus: "EXPIRED" },
      });
    }

    return {
      logId: syncLog.id,
      status: "FAILED",
      ordersSynced: ordersCount,
      paymentsSynced: paymentsCount,
      returnsSynced: returnsCount,
      claimsSynced: claimsCount,
      failedCount: failedCount + 1,
      message: errorMsg,
      durationMs,
    };
  } finally {
    await browserService.close();
  }
}

/**
 * Returns sync history logs with pagination
 */
export async function getMeeshoSyncLogs(options?: {
  limit?: number;
  offset?: number;
}) {
  const limit = options?.limit || 20;
  const offset = options?.offset || 0;

  const [total, logs] = await Promise.all([
    prisma.meeshoSyncLog.count(),
    prisma.meeshoSyncLog.findMany({
      orderBy: { startedAt: "desc" },
      take: limit,
      skip: offset,
    }),
  ]);

  return { total, logs };
}

/**
 * Returns overall sync dashboard metrics
 */
export async function getMeeshoSyncDashboardMetrics() {
  const [totalLogs, successLogs, lastSuccessLog, totals] = await Promise.all([
    prisma.meeshoSyncLog.count(),
    prisma.meeshoSyncLog.count({ where: { status: { in: ["SUCCESS", "PARTIAL"] } } }),
    prisma.meeshoSyncLog.findFirst({
      where: { status: { in: ["SUCCESS", "PARTIAL"] } },
      orderBy: { completedAt: "desc" },
    }),
    prisma.meeshoSyncLog.aggregate({
      _sum: {
        ordersSynced: true,
        paymentsSynced: true,
        returnsSynced: true,
        claimsSynced: true,
        failedCount: true,
      },
    }),
  ]);

  return {
    totalLogs,
    successLogs,
    lastSuccessfulSync: lastSuccessLog?.completedAt || null,
    totalOrdersSynced: totals._sum.ordersSynced || 0,
    totalPaymentsSynced: totals._sum.paymentsSynced || 0,
    totalReturnsSynced: totals._sum.returnsSynced || 0,
    totalClaimsSynced: totals._sum.claimsSynced || 0,
    totalFailedCount: totals._sum.failedCount || 0,
  };
}
