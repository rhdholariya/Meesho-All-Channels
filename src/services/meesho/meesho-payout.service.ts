import prisma from "@/lib/prisma";
import { isRealText } from "@/lib/validation";
import type { CompletedPaymentRecord } from "./meesho-browser.service";

/**
 * Saves Meesho bank transfers. A transfer is a total for many orders, so it must not be
 * booked against any one order; order-level receipts come from reports and bank reconciliation.
 * Safe to run repeatedly: transfers already saved are skipped.
 */
export async function recordMeeshoPayouts(payments: CompletedPaymentRecord[]) {
  const errors: string[] = [];
  const data = [];
  for (const p of payments) {
    const payoutDate = new Date(p.date_iso || p.date);
    if (!isRealText(p.transferId, 80) || !Number.isFinite(p.netAmount) || isNaN(payoutDate.getTime())) {
      errors.push(`Payout skipped, missing or invalid data: ${p.transferId || "no transfer ID"} (${p.date})`);
      continue;
    }
    data.push({
      transferId: p.transferId,
      payoutDate,
      netAmount: p.netAmount,
      netOrderAmount: Number.isFinite(p.netOrderAmount) ? p.netOrderAmount : null,
      headerAmount: p.headerAmount ?? null,
    });
  }
  const { count } = await prisma.meeshoPayout.createMany({ data, skipDuplicates: true });
  return { saved: count, errors };
}
