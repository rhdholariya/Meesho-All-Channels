/**
 * What each sales channel calls things, and what the app can read from it.
 *
 * Everything that differs between Meesho and Flipkart lives here, so a page or a service
 * asks the channel instead of testing the platform name itself. No database access.
 */

export const PLATFORMS = ["MEESHO", "FLIPKART"] as const;
export type Platform = (typeof PLATFORMS)[number];

export interface Channel {
  id: Platform;
  /** What a person calls it: "Meesho", "Flipkart". */
  name: string;
  /** What the channel calls one line of an order, which the app stores as subOrderNo. */
  orderIdLabel: string;
  /** What the channel calls the seller's own number. */
  sellerIdLabel: string;
  /** What the channel calls the seller's own product code. */
  skuLabel: string;
  /** True once the app can read this channel's order and payment reports. */
  reportsSupported: boolean;
  /** True once the app can read this channel's shipping labels. */
  labelsSupported: boolean;
  /** Where the seller downloads the reports, shown on the upload page. */
  reportSource: string;
  /** The file types the upload page accepts. */
  acceptedFiles: string;
}

export const CHANNELS: Record<Platform, Channel> = {
  MEESHO: {
    id: "MEESHO",
    name: "Meesho",
    orderIdLabel: "Sub Order ID",
    sellerIdLabel: "Supplier ID",
    skuLabel: "SKU",
    reportsSupported: true,
    labelsSupported: true,
    reportSource: "Meesho Supplier Panel",
    acceptedFiles: ".xlsx, .xls or .zip payment reports, or the .csv claim ticket file",
  },
  FLIPKART: {
    id: "FLIPKART",
    name: "Flipkart",
    orderIdLabel: "Order item ID",
    sellerIdLabel: "Seller ID",
    skuLabel: "SKU",
    reportsSupported: true,
    labelsSupported: false,
    reportSource: "Flipkart Seller Hub",
    acceptedFiles: ".xlsx, .xls, .csv or .zip orders and settlement reports",
  },
};

export const channelOf = (platform: Platform | string): Channel =>
  CHANNELS[platform as Platform] ?? CHANNELS.MEESHO;

export const PLATFORM_NAMES: Record<Platform, string> = {
  MEESHO: CHANNELS.MEESHO.name,
  FLIPKART: CHANNELS.FLIPKART.name,
};
