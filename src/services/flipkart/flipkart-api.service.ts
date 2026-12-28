/**
 * The Flipkart Seller API: getting a token, asking for a report, and fetching it.
 *
 * NOT YET VERIFIED AGAINST THE LIVE API. Flipkart approves a Self Access key by phone or
 * email before it works, and the key for this account was still Pending when this was
 * written, so not one call here has been made for real. Everything below follows the
 * published reference at seller.flipkart.com/api-docs/reports-api-docs/RMAPIRef.html;
 * where the reference is silent the code says so and takes the forgiving path.
 *
 *   token    GET  /oauth-service/oauth/token?grant_type=client_credentials&scope=Seller_Api
 *   create   POST /reports/:reportTypeIdentifier      -> { report_id }
 *   poll     GET  /reports/:reportId/detail           -> { status, location?, metadata? }
 *   download GET  <location>                          (carries its own x_secret_key)
 */

import { randomUUID } from "crypto";

const FLIPKART = "https://api.flipkart.net";

/** The reports this app can read. The strings are Flipkart's own identifiers. */
export const FLIPKART_REPORT_TYPES = {
  orders: "orders_report",
  returns: "returns_report",
  profitAndLoss: "profit_loss_report",
  settled: "settled_transaction_ledger",
} as const;

export type FlipkartReportType = (typeof FLIPKART_REPORT_TYPES)[keyof typeof FLIPKART_REPORT_TYPES];

/** Flipkart's five report states. Only COMPLETED carries a download location. */
export type ReportStatus = "TRIGGERED" | "PROCESSING" | "COMPLETED" | "EXPIRED" | "FAILED";
const FINISHED: ReportStatus[] = ["COMPLETED", "EXPIRED", "FAILED"];

/** A problem the seller can act on, with a flag for the one that only time fixes. */
export class FlipkartApiError extends Error {
  constructor(message: string, readonly pendingApproval = false) {
    super(message);
  }
}

export interface FlipkartCredentials {
  apiKey: string;
  apiSecret: string;
}

export interface FlipkartToken {
  accessToken: string;
  expiresAt: Date;
}

/**
 * Exchanges the key and secret for an access token. Flipkart's docs put the token's life
 * at about 60 days, but the response says, so the response is believed and a day is taken
 * off to leave room for a slow sync.
 */
export async function getAccessToken({ apiKey, apiSecret }: FlipkartCredentials): Promise<FlipkartToken> {
  const basic = Buffer.from(`${apiKey}:${apiSecret}`).toString("base64");
  const url = `${FLIPKART}/oauth-service/oauth/token?grant_type=client_credentials&scope=Seller_Api`;

  const response = await fetch(url, { headers: { Authorization: `Basic ${basic}` } });
  const body = await response.text();

  if (!response.ok) {
    // Flipkart says which half is wrong, and the two need different answers. Probed against
    // the live endpoint: an unknown key gives "No client with requested id", while a known
    // key with the wrong secret gives "Bad credentials". A key awaiting approval is already
    // registered, so it answers like the second one and cannot be told apart from a typo.
    const described = (() => {
      try {
        return String(JSON.parse(body).error_description ?? "");
      } catch {
        return "";
      }
    })();
    const unknownKey = /no client with requested id/i.test(described);
    const badSecret = /bad credentials/i.test(described);

    if (unknownKey) {
      throw new FlipkartApiError("Flipkart does not recognise this API key. Check it against Manage Profile > Developer Access > Self Access in the Seller Hub.");
    }
    if (badSecret) {
      throw new FlipkartApiError(
        "Flipkart recognises the key but refused the secret. Either the secret is wrong, or the key is still waiting for Flipkart's approval: a new Self Access key is approved by phone or email, usually within 7 working days, and shows Pending until then.",
        true
      );
    }
    throw new FlipkartApiError(`Flipkart could not issue a token (${response.status}). ${body.slice(0, 200)}`, response.status === 401 || response.status === 403);
  }

  let parsed: { access_token?: string; expires_in?: number };
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new FlipkartApiError(`Flipkart's token reply was not JSON: ${body.slice(0, 200)}`);
  }
  if (!parsed.access_token) throw new FlipkartApiError("Flipkart's token reply had no access_token.");

  const seconds = Number(parsed.expires_in) > 0 ? Number(parsed.expires_in) : 60 * 60 * 24 * 30;
  return { accessToken: parsed.access_token, expiresAt: new Date(Date.now() + (seconds - 86_400) * 1000) };
}

