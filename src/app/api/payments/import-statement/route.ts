import { NextRequest, NextResponse } from "next/server";
import { reconcileBankStatement, BankStatementTransaction } from "@/services/payment.service";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const maxDuration = 60;

export const POST = withBusiness(async (req: NextRequest) => {
  try {
    const body = await req.json();

    let transactions: BankStatementTransaction[] = [];

    // Support both direct transaction array or raw text / CSV lines
    if (Array.isArray(body.transactions)) {
      transactions = body.transactions;
    } else if (typeof body.rawText === "string") {
      const lines = body.rawText.split("\n").filter((l: string) => l.trim().length > 0);
      for (const line of lines) {
        // Simple comma or tab separated parsing: Date, Narration, Ref, CreditAmount
        const parts = line.split(/[,\t]/).map((p: string) => p.trim());
        if (parts.length >= 3) {
          const date = parts[0];
          const narration = parts[1];
          const creditAmount = parseFloat(parts[parts.length - 1].replace(/[₹,]/g, ""));
          const referenceNo = parts.length >= 4 ? parts[2] : "";

          if (!isNaN(creditAmount) && creditAmount > 0) {
            transactions.push({
              date: date || new Date(),
              narration,
              referenceNo,
              creditAmount,
            });
          }
        }
      }
    }

    if (transactions.length === 0) {
      return NextResponse.json(
        { success: false, error: "No valid bank statement transactions found to reconcile" },
        { status: 400 }
      );
    }

    const result = await reconcileBankStatement(transactions);

    return NextResponse.json({
      success: true,
      result,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to process bank statement import" },
      { status: 500 }
    );
  }
});
