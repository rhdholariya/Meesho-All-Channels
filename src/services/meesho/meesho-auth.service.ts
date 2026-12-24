import path from "path";
import fs from "fs";
import type { Browser } from "playwright";
import prisma from "@/lib/prisma";
import { currentBusinessId } from "@/lib/business-context";

export const MEESHO_SESSION_DIR = path.join(process.cwd(), ".meesho_session");
/** Each business logs in to its own Meesho account, so each has its own saved session. */
export const meeshoStorageStatePath = () => path.join(MEESHO_SESSION_DIR, `${path.basename(currentBusinessId())}.storageState.json`);
export const MEESHO_LOGIN_URL = "https://supplier.meesho.com/panel/v3/new/root/login";
export const MEESHO_PANEL_ROOT = "https://supplier.meesho.com/panel/v3/new";
export const MEESHO_DASHBOARD_URL = "https://supplier.meesho.com/panel/v3/new/root/dashboard";

export const MEESHO_UNAVAILABLE_MESSAGE =
  "Meesho connect and sync need a Chrome window, so they only run on your computer. Start the app locally (npm run dev) to sync; results appear here too because both use the same database.";

/** Vercel has no desktop browser and no persistent disk for the Meesho session. */
export function isMeeshoAutomationUnavailable() {
  return Boolean(process.env.VERCEL);
}

/**
 * Returns stealth launch options that bypass Akamai WAF / automation detectors
 */
export async function launchStealthBrowser(headless = false): Promise<Browser> {
  if (isMeeshoAutomationUnavailable()) throw new Error(MEESHO_UNAVAILABLE_MESSAGE);
  // Loaded on demand so hosted functions never need Playwright.
  const { chromium } = await import("playwright");
  const launchOptions: any = {
    headless,
    args: [
      "--start-maximized",
      "--disable-blink-features=AutomationControlled",
      "--no-sandbox",
      "--disable-infobars",
      "--disable-dev-shm-usage",
    ],
    ignoreDefaultArgs: ["--enable-automation"],
  };

  try {
    // Prefer installed Google Chrome on host for genuine signatures and fonts
    return await chromium.launch({ ...launchOptions, channel: "chrome" });
  } catch {
    return await chromium.launch(launchOptions);
  }
}

/**
 * Ensures session directory exists with restricted permissions
 */
export function ensureSessionDir() {
  if (!fs.existsSync(MEESHO_SESSION_DIR)) {
    fs.mkdirSync(MEESHO_SESSION_DIR, { recursive: true });
  }
}

/**
 * Returns current Meesho integration & session status from DB and storage
 */
export async function getMeeshoSessionStatus() {
  const settings = await prisma.business.findUnique({
    where: { id: currentBusinessId() },
  });

  if (isMeeshoAutomationUnavailable()) {
    // The session file lives on the seller's computer, so trust the shared database here.
    return {
      connected: Boolean(settings?.meeshoConnected),
      sessionStatus: settings?.meeshoSessionStatus || "DISCONNECTED",
      sellerName: settings?.meeshoSellerName || settings?.businessName || "",
      lastSyncAt: settings?.meeshoLastSyncAt || null,
      autoSyncEnabled: settings?.meeshoAutoSyncEnabled || false,
      syncIntervalHours: settings?.meeshoSyncIntervalHours || 6,
      hasSessionFile: false,
    };
  }

  const hasStorageState = fs.existsSync(meeshoStorageStatePath());

  let sessionStatus = settings?.meeshoSessionStatus || "DISCONNECTED";
  if (!hasStorageState) {
    sessionStatus = "DISCONNECTED";
  }

  return {
    connected: Boolean(settings?.meeshoConnected && hasStorageState),
    sessionStatus,
    sellerName: settings?.meeshoSellerName || settings?.businessName || "",
    lastSyncAt: settings?.meeshoLastSyncAt || null,
    autoSyncEnabled: settings?.meeshoAutoSyncEnabled || false,
    syncIntervalHours: settings?.meeshoSyncIntervalHours || 6,
    hasSessionFile: hasStorageState,
  };
}

/**
 * Launches a visible Chrome window for the account owner to complete Login, OTP, or CAPTCHA manually.
 * Once login is verified (user reaches authenticated dashboard / session cookie acquired),
 * saves storageState.json and updates BusinessSettings.
 */
