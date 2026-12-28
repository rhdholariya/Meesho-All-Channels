import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { apiError } from "@/lib/api-error";
import { checkLabelPlatform } from "@/lib/check-upload";
import { BusinessError } from "@/services/business.service";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_LABEL_BYTES = 2_000_000;

const bodySchema = z.object({
  labels: z
    .array(
      z.object({
        subOrderNo: z.string().regex(/^\d{15,20}_\d{1,3}$/),
        awb: z.string().regex(/^[A-Z0-9]{0,24}$/),
        labelType: z.enum(["Original", "Exchange"]),
        fileName: z.string().max(500),
        pageNumber: z.number().int().positive(),
        pdf: z.string().min(1),
      })
    )
    .min(1)
    .max(100),
});

/** Every stored label as [subOrderNo, awb], so tables know which numbers to link. */
export const GET = withBusiness(async () => {
  try {
    const rows = await prisma.orderLabel.findMany({ select: { subOrderNo: true, awb: true } });
    return NextResponse.json({ success: true, labels: rows.map((r) => [r.subOrderNo, r.awb]) });
  } catch (error: any) {
    console.error("Label List Error:", error);
    return NextResponse.json({ success: false, error: "Failed to load labels" }, { status: 500 });
  }
});

/** Saves a batch of one-page labels. Labels that already exist are left untouched. */
export const POST = withBusiness(async (req: NextRequest) => {
  try {
    await checkLabelPlatform();
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: "Invalid label data" }, { status: 400 });
    }
    const data = parsed.data.labels.map((l) => ({ ...l, pdf: Buffer.from(l.pdf, "base64") }));
    if (data.some((l) => l.pdf.length > MAX_LABEL_BYTES || l.pdf.subarray(0, 5).toString() !== "%PDF-")) {
      return NextResponse.json({ success: false, error: "A label is not a valid PDF" }, { status: 400 });
    }

    const subOrderNos = [...new Set(data.map((l) => l.subOrderNo))];
    const { count } = await prisma.orderLabel.createMany({ data, skipDuplicates: true });
    const orders = await prisma.order.findMany({
      where: { subOrderNo: { in: subOrderNos } },
      select: { subOrderNo: true },
    });
    return NextResponse.json({ success: true, saved: count, ordersFound: orders.map((o) => o.subOrderNo) });
  } catch (error: any) {
    if (error instanceof BusinessError) return apiError(error, error.message);
    console.error("Label Save Error:", error);
    return NextResponse.json({ success: false, error: "Failed to save labels" }, { status: 500 });
  }
});
