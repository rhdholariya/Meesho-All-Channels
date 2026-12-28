import { NextRequest, NextResponse } from "next/server";
import { previewExcelImport } from "@/services/excel-import.service";
import { previewClaimTickets, readClaimTickets } from "@/services/claim-import.service";
import { apiError } from "@/lib/api-error";
import { BusinessError } from "@/services/business.service";
import { checkUpload, currentPlatform } from "@/lib/check-upload";
import { withBusiness } from "@/lib/with-business";
import { previewFlipkartImport } from "@/services/flipkart-import.service";

export const POST = withBusiness(async (req: NextRequest) => {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return NextResponse.json(
        { success: false, error: "No file uploaded" },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const supplierId = await checkUpload(file.name, buffer);

    if ((await currentPlatform()) === "FLIPKART") {
      return NextResponse.json({ success: true, ...(await previewFlipkartImport(buffer, file.name)) });
    }

    const tickets = await readClaimTickets(buffer, file.name);
    if (tickets) {
      return NextResponse.json({ success: true, newSupplierId: supplierId, ...(await previewClaimTickets(tickets)) });
    }
    // An order CSV has no settlement amounts, so importing it would overwrite real ones with estimates
    if (file.name.toLowerCase().endsWith(".csv")) {
      return NextResponse.json(
        { success: false, error: "This CSV is not a Meesho claim ticket file. For orders and payments, upload the Excel or ZIP report." },
        { status: 400 }
      );
    }

    const result = await previewExcelImport(buffer, file.name);
    return NextResponse.json({ success: true, newSupplierId: supplierId, ...result });
  } catch (error: any) {
    if (error instanceof BusinessError) return apiError(error, error.message);
    console.error("Preview Import Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to preview import" },
      { status: 500 }
    );
  }
});
