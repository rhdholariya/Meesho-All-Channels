import path from "path";
import fs from "fs";
import type { Browser, BrowserContext, Page } from "playwright";
import {
  meeshoStorageStatePath,
  launchStealthBrowser,
} from "./meesho-auth.service";
import prisma from "@/lib/prisma";
import { currentBusinessId } from "@/lib/business-context";

export class MeeshoSessionExpiredError extends Error {
  constructor(message = "Meesho session has expired. Please re-authenticate.") {
    super(message);
    this.name = "MeeshoSessionExpiredError";
  }
}

export interface DownloadedReport {
  buffer: Buffer;
  filename: string;
  reportType: "ORDERS_PAYMENTS" | "RETURNS" | "CLAIMS";
}

export interface CompletedPaymentRecord {
  date: string;
  headerAmount: string;
  transferId: string;
  netAmount: number;
  netOrderAmount: number;
  date_iso?: string;
}

export interface ReturnOrderScraped {
  subOrderNo: string;
  productName: string;
  sku: string;
  awbNumber: string;
  courierPartner: string;
  returnType: string;
  status: string;
  expectedDelivery: string;
}

/**
 * Headless Playwright Browser Service for automated Meesho data retrieval
 */
export class MeeshoBrowserService {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private supplierTag = "";

