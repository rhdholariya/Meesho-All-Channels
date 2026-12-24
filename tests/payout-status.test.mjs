import assert from "node:assert/strict";
import test from "node:test";
import { neftPayoutDates, payoutOf } from "../src/lib/payout-status.ts";

const orders = [
  { paymentDate: "2026-11-18", transactionId: "AXIS1" },
  { paymentDate: "2026-12-03", transactionId: "AXIS1" }, // approved claim, still carries the first NEFT ID
  { paymentDate: "2026-12-03", transactionId: null },
  { paymentDate: "unscheduled", transactionId: "" },
  { paymentDate: "2026-11-12", transactionId: "NA" },
];
const dates = neftPayoutDates(orders);

test("a payout is completed only on the date its NEFT was made", () => {
  assert.deepEqual(orders.map((o) => payoutOf(o, dates).status), ["Completed", "Scheduled", "Scheduled", "Unscheduled", "Completed"]);
  assert.equal(payoutOf(orders[0], dates).neftId, "AXIS1");
  assert.equal(payoutOf(orders[1], dates).neftId, null);
  assert.equal(payoutOf(orders[1], dates).earlierNeftId, "AXIS1");
  assert.equal(payoutOf(orders[4], dates).neftId, null);
});
