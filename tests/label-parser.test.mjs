import test from "node:test";
import assert from "node:assert/strict";
import { readLabelPage } from "../src/lib/label-parser.ts";

const label = ({ id = "357132781447855936_1", po = "357132781447855936", awb = "1490844292386444", before = [] } = {}) => [
  "Customer Address", "Name", "9876543210", ...before, "Destination Code", awb, "Product Details", "Order No.", id, "TAX INVOICE", "Purchase Order No.", po,
];

test("reads the sub order and AWB, not a phone number in the address", () => {
  assert.deepEqual(readLabelPage(label()), {
    kind: "label", subOrderNos: ["357132781447855936_1"], awb: "1490844292386444", labelType: "Original",
  });
});

test("an exchange label without an invoice is accepted as an exchange", () => {
  const page = ["Customer Address", "Exchange", "SF4611615888MEO", "Product Details", "Order No.", "357216869307623040_1"];
  assert.deepEqual(readLabelPage(page), {
    kind: "label", subOrderNos: ["357216869307623040_1"], awb: "SF4611615888MEO", labelType: "Exchange",
  });
});

test("never guesses when the invoice disagrees, the number is missing, or a page holds several labels", () => {
  assert.equal(readLabelPage(label({ po: "999999999999999999" })).kind, "problem");
  assert.equal(readLabelPage(label({ id: "" })).kind, "problem");
  assert.equal(readLabelPage([...label(), ...label({ id: "357132781447855999_1" })]).kind, "problem");
});

test("manifests are not labels", () => {
  assert.equal(readLabelPage(["Courier : Delhivery", "Sub Order No.", "AWB", "35714377393"]).kind, "other");
  assert.equal(readLabelPage(["Picklist", "SKU"]).kind, "other");
});
