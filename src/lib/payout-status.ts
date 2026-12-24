export type PayoutStatus = "Completed" | "Scheduled" | "Unscheduled";

export const PAYOUT_STATUSES: PayoutStatus[] = ["Completed", "Scheduled", "Unscheduled"];

export interface PayoutFields {
  paymentDate?: string | null;
  transactionId?: string | null;
}

/** YYYY-MM-DD, or null for "unscheduled" and anything else that is not a date. */
const dateOf = (value?: string | null) => (/^\d{4}-\d{2}-\d{2}/.test(value ?? "") ? value!.slice(0, 10) : null);

/** Meesho writes "NA" for a payout that came to zero. */
const neftOf = (value?: string | null) => {
  const id = value?.trim();
  return id && id.toUpperCase() !== "NA" ? id : null;
};

/** The date each NEFT transfer was made: the first date it appears on. */
export function neftPayoutDates(orders: PayoutFields[]) {
  const dates = new Map<string, string>();
  for (const order of orders) {
    const id = neftOf(order.transactionId);
    const date = dateOf(order.paymentDate);
    if (!id || !date) continue;
    const known = dates.get(id);
    if (!known || date < known) dates.set(id, date);
  }
  return dates;
}

/**
 * A payout is complete once Meesho reports its NEFT transfer. An order paid before and due again
 * (an approved claim) keeps its old NEFT ID, so the ID only counts on the date it was paid.
 */
export function payoutOf(order: PayoutFields, neftDates: Map<string, string>) {
  const date = dateOf(order.paymentDate);
  const id = neftOf(order.transactionId);
  const paid = !!id && neftDates.get(id) === date;
  const zeroPayout = !!order.transactionId?.trim() && !id;
  const status: PayoutStatus = !date ? "Unscheduled" : paid || zeroPayout ? "Completed" : "Scheduled";
  return { date, status, neftId: paid ? id : null, earlierNeftId: paid ? null : id };
}

/** Today in India as YYYY-MM-DD. */
export const indiaToday = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
