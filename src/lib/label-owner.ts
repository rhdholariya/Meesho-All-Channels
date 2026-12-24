import { businessLabel, type Business } from "./business.ts";

/** Which business a Meesho label belongs to. Never guesses: an unclear label has a reason instead. */
export type LabelOwner = { business: Business; reason?: undefined } | { business: null; reason: string };

const GSTIN = /\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]\b/g;
const letters = (text: string) => text.toLowerCase().replace(/[^a-z]/g, "");

/** Meesho shortens or extends names: "ARUHI TRADER", "RUHI ENTERPRISE_D". Compared from the start, as RUHI is inside ARUHI. */
function sameName(printed: string, name: string) {
  const [a, b] = [letters(printed), letters(name)];
  return Math.min(a.length, b.length) >= 6 && (a.startsWith(b) || b.startsWith(a));
}

export function labelOwner(texts: string[], businesses: Business[]): LabelOwner {
  // One GSTIN can be used on several platforms, and these are Meesho labels.
  const meesho = businesses.filter((b) => b.platform === "MEESHO");
  const only = (found: Business[], reason: string): LabelOwner => (found.length === 1 ? { business: found[0] } : { business: null, reason });

  const tokens = texts.map((t) => t.trim()).filter(Boolean);
  // The seller's number comes after "Sold by". A buyer with a GSTIN has theirs printed before it.
  const soldBy = tokens.findIndex((t) => /^Sold by/i.test(t));
  if (soldBy >= 0) {
    const gstin = tokens.slice(soldBy).join(" ").match(GSTIN)?.[0];
    if (gstin) return only(meesho.filter((b) => b.businessGstin === gstin), `GSTIN ${gstin} is not the GSTIN of one of your Meesho businesses`);
  }
  // An exchange label has no invoice, only the return address.
  const returnTo = tokens.findIndex((t) => /return to:?$/i.test(t));
  const sender = returnTo >= 0 ? tokens[returnTo + 1] ?? "" : "";
  if (sender) return only(meesho.filter((b) => sameName(sender, b.businessName)), `Seller "${sender.slice(0, 40)}" does not match one of your Meesho businesses`);
  return { business: null, reason: "The seller could not be read" };
}

/** Why a label must not be saved in the chosen business, or null. */
export function wrongLabelOwner(owner: LabelOwner, chosen: string): string | null {
  return owner.business && owner.business.id !== chosen ? `This label belongs to ${businessLabel(owner.business)}, so it was not saved here` : null;
}
