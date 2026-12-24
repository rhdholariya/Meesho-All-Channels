import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { BUSINESS_HEADER, BUSINESS_PARAM } from "@/lib/business";
import { runForBusiness } from "@/lib/business-context";

/** Businesses are never deleted, so an id only needs checking once. */
const known = new Set<string>();

/** Wraps an API route so it only ever sees the business named in the request. */
export function withBusiness<C = { params: Record<string, string> }>(handler: (req: NextRequest, ctx: C) => Promise<Response>) {
  return async (req: NextRequest, ctx: C): Promise<Response> => {
    const id = req.headers.get(BUSINESS_HEADER) || req.nextUrl.searchParams.get(BUSINESS_PARAM);
    if (!id) return NextResponse.json({ success: false, error: "Choose a business first." }, { status: 400 });
    try {
      if (!known.has(id)) {
        if (!(await prisma.business.findUnique({ where: { id }, select: { id: true } }))) {
          return NextResponse.json({ success: false, error: "This business was not found." }, { status: 404 });
        }
        known.add(id);
      }
    } catch (error) {
      console.error("Business check failed:", error);
      return NextResponse.json({ success: false, error: "Could not reach the database. Please try again." }, { status: 503 });
    }
    return runForBusiness(id, () => handler(req, ctx));
  };
}
