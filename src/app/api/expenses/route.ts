import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { expenseSchema, listExpenses, listSuppliers, meeshoReceived, saveExpense } from "@/services/expense.service";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async () => {
  try {
    const [expenses, suppliers, received] = await Promise.all([listExpenses(), listSuppliers(), meeshoReceived()]);
    return NextResponse.json({ success: true, expenses, suppliers, received });
  } catch (error) {
    return apiError(error, "Expenses could not be loaded");
  }
});

export const POST = withBusiness(async (req: NextRequest) => {
  try {
    return NextResponse.json({ success: true, expense: await saveExpense(expenseSchema.parse(await req.json())) });
  } catch (error) {
    return apiError(error, "The expense could not be saved");
  }
});
