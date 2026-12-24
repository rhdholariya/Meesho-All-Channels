import assert from "node:assert/strict";
import test from "node:test";
import { rateLevels } from "../src/lib/rate-levels.ts";

test("orders per percentage and the nearest level", () => {
  const returns = rateLevels(1052, 4.28, 4, 10);
  assert.deepEqual(returns.levels.map((l) => l.orders), [42, 53, 63, 74, 84, 95, 105]);
  assert.equal(returns.levels.find((l) => l.current).percent, 4);
  const rto = rateLevels(1052, 11.79, 10, 18);
  assert.deepEqual(rto.levels.map((l) => l.orders), [105, 116, 126, 137, 147, 158, 168, 179, 189]);
  assert.equal(rto.levels.find((l) => l.current).percent, 12);
});

test("rates outside the scale and no orders", () => {
  assert.equal(rateLevels(100, 3.49, 4, 10).position, "below");
  assert.equal(rateLevels(100, 3.99, 4, 10).position, "inside");
  assert.equal(rateLevels(100, 10.5, 4, 10).position, "above");
  assert.equal(rateLevels(0, 0, 4, 10).position, "none");
});
