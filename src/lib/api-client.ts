import { BUSINESS_HEADER, BUSINESS_PARAM } from "@/lib/business";

// Browser only. Kept per tab, so two tabs can work on two businesses without mixing them up.
let activeId: string | null = null;

export function setActiveBusinessId(id: string | null) {
  activeId = id;
}

/** `fetch` for this app's API. Sends the selected business, or `businessId` when a different one is chosen. */
export function apiFetch(url: string, init: RequestInit = {}, businessId: string | null = activeId) {
  const headers = new Headers(init.headers);
  if (businessId) headers.set(BUSINESS_HEADER, businessId);
  return fetch(url, { ...init, headers });
}

/** Address of a file for plain links, which cannot send headers. */
export function apiFileUrl(url: string, businessId: string | null = activeId) {
  if (!businessId) return url;
  return `${url}${url.includes("?") ? "&" : "?"}${BUSINESS_PARAM}=${encodeURIComponent(businessId)}`;
}