  /**
   * Initializes headless browser using authenticated storageState
   */
  async init(): Promise<BrowserContext> {
    if (!fs.existsSync(meeshoStorageStatePath())) {
      throw new MeeshoSessionExpiredError("No saved Meesho session found.");
    }

    this.browser = await launchStealthBrowser(true);

    this.context = await this.browser.newContext({
      storageState: meeshoStorageStatePath(),
      acceptDownloads: true,
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    });

    await this.context.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    });

    // Detect supplier tag from session cookies or storage state
    try {
      const sessionContent = JSON.parse(fs.readFileSync(meeshoStorageStatePath(), "utf8"));
      for (const origin of sessionContent.origins || []) {
        for (const item of origin.localStorage || []) {
          if (item.name === "supplier_tag" && item.value) {
            this.supplierTag = item.value;
          }
        }
      }
    } catch {}
    // The tag is part of every panel address, and another seller's tag must never be used in its place.
    if (!this.supplierTag) throw new Error("Could not read this seller's ID from the saved Meesho login. Disconnect and connect again.");

    return this.context;
  }

  /**
   * Verifies if page is authenticated; throws MeeshoSessionExpiredError if redirected to login
   */
  async assertAuthenticated(page: Page) {
    const url = page.url().toLowerCase();
    if (url.includes("/login") || url.includes("/signup") || url.includes("/auth")) {
      await prisma.business.update({
        where: { id: currentBusinessId() },
        data: { meeshoSessionStatus: "EXPIRED" },
      });
      throw new MeeshoSessionExpiredError();
    }
  }

  /**
   * Navigates to Orders page and downloads the latest exported Orders CSV/Excel report
   */
  async downloadOrdersReport(): Promise<DownloadedReport | null> {
    if (!this.context) throw new Error("Browser context not initialized");

    const page = await this.context.newPage();
    try {
      const ordersUrl = `https://supplier.meesho.com/panel/v3/new/fulfillment/${this.supplierTag}/orders/pending`;
      console.log(`[Meesho Browser] Navigating to Orders panel: ${ordersUrl}`);
      
      await page.goto(ordersUrl, {
        waitUntil: "domcontentloaded",
        timeout: 45000,
      });

      await this.assertAuthenticated(page);
      await page.waitForTimeout(4000);

      // Check if URL has updated supplier tag
      const currentUrl = page.url();
      const match = currentUrl.match(/\/fulfillment\/([a-zA-Z0-9]+)\//);
      if (match && match[1]) {
        this.supplierTag = match[1];
      }

      // Look for "Download Orders Data" button
      const downloadBtn = page.locator("text='Download Orders Data'").first();
      if (await downloadBtn.isVisible()) {
        console.log("[Meesho Browser] Opening Download Orders Data menu...");
        await downloadBtn.click();
        await page.waitForTimeout(1500);

        // Find the first download link in the exported files list
        const downloadLink = page.locator("text='Download'").first();
        if (await downloadLink.isVisible()) {
          console.log("[Meesho Browser] Downloading exported orders file...");
          const [download] = await Promise.all([
            page.waitForEvent("download", { timeout: 20000 }),
            downloadLink.click(),
          ]);

          const filename = download.suggestedFilename() || "meesho_orders_report.csv";
          const tempPath = path.join(process.cwd(), "tmp", filename);
          if (!fs.existsSync(path.dirname(tempPath))) {
            fs.mkdirSync(path.dirname(tempPath), { recursive: true });
          }

          await download.saveAs(tempPath);
          const buffer = fs.readFileSync(tempPath);
          try {
            fs.unlinkSync(tempPath);
          } catch {}

          console.log(`[Meesho Browser] Downloaded orders file (${buffer.length} bytes): ${filename}`);
          return {
            buffer,
            filename,
            reportType: "ORDERS_PAYMENTS",
          };
        }
      }

      console.warn("[Meesho Browser] Download button or exported file not found on Orders page.");
      return null;
    } finally {
      await page.close();
    }
  }

  /**
   * Navigates to Payments panel and retrieves completed bank settlements (NEFT IDs, dates, amounts)
   */
  async fetchCompletedPayments(): Promise<CompletedPaymentRecord[]> {
    if (!this.context) throw new Error("Browser context not initialized");

    const page = await this.context.newPage();
    let daywisePayments: CompletedPaymentRecord[] = [];

    page.on("response", async (res) => {
      if (res.url().includes("previous-payments") && res.status() === 200) {
        try {
          const data = await res.json();
          if (data && Array.isArray(data.daywisePayments)) {
            daywisePayments = data.daywisePayments;
            console.log(`[Meesho Browser] Captured ${daywisePayments.length} completed payment batches.`);
          }
        } catch {}
      }
    });

    try {
      const paymentsUrl = `https://supplier.meesho.com/panel/v3/new/payouts/${this.supplierTag}/payments`;
      console.log(`[Meesho Browser] Navigating to Payments panel: ${paymentsUrl}`);

      await page.goto(paymentsUrl, {
        waitUntil: "domcontentloaded",
        timeout: 45000,
      });

      await this.assertAuthenticated(page);
      await page.waitForTimeout(6000);

      return daywisePayments;
    } finally {
      await page.close();
    }
  }

  /**
   * Navigates to Returns / RTO panel and extracts active returns with tracking & courier details
   */
  async fetchActiveReturns(): Promise<ReturnOrderScraped[]> {
    if (!this.context) throw new Error("Browser context not initialized");

    const page = await this.context.newPage();
    try {
      const returnsUrl = `https://supplier.meesho.com/panel/v3/new/fulfillment/${this.supplierTag}/returns/returnTracking-intransit`;
      console.log(`[Meesho Browser] Navigating to Returns tracking panel: ${returnsUrl}`);

      await page.goto(returnsUrl, {
        waitUntil: "domcontentloaded",
        timeout: 45000,
      });

      await this.assertAuthenticated(page);
      await page.waitForTimeout(6000);

      const returns = await page.evaluate(() => {
        const results: any[] = [];
        const rows = Array.from(document.querySelectorAll("table tbody tr, [class*='table'] [class*='row']"));

        for (const row of rows) {
          const text = (row as HTMLElement).innerText || "";
          // Extract sub-order ID (18-19 digit number ending in _1)
          const subOrderMatch = text.match(/\b\d{16,20}_\d\b/);
          if (subOrderMatch) {
            const subOrderNo = subOrderMatch[0];
            const isRto = text.includes("RTO") || text.includes("Courier Return");
            const returnType = isRto ? "Courier Return" : "Customer Return";

            // Extract AWB Number
            const awbMatch = text.match(/\b(VL\d{10,18}|\d{12,18})\b/);
            const awbNumber = awbMatch ? awbMatch[0] : "";

            // Extract Courier partner
            let courierPartner = "Valmo";
            if (text.toLowerCase().includes("xpress bees")) courierPartner = "Xpress Bees";
            else if (text.toLowerCase().includes("delhivery")) courierPartner = "Delhivery";
            else if (text.toLowerCase().includes("shadowfax")) courierPartner = "Shadowfax";

            // Extract SKU
            const skuMatch = text.match(/SKU ID:\s*([A-Za-z0-9_-]+)/);
            const sku = skuMatch ? skuMatch[1] : "";

            results.push({
              subOrderNo,
              sku,
              awbNumber,
              courierPartner,
              returnType,
              status: "In Transit",
              expectedDelivery: "",
            });
          }
        }
        return results;
      });

      console.log(`[Meesho Browser] Scraped ${returns.length} active return tracking records.`);
      return returns;
    } finally {
      await page.close();
    }
  }

  /**
   * Graceful cleanup of browser resources
   */
  async close() {
    if (this.context) {
      await this.context.close().catch(() => {});
      this.context = null;
    }
    if (this.browser) {
      await this.browser.close().catch(() => {});
      this.browser = null;
    }
  }
}
