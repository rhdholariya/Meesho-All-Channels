import JSZip from "jszip";
import prisma from "@/lib/prisma";
import { canUploadReports, uploadNotSupported, type Platform } from "@/lib/business";
import { currentBusinessId } from "@/lib/business-context";
import { BusinessError, checkReportOwner } from "@/services/business.service";

/** Files can only go to a business whose platform the app can read. */
export async function checkPlatform() {
  const { platform } = await prisma.business.findUniqueOrThrow({ where: { id: currentBusinessId() }, select: { platform: true } });
  const business = { platform: platform as Platform };
  if (!canUploadReports(business)) throw new BusinessError(uploadNotSupported(business));
}

/** Refuses a report meant for another business. Looks inside a ZIP, because Meesho names the file in it too. */
export async function checkUpload(fileName: string, buffer: Buffer) {
  await checkPlatform();
  const names = [fileName];
  if (/\.zip$/i.test(fileName)) {
    const zip = await JSZip.loadAsync(buffer).catch(() => null);
    if (!zip) throw new BusinessError("The ZIP file could not be opened");
    names.push(...Object.keys(zip.files));
  }
  return checkReportOwner(names);
}
