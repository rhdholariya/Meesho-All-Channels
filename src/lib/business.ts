/** Rules about businesses that both the browser and the server use. No database access here. */

export const PLATFORMS = ["MEESHO", "FLIPKART"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_NAMES: Record<Platform, string> = { MEESHO: "Meesho", FLIPKART: "Flipkart" };

export interface Business {
  id: string;
  businessName: string;
  platform: Platform;
  supplierId: string | null;
  ownerName: string;
  city: string;
  businessGstin: string | null;
}

/** Header (and query parameter, for plain links) that says which business a request is for. */
export const BUSINESS_HEADER = "x-business-id";
export const BUSINESS_PARAM = "business";

/** "Ruhi Enterprise (Meesho)": one name can exist on both platforms. */
export const businessLabel = (b: Pick<Business, "businessName" | "platform">) => `${b.businessName} (${PLATFORM_NAMES[b.platform]})`;

/** Only Meesho files can be read today. Another platform's figures must never be guessed. */
export const canUploadReports = (b: Pick<Business, "platform">) => b.platform === "MEESHO";

export const uploadNotSupported = (b: Pick<Business, "platform">) =>
  `${PLATFORM_NAMES[b.platform]} files cannot be read yet. Only Meesho reports and labels can be uploaded.`;

/**
 * The Meesho supplier ID in a report's file name, for example
 * "5132460_SP_ORDER_ADS_....xlsx", "Supplier-5132460_Status-all_....csv" or "Orders_2026-11-01_..._5132460.csv".
 */
export function supplierIdOf(fileName: string): string | null {
  const name = fileName.split(/[\\/]/).pop() ?? "";
  const match =
    name.match(/^(\d{5,10})_SP_/i) ?? name.match(/^supplier-(\d{5,10})(?!\d)/i) ?? name.match(/^orders_.*_(\d{5,10})\.(?:csv|xlsx)$/i);
  return match?.[1] ?? null;
}

/** Why a file must not go into this business, or null when nothing is wrong. */
export function wrongBusiness(
  fileSupplierId: string | null,
  target: Pick<Business, "id" | "businessName" | "platform" | "supplierId">,
  owner: Pick<Business, "id" | "businessName" | "platform"> | null
): string | null {
  if (!fileSupplierId) return null;
  if (owner && owner.id !== target.id) {
    return `This file belongs to ${businessLabel(owner)} (supplier ID ${fileSupplierId}), not ${businessLabel(target)}. Nothing was imported.`;
  }
  if (target.supplierId && target.supplierId !== fileSupplierId) {
    return `This file is from supplier ID ${fileSupplierId}, but ${businessLabel(target)} uses ${target.supplierId}. Nothing was imported.`;
  }
  return null;
}
