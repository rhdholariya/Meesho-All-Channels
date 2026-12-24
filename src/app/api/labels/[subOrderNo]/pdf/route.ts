import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

/** The PDF of one label. `?id=` picks the label, `?download=1` saves it instead of showing it. */
export const GET = withBusiness(async (req: NextRequest, { params }: { params: { subOrderNo: string } }) => {
  try {
    const id = req.nextUrl.searchParams.get("id");
    const label = id
      ? await prisma.orderLabel.findFirst({ where: { id, subOrderNo: params.subOrderNo } })
      : await prisma.orderLabel.findFirst({
          where: { subOrderNo: params.subOrderNo },
          orderBy: [{ labelType: "desc" }, { uploadedAt: "asc" }], // Original before Exchange
        });
    if (!label) return NextResponse.json({ success: false, error: "Label not found" }, { status: 404 });

    const name = `Label_${label.subOrderNo}${label.labelType === "Exchange" ? "_Exchange" : ""}.pdf`;
    const disposition = req.nextUrl.searchParams.get("download") ? "attachment" : "inline";
    return new NextResponse(new Uint8Array(label.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="${name}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error: any) {
    console.error("Label PDF Error:", error);
    return NextResponse.json({ success: false, error: "Failed to load the label" }, { status: 500 });
  }
});
