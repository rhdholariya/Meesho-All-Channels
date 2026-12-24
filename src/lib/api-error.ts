import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { BusinessError } from "@/services/business.service";
import { ExpenseError } from "@/services/expense.service";

/** Turns a failed request into a message the person can act on, without leaking internals. */
export function apiError(error: unknown, fallback: string) {
  if (error instanceof ZodError) return NextResponse.json({ success: false, error: error.issues[0]?.message ?? fallback }, { status: 400 });
  if (error instanceof ExpenseError || error instanceof BusinessError) return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  if (error instanceof SyntaxError) return NextResponse.json({ success: false, error: "The request could not be read" }, { status: 400 });
  console.error(fallback, error);
  return NextResponse.json({ success: false, error: fallback }, { status: 500 });
}
