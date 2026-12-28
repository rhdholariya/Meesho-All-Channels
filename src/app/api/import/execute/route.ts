import { NextRequest, NextResponse } from "next/server";
import { executeExcelImport } from "@/services/excel-import.service";
import { executeClaimImport, readClaimTickets } from "@/services/claim-import.service";
import { checkUpload, currentPlatform } from "@/lib/check-upload";
import { executeFlipkartImport } from "@/services/flipkart-import.service";
import { apiError } from "@/lib/api-error";
import { BusinessError, rememberSupplierId } from "@/services/business.service";
import { withBusiness } from "@/lib/with-business";

export const maxDuration = 60;

export const POST = withBusiness(async (req: NextRequest) => {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File;
    const selectedSheet = formData.get("selectedSheet") as string | undefined;
    const notes = formData.get("notes") as string | undefined;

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
      return NextResponse.json({ success: true, ...(await executeFlipkartImport(buffer, file.name, { notes })) });
    }

    const tickets = await readClaimTickets(buffer, file.name);
    if (tickets) {
      const result = await executeClaimImport(tickets, buffer.length);
      await rememberSupplierId(supplierId);
      return NextResponse.json({ success: true, ...result });
    }
    if (file.name.toLowerCase().endsWith(".csv")) {
      return NextResponse.json({ success: false, error: "This CSV is not a Meesho claim ticket file." }, { status: 400 });
    }

    const result = await executeExcelImport(buffer, file.name, {
      selectedSheet,
      notes,
    });

    if (result.newOrders + result.updatedOrders > 0) await rememberSupplierId(supplierId);
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    if (error instanceof BusinessError) return apiError(error, error.message);
    console.error("Execute Import Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to execute import" },
      { status: 500 }
    );
  }
});
