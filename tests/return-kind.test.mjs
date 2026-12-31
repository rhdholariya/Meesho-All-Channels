import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyReturn } from "../src/lib/returns.ts";

/**
 * The counts these produce are checked against Flipkart's own returns panel, which for
 * December says 47 customer returns. Counting only the returns a report had already named
 * gave 33: it dropped the 14 orders still at RETURN_REQUESTED, which the returns report does
 * not carry because it lists approved returns only.
 */

const kinds = (orderStatus, returnStatus = "") =>
  Object.entries(classifyReturn(orderStatus.toLowerCase(), returnStatus.toLowerCase()))
    .filter(([, v]) => v)
    .map(([k]) => k);

test("a return the reports have named is counted as that kind", () => {
  assert.deepEqual(kinds("Customer Return", "Customer Return"), ["isReturn"]);
  assert.deepEqual(kinds("Courier RTO", "Courier RTO"), ["isRto"]);
});

test("a return request is the customer's: nobody requests an RTO", () => {
  assert.deepEqual(kinds("Customer Return"), ["isReturn"]);
});

test("a named courier return beats the order status, so the report's correction wins", () => {
  // The orders report calls a bare RETURNED a customer return; the returns report knows better.
  assert.deepEqual(kinds("Customer Return", "Courier RTO"), ["isRto"]);
});

test("the two kinds never both apply, so they add up to the channel's own total", () => {
  for (const [status, ret] of [["RTO", "Customer Return"], ["Customer Return", "Courier RTO"], ["RTO_COMPLETE", ""]]) {
    const k = kinds(status, ret);
    assert.equal(k.length, 1, `${status} / ${ret} landed in ${k.length} buckets: ${k.join(", ")}`);
  }
});

test("an order that never came back is in no bucket", () => {
  assert.deepEqual(kinds("DELIVERED"), []);
  assert.deepEqual(kinds("SHIPPED"), []);
  assert.deepEqual(kinds("Cancelled"), []);
});

test("Meesho's own wording still lands where it did", () => {
  assert.deepEqual(kinds("RTO", "Courier RTO"), ["isRto"]);
  assert.deepEqual(kinds("Delivered", "Customer Return"), ["isReturn"]);
});
