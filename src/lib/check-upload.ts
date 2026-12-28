import JSZip from "jszip";
import prisma from "@/lib/prisma";
import { canUploadLabels, canUploadReports, labelsNotSupported, uploadNotSupported, type Platform } from "@/lib/business";
import { currentBusinessId } from "@/lib/business-context";
import { BusinessError, checkReportOwner } from "@/services/business.service";

/** The channel of the business this request is for. */
export async function currentPlatform(): Promise<Platform> {
  const { platform } = await prisma.business.findUniqueOrThrow({ where: { id: currentBusinessId() }, select: { platform: true } });
  return platform as Platform;
}

/** Files can only go to a business whose channel the app can read. */
export async function checkPlatform() {
  const platform = await currentPlatform();
  if (!canUploadReports({ platform })) throw new BusinessError(uploadNotSupported({ platform }));
  return platform;
}

/** Meesho's browser sync belongs to Meesho businesses alone. */
export async function checkMeeshoOnly() {
  const platform = await currentPlatform();
  if (platform !== "MEESHO") throw new BusinessError("Only a Meesho business can be connected to the Meesho supplier panel.");
  return platform;
}

/** Labels are only read for channels whose label layout the app knows. */
export async function checkLabelPlatform() {
  const platform = await currentPlatform();
  if (!canUploadLabels({ platform })) throw new BusinessError(labelsNotSupported({ platform }));
  return platform;
}

/**
 * Refuses a report meant for another business. Looks inside a ZIP, because Meesho names the file in it too.
 *
 * Only Meesho puts the seller's number in its file names. A Flipkart report carries no seller
 * ID anywhere, so its import checks the SKUs against the chosen business instead.
 */
export async function checkUpload(fileName: string, buffer: Buffer) {
  const platform = await checkPlatform();
  if (platform !== "MEESHO") return null;

  const names = [fileName];
  if (/\.zip$/i.test(fileName)) {
    const zip = await JSZip.loadAsync(buffer).catch(() => null);
    if (!zip) throw new BusinessError("The ZIP file could not be opened");
    names.push(...Object.keys(zip.files));
  }
  return checkReportOwner(names);
}