const authorised = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

/** Asks Flipkart to build a report, and returns the id to poll for. */
export async function requestReport(
  token: string,
  type: FlipkartReportType,
  fromDate: string,
  toDate: string
): Promise<string> {
  const response = await fetch(`${FLIPKART}/reports/${type}`, {
    method: "POST",
    headers: authorised(token),
    body: JSON.stringify({
      correlation_id: randomUUID(),
      // Dates are yyyy-MM-dd, as every sample in Flipkart's reference shows.
      parameters: { from_date: fromDate, to_date: toDate },
    }),
  });
  const body = await response.text();
  if (!response.ok) throw new FlipkartApiError(`Flipkart refused the ${type} request (${response.status}). ${body.slice(0, 200)}`);

  const parsed = JSON.parse(body) as { report_id?: string };
  if (!parsed.report_id) throw new FlipkartApiError(`Flipkart gave no report_id for ${type}: ${body.slice(0, 200)}`);
  return parsed.report_id;
}

export interface ReportDetail {
  status: ReportStatus;
  location?: string;
  expiry?: string;
}

export async function getReportDetail(token: string, reportId: string): Promise<ReportDetail> {
  const response = await fetch(`${FLIPKART}/reports/${reportId}/detail`, { headers: authorised(token) });
  const body = await response.text();
  if (!response.ok) throw new FlipkartApiError(`Flipkart would not describe report ${reportId} (${response.status}). ${body.slice(0, 200)}`);

  const parsed = JSON.parse(body) as { status?: string; location?: string; metadata?: { expiry?: string } };
  return { status: (parsed.status ?? "PROCESSING") as ReportStatus, location: parsed.location, expiry: parsed.metadata?.expiry };
}

/**
 * Waits for a report to finish. Flipkart documents no polling interval and no limit, and in
 * the seller panel these take under two minutes, though one sat unfinished for half an hour,
 * so this gives up rather than hanging a scheduled run.
 */
export async function waitForReport(
  token: string,
  reportId: string,
  { attempts = 20, everyMs = 15_000 }: { attempts?: number; everyMs?: number } = {}
): Promise<ReportDetail> {
  let detail = await getReportDetail(token, reportId);
  for (let tried = 1; tried < attempts && !FINISHED.includes(detail.status); tried++) {
    await new Promise((resolve) => setTimeout(resolve, everyMs));
    detail = await getReportDetail(token, reportId);
  }

  if (detail.status === "FAILED") throw new FlipkartApiError(`Flipkart could not build report ${reportId}. Asking again usually works.`);
  if (detail.status === "EXPIRED") throw new FlipkartApiError(`Report ${reportId} expired before it was fetched.`);
  if (detail.status !== "COMPLETED") {
    throw new FlipkartApiError(`Report ${reportId} was still ${detail.status} after ${Math.round((attempts * everyMs) / 1000)}s. It may finish later; the next sync will ask again.`);
  }
  if (!detail.location) throw new FlipkartApiError(`Report ${reportId} is complete but Flipkart gave no download location.`);
  return detail;
}

/**
 * Fetches the finished file. The location carries its own x_secret_key, and the reference
 * does not say whether the bearer token is wanted as well, so it is sent: an endpoint that
 * does not want it ignores it, while one that does would otherwise refuse.
 */
export async function downloadReport(token: string, location: string): Promise<{ buffer: Buffer; fileName: string }> {
  const response = await fetch(location, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new FlipkartApiError(`Flipkart would not hand over the report file (${response.status}).`);

  const buffer = Buffer.from(await response.arrayBuffer());
  // The reference does not say what the file is, so the name carries whatever the response
  // claims and the importer decides for itself from the bytes.
  const disposition = response.headers.get("content-disposition") ?? "";
  const type = response.headers.get("content-type") ?? "";
  const named = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i)?.[1];
  const guessed = /sheet|excel|xlsx/i.test(type) ? "xlsx" : /zip/i.test(type) ? "zip" : /csv|text/i.test(type) ? "csv" : "xlsx";
  return { buffer, fileName: named ?? `flipkart-report.${guessed}` };
}

/** Everything in one go: ask, wait, fetch. */
export async function fetchReport(token: string, type: FlipkartReportType, fromDate: string, toDate: string) {
  const reportId = await requestReport(token, type, fromDate, toDate);
  const detail = await waitForReport(token, reportId);
  const file = await downloadReport(token, detail.location!);
  return { reportId, ...file };
}
