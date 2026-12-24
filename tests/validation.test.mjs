import assert from "node:assert/strict";
import test from "node:test";
import { parseTicketRows } from "../src/lib/claim-tickets.ts";
import { isRealText, isSubOrderNo, parseStatementDate, reportRowProblem } from "../src/lib/validation.ts";

const NO_DATA = "No data is available for these dates.";
const row = { subOrderNo: "357397100892863040_1", orderDate: new Date("2026-12-01"), productName: "Diaper", sku: "R00B_L_75", status: "Delivered", quantity: 1, listingPrice: "410", settlement: "-12.5", paymentDate: "unscheduled" };

test("real names and IDs", () => {
  for (const bad of [NO_DATA, "", "  ", "null", "N/A", "-", "#REF!", null, undefined]) assert.equal(isRealText(bad), false, String(bad));
  for (const good of ["R00B_L_75", "J0O8j4O9", "Nana Bags"]) assert.equal(isRealText(good), true, good);
  assert.equal(isSubOrderNo(NO_DATA), false);
  assert.equal(isSubOrderNo("357397100892863040"), false);
});

test("a report row is saved only when every value is real", () => {
  assert.equal(reportRowProblem(row), null);
  assert.equal(reportRowProblem({ ...row, status: "", quantity: "1", paymentDate: "2026-12-14" }), null);
  const bad = { subOrderNo: "TOTAL", orderDate: null, productName: "", sku: NO_DATA, status: NO_DATA, quantity: 0.5, listingPrice: "abc", settlement: "pending", paymentDate: "soon" };
  for (const [key, value] of Object.entries(bad)) assert.ok(reportRowProblem({ ...row, [key]: value }), key);
});

test("claim ticket files", () => {
  const header = ["Ticket ID", "Suborder Number", "Ticket Status", "SKU"];
  const { tickets, errors } = parseTicketRows([header, ["795627787469", row.subOrderNo, "Open", "A"], [NO_DATA, "", "", ""], ["abc", row.subOrderNo, "Open", "A"], ["795627787470", "123", "Open", "A"]]);
  assert.deepEqual([tickets.length, errors.length], [1, 2]);
});

test("bank statement dates are read day first", () => {
  assert.equal(parseStatementDate("05/12/2026").toISOString().slice(0, 10), "2026-12-05");
  assert.equal(parseStatementDate("5-Dec-26").toISOString().slice(0, 10), "2026-12-05");
  assert.equal(parseStatementDate("2026-12-05").toISOString().slice(0, 10), "2026-12-05");
  for (const bad of ["31/02/2026", "Date", "", NO_DATA]) assert.equal(parseStatementDate(bad), null, bad);
});
