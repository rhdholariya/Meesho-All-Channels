import assert from "node:assert/strict";
import test from "node:test";
import { labelOwner, wrongLabelOwner } from "../src/lib/label-owner.ts";

const ruhi = { id: "r", businessName: "Ruhi Enterprise", platform: "MEESHO", businessGstin: "24AITPD3068N1ZT" };
const aruhi = { id: "a", businessName: "Aruhi Traders", platform: "MEESHO", businessGstin: "24IUGPD4858B1ZR" };
const flipkart = { ...aruhi, id: "f", platform: "FLIPKART" };
const all = [ruhi, aruhi, flipkart];
const label = ({ sender = "ARUHI TRADER", gstin = aruhi.businessGstin, buyer = [] } = {}) => [
  "Customer Address", "Ruhi Enterprise fan", "If undelivered, return to:", sender, "Surat", "Delhivery", "Product Details", ...buyer,
  ...(gstin ? ["Sold by : SOMEONE", "Gujarat, 395013", `GSTIN - ${gstin}`] : []),
];
const id = (texts, list = all) => labelOwner(texts, list).business?.id ?? null;

test("the seller's GSTIN decides the business", () => {
  assert.equal(id(label()), "a");
  assert.equal(id(label({ sender: "RUHI ENTERPRISE_D", gstin: ruhi.businessGstin })), "r");
  assert.equal(id(label({ buyer: [`GSTIN - ${ruhi.businessGstin}`] })), "a", "a buyer's GSTIN is not the seller's");
});

test("an exchange label uses the return address, and Ruhi is not found inside Aruhi", () => {
  assert.equal(id(label({ gstin: null })), "a");
  assert.equal(id(label({ gstin: null, sender: "RUHI ENTERPRISE_D" })), "r");
  assert.equal(id(label({ gstin: null }), [ruhi]), null);
});

test("an unclear label is never given to a business", () => {
  assert.equal(id(label({ gstin: "24AAAAA0000A1Z5" })), null, "an unknown GSTIN wins over a matching name");
  assert.equal(id(label({ gstin: null, sender: "SOMEONE ELSE" })), null);
  assert.equal(id(label(), [ruhi, aruhi, { ...aruhi, id: "a2" }]), null);
  assert.equal(id(["Customer Address"]), null);
});

test("Upload Labels refuses another business's label", () => {
  assert.match(wrongLabelOwner(labelOwner(label(), all), "r"), /belongs to Aruhi Traders/);
  assert.equal(wrongLabelOwner(labelOwner(label(), all), "a"), null);
  assert.equal(wrongLabelOwner(labelOwner(["?"], all), "r"), null);
});
