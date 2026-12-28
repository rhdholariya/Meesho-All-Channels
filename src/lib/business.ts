/** Rules about businesses that both the browser and the server use. No database access here. */

import { CHANNELS, PLATFORMS, PLATFORM_NAMES, channelOf, type Platform } from "./channels.ts";

export { PLATFORMS, PLATFORM_NAMES, CHANNELS, channelOf };
export type { Platform };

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

/** "Ruhi Enterprise (Meesho)": one name can exist on both channels. */
export const businessLabel = (b: Pick<Business, "businessName" | "platform">) => `${b.businessName} (${PLATFORM_NAMES[b.platform]})`;

/** Channels whose order and payment reports the app can read. */
export const canUploadReports = (b: Pick<Business, "platform">) => channelOf(b.platform).reportsSupported;

/** Channels whose shipping labels the app can read. Only Meesho's label sorter exists today. */
export const canUploadLabels = (b: Pick<Business, "platform">) => channelOf(b.platform).labelsSupported;

export const uploadNotSupported = (b: Pick<Business, "platform">) =>
  `${PLATFORM_NAMES[b.platform]} files cannot be read yet.`;

export const labelsNotSupported = (b: Pick<Business, "platform">) =>
  `${PLATFORM_NAMES[b.platform]} labels cannot be read yet. Only Meesho labels can be sorted.`;

/**
 * The Meesho supplier ID in a report's file name, for example
 * "5132460_SP_ORDER_ADS_....xlsx", "Supplier-5132460_Status-all_....csv" or "Orders_2026-11-01_..._5132460.csv".
 *
 * Flipkart names every report with a UUID and puts no seller ID in it or in the file, so a
 * Flipkart report is tied to a business by its SKUs instead (see the Flipkart import service).
 */
export function supplierIdOf(fileName: string): string | null {
  const name = fileName.split(/[\\/]/).pop() ?? "";
  const match =
    name.match(/^(\d{5,10})_SP_/i) ?? name.match(/^supplier-(\d{5,10})(?!\d)/i) ?? name.match(/^orders_.*_(\d{5,10})\.(?:csv|xlsx)$/i);
  return match?.[1] ?? null;
}

/** What a seller's own number looks like on each channel. */
export const sellerIdPattern: Record<Platform, RegExp> = {
  MEESHO: /^\d{1,15}$/,
  FLIPKART: /^[A-Za-z0-9]{6,32}$/,
};

export const isSellerId = (platform: Platform, value: string) => sellerIdPattern[platform].test(value);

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
