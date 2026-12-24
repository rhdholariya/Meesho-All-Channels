import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { deleteFile, getFile } from "@/services/expense.service";
import { withBusiness } from "@/lib/with-business";

export const dynamic = "force-dynamic";

export const GET = withBusiness(async (_req: NextRequest, { params }: { params: { id: string } }) => {
  try {
    const file = await getFile(params.id);
    if (!file) return NextResponse.json({ success: false, error: "File not found" }, { status: 404 });
    return new NextResponse(new Uint8Array(file.data), {
      headers: {
        "Content-Type": file.mime,
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return apiError(error, "The file could not be loaded");
  }
});

export const DELETE = withBusiness(async (_req: NextRequest, { params }: { params: { id: string } }) => {
  try {
    await deleteFile(params.id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError(error, "The file could not be deleted");
  }
});
