import assert from "node:assert/strict";
import test from "node:test";
import { calculateBill, fileType, guessCategory, parseSheet, paymentState, sumRupees } from "../src/lib/expenses.ts";

test("GST added on top of the rate", () => {
  const bill = calculateBill([{ quantity: 12, rate: 1800, gstPercent: 5 }, { quantity: 100, rate: 3.5, gstPercent: 18 }], false, 250);
  assert.deepEqual([bill.subtotal, bill.gst, bill.total], [21950, 1143, 23343]);
});

test("GST already inside the rate", () => {
  const bill = calculateBill([{ quantity: 1, rate: 105, gstPercent: 5 }], true, 0);
  assert.deepEqual([bill.subtotal, bill.gst, bill.total], [100, 5, 105]);
  assert.equal(calculateBill([{ quantity: 1, rate: 100, gstPercent: 12 }], true, -0.5).total, 99.5);
});

test("no drift with many small amounts", () => {
  assert.equal(calculateBill(Array(10).fill({ quantity: 1, rate: 0.1, gstPercent: 0 }), false, 0).total, 1);
  assert.equal(sumRupees([0.1, 0.2]), 0.3);
});

test("one bill paid from several people", () => {
  const rahul = { amount: 10000 }, archana = { amount: 8000 }, cash = { amount: 4536 };
  assert.deepEqual(paymentState(22536, []), { paid: 0, balance: 22536, status: "Unpaid" });
  assert.deepEqual(paymentState(22536, [rahul, archana]), { paid: 18000, balance: 4536, status: "Partially Paid" });
  assert.equal(paymentState(22536, [rahul, archana, cash]).status, "Paid");
});

test("rows copied from the old sheet", () => {
  const { rows, skipped } = parseSheet("Amount\tDetails\n1,710\tdiaper\n22,680\tnew diaper 12 bora\t\t10389.41\t17/11/26\n260\trapido tempo\n\n540 roll\n\tno amount");
  assert.deepEqual(rows.map((r) => [r.amount, r.details, r.category]), [
    [1710, "diaper", "Diapers"], [22680, "new diaper 12 bora", "Diapers"], [260, "rapido tempo", "Transport"], [540, "roll", "Label Rolls"],
  ]);
  assert.equal(skipped.length, 2);
});

test("categories from the old sheet's notes", () => {
  const want = { "l size 4 bora diaper": "Diapers", lahori_12bora: "Diapers", "VR diaper": "Diapers", "packing bag": "Packing Bags", "Bag & roll": "Packing Bags", "Bag 500": "Packing Bags", tap: "Tape", print: "Printing", "hindustan print": "Printing", "auto repido": "Transport", printer: "Printer & Equipment", chai: "Other" };
  for (const [text, category] of Object.entries(want)) assert.equal(guessCategory(text), category, text);
});

test("only real PDFs and images are accepted", () => {
  assert.equal(fileType(new TextEncoder().encode("%PDF-1.7")), "application/pdf");
  assert.equal(fileType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(fileType(new TextEncoder().encode("<svg onload=alert(1)>")), null);
});
