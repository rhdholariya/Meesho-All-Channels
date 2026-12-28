import assert from "node:assert/strict";
import test from "node:test";
import {
  cleanCell,
  flipkartDate,
  flipkartDay,
  flipkartReportDate,
  isFlipkartOrderId,
  isFlipkartOrderItemId,
  money,
  normalizeHeader,
  orderItemId,
  orderStatusOf,
  returnStageOf,
  returnTypeOf,
  skuCandidates,
} from "../src/lib/flipkart.ts";
import { isSellerId } from "../src/lib/business.ts";
import { channelOf } from "../src/lib/channels.ts";

test("headings are matched whatever Flipkart adds to them", () => {
  // The payment reports write the formula and the unit into the heading itself.
  assert.equal(normalizeHeader("Bank Settlement Value (Rs.) \n= SUM(J:R)"), "bank settlement value");
  assert.equal(normalizeHeader("Commission Rate (%)"), "commission rate");
  assert.equal(normalizeHeader("Pick And Pack Fee (Rs.)"), "pick and pack fee");
  assert.equal(normalizeHeader("Chargeable Wt. Slab (In Kgs)"), "chargeable wt. slab");
  assert.equal(normalizeHeader(" Payment Date"), "payment date");
  assert.equal(normalizeHeader("order_item_id"), "order item id");
  assert.equal(normalizeHeader("Income Tax Credits (Rs.)\n[TDS]"), "income tax credits");
  assert.equal(normalizeHeader(null), "");
});

test("an order item ID is read the same from every report", () => {
  // The orders report labels and quotes it; the payment and returns reports do not.
  assert.equal(orderItemId('"""OI:339149711803439400"""'), "339149711803439400");
  assert.equal(orderItemId("OI:339149711803439400"), "339149711803439400");
  assert.equal(orderItemId("339332541883174100"), "339332541883174100");
  assert.ok(isFlipkartOrderItemId("OI:339149711803439400"));
  assert.ok(isFlipkartOrderItemId("339332541883174100"));
  assert.ok(!isFlipkartOrderItemId("OD339332541883174100"));
  assert.ok(!isFlipkartOrderItemId("357397100892863040_1")); // a Meesho sub order
  assert.ok(isFlipkartOrderId("OD339332541883174100"));
  assert.ok(!isFlipkartOrderId("339332541883174100"));
});

test("empty cells are never mistaken for values", () => {
  assert.equal(cleanCell("NA"), "");
  assert.equal(cleanCell('"""  """'), "");
  assert.equal(cleanCell(null), "");
  assert.equal(cleanCell('"""Ruhi diaper 01 - S 75 Pieces"""'), "Ruhi diaper 01 - S 75 Pieces");
  assert.equal(cleanCell("skirt_cream_01"), "skirt_cream_01");
});

test("both spellings of a seller SKU are offered", () => {
  assert.deepEqual(skuCandidates('"""SKU:R00S_75"""'), ["SKU:R00S_75", "R00S_75"]);
  assert.deepEqual(skuCandidates("skirt_cream_01"), ["skirt_cream_01"]);
  assert.deepEqual(skuCandidates("NA"), []);
});

test("Flipkart order statuses become the statuses this app stores", () => {
  assert.equal(orderStatusOf("CANCELLED"), "Cancelled");
  assert.equal(orderStatusOf("DELIVERED"), "Delivered");
  assert.equal(orderStatusOf("SHIPPED"), "Shipped");
  assert.equal(orderStatusOf("READY_TO_DISPATCH"), "Shipped");
  assert.equal(orderStatusOf("RETURN_REQUESTED"), "Customer Return");
  assert.equal(orderStatusOf("COURIER_RETURN"), "Courier RTO");
  assert.equal(orderStatusOf(""), "Shipped");
});

test("a courier return is told apart from a customer return", () => {
  // "Logistics Return" in the payment reports, "courier_return" in the returns report.
  assert.equal(returnTypeOf("Logistics Return"), "Courier RTO");
  assert.equal(returnTypeOf("courier_return"), "Courier RTO");
  assert.equal(returnTypeOf("Customer Return"), "Customer Return");
  assert.equal(returnTypeOf("customer_return"), "Customer Return");
  assert.equal(returnTypeOf("NA", "NA"), "None");
  // The first column that says anything wins.
  assert.equal(returnTypeOf("NA", "Customer Return"), "Customer Return");
});

test("how far a reverse shipment has got", () => {
  assert.equal(returnStageOf("in_transit", "Open"), "In Transit");
  assert.equal(returnStageOf("delivered", "Closed"), "Delivered");
  assert.equal(returnStageOf("", "Closed"), "Delivered");
  assert.equal(returnStageOf("lost", "Open"), "Lost");
  assert.equal(returnStageOf("", "Open"), "Return Initiated");
});

test("dates in every shape the reports use", () => {
  assert.equal(flipkartDay("2026-12-05"), "2026-12-05");
  assert.equal(flipkartDay("2026-11-14 13:06:43"), "2026-11-14");
  assert.equal(flipkartDay("14 December, 2026"), "2026-12-14");
  assert.equal(flipkartDay("05/12/2026"), "2026-12-05");
  assert.equal(flipkartDay("NA"), null);
  assert.equal(flipkartDay(""), null);
  assert.equal(flipkartDate("not a date"), null);
  // A year outside the range a seller account can have is refused, not guessed at.
  assert.equal(flipkartDate("1999-01-01"), null);
});

test("money keeps the sign Flipkart gives it", () => {
  assert.equal(money("269.452"), 269.452);
  assert.equal(money("-1.29"), -1.29);
  assert.equal(money("₹1,234.50"), 1234.5);
  assert.equal(money("NA"), 0);
  assert.equal(money(null), 0);
});

test("the day a report was made comes from the stamp in its name", () => {
  // Flipkart names every file <uuid>_<epoch ms>.xlsx.
  assert.equal(flipkartReportDate("71f910cf-d16d-4a9b-8485-d8cfc712eb61_1797088340000.xlsx", "2027-01-01"), "2026-12-12");
  assert.equal(flipkartReportDate("report.xlsx", "2027-01-01"), "2027-01-01");
});

test("each channel keeps its own seller ID shape", () => {
  assert.ok(isSellerId("FLIPKART", "79d12fe82de943fb"));
  assert.ok(!isSellerId("FLIPKART", "abc"));
  assert.ok(isSellerId("MEESHO", "5132460"));
  assert.ok(!isSellerId("MEESHO", "79d12fe82de943fb"));
});

test("a channel says what it calls things", () => {
  assert.equal(channelOf("FLIPKART").orderIdLabel, "Order item ID");
  assert.equal(channelOf("MEESHO").orderIdLabel, "Sub Order ID");
  assert.ok(channelOf("FLIPKART").reportsSupported);
  assert.ok(!channelOf("FLIPKART").labelsSupported);
  assert.ok(channelOf("MEESHO").labelsSupported);
});
