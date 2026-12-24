import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { deleteExpense, expenseSchema, saveExpense } from "@/services/expense.service";
import { withBusiness } from "@/lib/with-business";

export const PUT = withBusiness(async (req: NextRequest, { params }: { params: { id: string } }) => {
  try {
    return NextResponse.json({ success: true, expense: await saveExpense(expenseSchema.parse(await req.json()), params.id) });
  } catch (error) {
    return apiError(error, "The expense could not be saved");
  }
});

export const DELETE = withBusiness(async (_req: NextRequest, { params }: { params: { id: string } }) => {
  try {
    await deleteExpense(params.id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError(error, "The expense could not be deleted");
  }
});
