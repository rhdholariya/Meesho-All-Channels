import assert from "node:assert/strict";
import test from "node:test";
import { countProducts, planSort, productFromDescription, productFromSku, readSortPage } from "../src/lib/label-sort.ts";

let n = 0;
const label = (description, courier, sku = "SKU", before = []) => {
  const po = String(357132781447850000n + BigInt(++n)).padEnd(18, "0");
  const invoice = description === null ? [] : ["TAX INVOICE", "Purchase Order No.", po, "Description", "HSN", "Qty", "Total", ...description.split(/(?<=to) /), "4818", "1", "Total"];
  return ["Customer Address", ...before, courier, "Pickup", "Destination Code", "1490844292386444", "Product Details", "SKU", "Size", "Qty", "Color", "Order No.", sku, "Free Size", "1", "NA", `${po}_1`, ...invoice];
};
const baby = (size, pack) => `Baby Diapar || ${size} Size || 9 to 14 Kg capacity || ${pack} Pcs Of 1 Pack - Free Size`;
const adult = (size) => `Adult Diaper || ${size} Size || 90 to 120 cm waist capacity || 20 Pcs Of 1 Pack - Free Size`;
const plan = (pages) => planSort(pages.map(readSortPage));

test("couriers one after another, each with its products in order and L 75 last", () => {
  const products = [adult("M"), adult("L"), adult("XL"), adult("XXL"), baby("S", 25), baby("S", 50), baby("S", 75), baby("M", 25), baby("M", 50), baby("M", 75), baby("L", 25), baby("L", 50), baby("L", 75)];
  const couriers = ["Delhivery", "Shadowfax", "Xpress Bees", "Valmo"];
  const wanted = couriers.flatMap((c) => products.map((p) => label(p, c)));
  // a fixed shuffle
  const shuffled = wanted.map((page, i) => ({ page, key: (i * 37) % 53 })).sort((a, b) => a.key - b.key).map((x) => x.page);
  const result = plan(shuffled);
  assert.deepEqual(result.order.map((i) => wanted.indexOf(shuffled[i])), wanted.map((_, i) => i));
  assert.equal(result.groups.length, 52);
  assert.deepEqual(result.groups.filter((g) => g.type === "last").map((g) => [g.courier, g.to]), couriers.map((c, i) => [c, (i + 1) * 13]));
});

test("same product and courier keep their order, and other products close their courier's part", () => {
  const result = plan([label(baby("L", 75), "Valmo"), label(baby("L", 40), "Valmo"), label("Miss Moms Cotton Filled Sanitary Pads XXL 320mm, Pack of 40", "Delhivery"), label(baby("L", 75), "ValmoPlus"), label(baby("L", 75), "Delhivery"), label(baby("L", 50), "Valmo")]);
  assert.deepEqual(result.order, [2, 4, 5, 1, 0, 3]);
  assert.equal(result.attention.length, 0);
});

test("an exchange label without an invoice uses its SKU", () => {
  const result = plan([label(baby("L", 75), "Delhivery"), label(null, "Shadowfax", "ARUHI_LAV_L_50"), label(baby("M", 75), "Valmo", "J0O8j4O9"), label(null, "Delhivery", "J0O8j4O9")]);
  assert.deepEqual(result.order, [3, 0, 1, 2]);
});

test("a page is never lost: invoice pages follow their label, lists go to the end, unreadable ones are reported", () => {
  const result = plan([label(baby("L", 75), "Valmo"), ["Terms", "continued"], ["Picklist", "SKU"], label(baby("S", 50), "Blue Dart"), label(null, "Valmo", "")]);
  assert.deepEqual(result.order, [4, 0, 1, 3, 2]);
  assert.deepEqual(result.attention.map((a) => a.originalPage), [5, 4]);
});

test("a courier named in the customer's address is ignored", () => {
  assert.equal(readSortPage(label(baby("L", 75), "Valmo", "SKU", ["Near Delhivery office, Surat"]), 0).info.courier, "Valmo");
});

test("product names and SKUs", () => {
  assert.deepEqual(productFromDescription("Baby Diaper Pants for Babies Pack of 75 Large Disposable with Elastic Waistband and Animal Prints - Free Size"), { kind: "Baby", size: "L", pack: 75 });
  assert.deepEqual(productFromSku("R00A_XL_20"), { kind: "Adult", size: "XL", pack: 20 });
  assert.equal(productFromSku("J0O8j4O9"), null);
});

test("the summary counts every label once, over all couriers and in packing order", () => {
  const pages = [label(baby("L", 75), "Valmo"), label(baby("S", 25), "Valmo"), label(baby("L", 40), "Shadowfax"), label(baby("S", 25), "Delhivery"), label(adult("XL"), "Valmo"), label(baby("L", 75), "Blue Dart"), label(null, "Valmo", ""), ["Picklist", "SKU"]];
  const result = plan(pages);
  const summary = countProducts(result.groups);
  assert.deepEqual(summary.map((s) => [s.name, s.labels]), [["Adult Diaper XL, 20 Pcs", 1], ["Baby Diaper S, 25 Pcs", 2], ["Baby Diaper L, 40 Pcs", 1], ["Could not be read", 1], ["Baby Diaper L, 75 Pcs", 2]]);
  assert.equal(summary.reduce((sum, s) => sum + s.labels, 0), result.labels);
});
