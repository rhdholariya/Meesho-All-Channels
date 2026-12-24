import assert from "node:assert/strict";
import test from "node:test";
import { fullyPaid, isEarlierPayment, mergeSettlements, numberParts, paymentOf, reportDateOf } from "../src/lib/settlements.ts";

const paid = (neft, date, reportDate = "2026-12-03") => ({ subOrderNo: "1_1", payKey: neft, part: 0, paid: true, neftId: neft, paymentDate: date, reportDate });
const due = (date, reportDate) => ({ subOrderNo: "1_1", payKey: "DUE", part: 0, paid: false, neftId: null, paymentDate: date, reportDate });

test("only a Previous report with a transaction ID counts as paid", () => {
  assert.equal(paymentOf("AXIS1", "2026-12-02", "X_PREVIOUS_PAYMENT_2026-12-03.xlsx").payKey, "AXIS1");
  assert.equal(paymentOf("AXIS1", "2026-12-04", "X_OUTSTANDING_PAYMENT_2026-12-03.xlsx").payKey, "DUE");
  assert.deepEqual(paymentOf("NA", "2026-11-12", "X_PREVIOUS_PAYMENT.xlsx"), { paid: true, neftId: null, payKey: "NA 2026-11-12" });
  assert.equal(reportDateOf("PREVIOUS_PAYMENT_2026-11-19_2026-12-03.xlsx", "2027-01-01"), "2026-12-03");
  assert.equal(reportDateOf("OUTSTANDING_unscheduled.xlsx", "2027-01-01"), "2027-01-01");
});

test("re-uploading an old payment keeps the claim that is still due", () => {
  const result = mergeSettlements([due("2026-12-03", "2026-12-03")], [paid("AXIS1", "2026-11-18")]);
  assert.equal(result.clearDue, false);
  assert.equal(result.save.length, 1);
});

test("a later payment clears what was due, even when paid earlier than scheduled", () => {
  assert.equal(mergeSettlements([due("2026-12-07", "2026-12-03")], [paid("AXIS2", "2026-12-05", "2026-12-06")]).clearDue, true);
});

test("an older Outstanding report never replaces newer information", () => {
  assert.deepEqual(mergeSettlements([due("2026-12-07", "2026-12-03")], [due(null, "2026-11-30")]), { save: [], clearDue: false });
  assert.deepEqual(mergeSettlements([paid("AXIS2", "2026-12-02")], [due("2026-12-01", "2026-11-30")]).save, []);
});

test("a newer Outstanding report replaces the old one", () => {
  const result = mergeSettlements([due(null, "2026-12-03")], [due("2026-12-11", "2026-12-04")]);
  assert.equal(result.clearDue, true);
  assert.equal(result.save[0].paymentDate, "2026-12-11");
});

test("repeated rows of one payment are all kept", () => {
  assert.deepEqual(numberParts([paid("A", "x"), paid("A", "x"), paid("B", "y")]).map((r) => r.part), [0, 1, 0]);
});

test("an older payment does not undo a later one on the order", () => {
  const row = { transactionId: "AXIS1", paymentDate: "2026-11-18" };
  assert.equal(isEarlierPayment({ transactionId: "AXIS1", paymentDate: "2026-12-03" }, row), true);
  assert.equal(isEarlierPayment({ transactionId: "AXIS1", paymentDate: "unscheduled" }, row), true);
  assert.equal(isEarlierPayment({ transactionId: null, paymentDate: "2026-12-03" }, row), false);
  assert.equal(isEarlierPayment({ transactionId: "AXIS1", paymentDate: "2026-11-18" }, row), false);
});

test("an order is received only when nothing is still due", () => {
  assert.deepEqual(fullyPaid([paid("A", "x"), { ...due(null, "y"), subOrderNo: "2_1" }, { ...paid("A", "x"), subOrderNo: "3_1" }, { ...due("z", "y"), subOrderNo: "3_1" }]), ["1_1"]);
});
