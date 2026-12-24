import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { fileType, MAX_FILE_BYTES } from "@/lib/expenses";
import { addFile, ExpenseError } from "@/services/expense.service";
import { withBusiness } from "@/lib/with-business";

export const maxDuration = 60;

/** Saves one GST bill, or one payment screenshot when `paymentId` is given. */
export const POST = withBusiness(async (req: NextRequest) => {
  try {
    const form = await req.formData();
    const file = form.get("file");
    const expenseId = form.get("expenseId");
    const paymentId = form.get("paymentId");
    if (!(file instanceof File) || typeof expenseId !== "string") throw new ExpenseError("Choose a file");
    if (file.size > MAX_FILE_BYTES) throw new ExpenseError("The file is larger than 4 MB");
    const data = Buffer.from(await file.arrayBuffer());
    const mime = fileType(data);
    if (!mime) throw new ExpenseError("Only PDF, JPG, PNG and WebP files are supported");
    const saved = await addFile({ expenseId, paymentId: typeof paymentId === "string" && paymentId ? paymentId : null, name: file.name.slice(-200) || "file", mime, data });
    return NextResponse.json({ success: true, file: saved });
  } catch (error) {
    return apiError(error, "The file could not be saved");
  }
});
