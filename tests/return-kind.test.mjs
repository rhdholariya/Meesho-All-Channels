import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyReturn } from "../src/lib/returns.ts";

/**
 * Flipkart writes RETURNED for a courier return and a customer return alike, so the kind can
 * only come from a report that names it. Reading it off the order status counted 14 orders as
 * customer returns that Flipkart never called that, and pushed customer plus courier past the
 * total Flipkart itself reports.
 */

const kinds = (orderStatus, returnStatus = "") =>
  Object.entries(classifyReturn(orderStatus.toLowerCase(), returnStatus.toLowerCase()))
    .filter(([, v]) => v)
    .map(([k]) => k);

test("a return the reports have named is counted as that kind", () => {
  assert.deepEqual(kinds("RETURNED", "Customer Return"), ["isReturn"]);
  assert.deepEqual(kinds("RETURNED", "Courier RTO"), ["isRto"]);
});

test("a bare RETURNED is a return of no known kind, not a customer return", () => {
  assert.deepEqual(kinds("RETURNED"), ["isUntypedReturn"]);
  assert.deepEqual(kinds("Return in progress"), ["isUntypedReturn"]);
});

test("the two kinds never both apply, so they add up", () => {
  for (const [status, ret] of [["RTO", "Customer Return"], ["RETURNED", "Courier RTO"], ["RTO_COMPLETE", ""]]) {
    const k = kinds(status, ret);
    assert.equal(k.length, 1, `${status} / ${ret} landed in ${k.length} buckets: ${k.join(", ")}`);
  }
});

test("an order that never came back is in no bucket", () => {
  assert.deepEqual(kinds("DELIVERED"), []);
  assert.deepEqual(kinds("SHIPPED"), []);
});

test("Meesho's own wording still lands where it did", () => {
  assert.deepEqual(kinds("RTO", "Courier RTO"), ["isRto"]);
  assert.deepEqual(kinds("Delivered", "Customer Return"), ["isReturn"]);
});