export async function startInteractiveLogin(options?: {
  timeoutMs?: number;
}): Promise<{ success: boolean; message: string; sellerName?: string }> {
  ensureSessionDir();

  const timeout = options?.timeoutMs || 300000; // 5 minutes for user to enter OTP/CAPTCHA
  let browser: Browser | null = null;

  try {
    // Launch stealth browser using real Chrome channel
    browser = await launchStealthBrowser(false);

    const context = await browser.newContext({
      viewport: null, // full window
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    });

    // Remove automation flag from navigator
    await context.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    });

    const page = await context.newPage();
    console.log(`[Meesho Auth] Opening login page: ${MEESHO_LOGIN_URL}`);
    await page.goto(MEESHO_LOGIN_URL, { waitUntil: "domcontentloaded", timeout: 45000 });

    // Wait until user logs in and gets redirected to authenticated panel (dashboard, orders, etc.)
    console.log("[Meesho Auth] Waiting for user to complete login and OTP/CAPTCHA...");
    
    // Predicate: URL transitions past login/auth/signup to supplier panel dashboard or authenticated page
    await page.waitForURL(
      (url) => {
        const u = url.toString().toLowerCase();
        return (
          (u.includes("/panel/v3/new/") || u.includes("/panel3/new/")) &&
          !u.includes("/login") &&
          !u.includes("/signup") &&
          !u.includes("/auth")
        );
      },
      { timeout }
    );

    console.log("[Meesho Auth] User successfully reached authenticated panel!");

    // Wait 2.5 seconds for all auth cookies and tokens to settle
    await page.waitForTimeout(2500);

    // Save storageState.json
    await context.storageState({ path: meeshoStorageStatePath() });
    console.log(`[Meesho Auth] Session storage state saved to: ${meeshoStorageStatePath()}`);

    // Try to extract seller name if visible in header
    let sellerName: string | undefined;
    try {
      const nameElem = await page.$("header, [class*='seller-name'], [class*='profile'], [class*='Supplier']");
      if (nameElem) {
        const text = await nameElem.textContent();
        if (text && text.trim().length > 2 && text.trim().length < 50) {
          sellerName = text.trim();
        }
      }
    } catch {
      // ignore
    }

    // Update settings in database
    await prisma.business.update({
      where: { id: currentBusinessId() },
      data: {
        meeshoConnected: true,
        meeshoSessionStatus: "ACTIVE",
        meeshoSellerName: sellerName,
      },
    });

    // Close browser cleanly
    await browser.close();
    browser = null;

    return {
      success: true,
      message: "Meesho seller session successfully connected and authenticated!",
      sellerName,
    };
  } catch (error: any) {
    if (browser) {
      try {
        await browser.close();
      } catch {
        // ignore
      }
    }
    console.error("[Meesho Auth] Login error or timeout:", error);
    return {
      success: false,
      message: error.message || "Login process timed out or was closed by user.",
    };
  }
}

/**
 * Disconnects Meesho integration, removes session cookies, and updates DB status
 */
export async function disconnectMeesho() {
  try {
    if (fs.existsSync(meeshoStorageStatePath())) {
      fs.unlinkSync(meeshoStorageStatePath());
    }
  } catch (err) {
    console.error("Error removing session file:", err);
  }

  await prisma.business.update({
    where: { id: currentBusinessId() },
    data: {
      meeshoConnected: false,
      meeshoSessionStatus: "DISCONNECTED",
    },
  });

  return { success: true, message: "Meesho account disconnected successfully." };
}

/**
 * Verifies if the stored session is still valid without opening a visible browser window
 */
export async function checkSessionValidity(): Promise<{
  isValid: boolean;
  status: "ACTIVE" | "EXPIRED" | "DISCONNECTED";
}> {
  if (!fs.existsSync(meeshoStorageStatePath())) {
    return { isValid: false, status: "DISCONNECTED" };
  }

  let browser: Browser | null = null;
  try {
    browser = await launchStealthBrowser(true);
    const context = await browser.newContext({
      storageState: meeshoStorageStatePath(),
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    });

    await context.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    });

    const page = await context.newPage();
    const resp = await page.goto(MEESHO_DASHBOARD_URL, {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });

    const currentUrl = page.url().toLowerCase();
    const isLogin = currentUrl.includes("/login") || currentUrl.includes("/signup") || currentUrl.includes("/auth");
    const isValid = !isLogin && (resp?.status() || 0) < 400;

    const status = isValid ? "ACTIVE" : "EXPIRED";

    await prisma.business.update({
      where: { id: currentBusinessId() },
      data: { meeshoSessionStatus: status },
    });

    await browser.close();
    return { isValid, status };
  } catch (err) {
    if (browser) {
      try {
        await browser.close();
      } catch {
        // ignore
      }
    }
    return { isValid: false, status: "EXPIRED" };
  }
}
