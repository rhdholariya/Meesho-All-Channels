import assert from "node:assert/strict";
import test from "node:test";
import { supplierIdOf, wrongBusiness } from "../src/lib/business.ts";

const ruhi = { id: "r", businessName: "Ruhi Enterprise", platform: "MEESHO", supplierId: "1111111" };
const aruhi = { id: "a", businessName: "Aruhi Traders", platform: "MEESHO", supplierId: null };

test("supplier ID from Meesho file names", () => {
  assert.equal(supplierIdOf("5132460_SP_ORDER_ADS_REFERRAL_PAYMENT_FILE_OUTSTANDING_PAYMENT_unscheduled.xlsx"), "5132460");
  assert.equal(supplierIdOf("reports/5132460_SP_ORDER_X.xlsx"), "5132460");
  assert.equal(supplierIdOf("Supplier-5132460_Status-all_2026-12-01.csv"), "5132460");
  assert.equal(supplierIdOf("Orders_2026-11-01_2026-11-23_2026-11-23_11_30-11_35_5132460.csv"), "5132460");
  assert.equal(supplierIdOf("payments.xlsx"), null);
  assert.equal(supplierIdOf("2026-12-01_report.xlsx"), null);
});

test("a report cannot go into another business", () => {
  assert.match(wrongBusiness("1111111", aruhi, ruhi), /belongs to Ruhi Enterprise/);
  assert.match(wrongBusiness("2222222", ruhi, null), /uses 1111111/);
  assert.equal(wrongBusiness("1111111", ruhi, ruhi), null);
  assert.equal(wrongBusiness("2222222", aruhi, null), null);
  assert.equal(wrongBusiness(null, ruhi, null), null);
});
