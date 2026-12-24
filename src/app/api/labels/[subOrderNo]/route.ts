import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async (_req: NextRequest, { params }: { params: { subOrderNo: string } }) => {
  try {
    const labels = await prisma.orderLabel.findMany({
      where: { subOrderNo: params.subOrderNo },
      select: { id: true, subOrderNo: true, awb: true, labelType: true, fileName: true, pageNumber: true, uploadedAt: true },
    });
    // Original shipment first, then exchanges.
    labels.sort((a, b) => Number(a.labelType === "Exchange") - Number(b.labelType === "Exchange") || +a.uploadedAt - +b.uploadedAt);
    return NextResponse.json({ success: true, labels });
  } catch (error: any) {
    console.error("Label Error:", error);
    return NextResponse.json({ success: false, error: "Failed to load the label" }, { status: 500 });
  }
});
