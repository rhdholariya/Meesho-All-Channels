import test from "node:test";
import assert from "node:assert/strict";

function roundToTwo(num) {
  if (num === null || num === undefined || isNaN(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

function calculateProductMargin(inputs, settlementAmount) {
  const totalCost = roundToTwo(
    inputs.basePrice +
      inputs.packingCharge +
      inputs.shippingLabelCharge +
      inputs.petrolTransportCharge +
      inputs.otherCharge
  );

  const settlement = roundToTwo(settlementAmount);
  const grossMargin = roundToTwo(settlement - totalCost);
  const grossMarginPercentage =
    settlement > 0 ? roundToTwo((grossMargin / settlement) * 100) : 0;

  return {
    totalCost,
    settlement,
    grossMargin,
    grossMarginPercentage,
  };
}

function calculateReturnBasedProfit(inputs) {
  const {
    totalOrders,
    rtoRatePercent,
    customerReturnRatePercent,
    grossMarginPerOrder,
    customerReturnCharge,
  } = inputs;

  if (rtoRatePercent + customerReturnRatePercent > 100) {
    throw new Error(
      "Combined RTO Rate and Customer Return Rate cannot exceed 100%."
    );
  }

  const R = rtoRatePercent / 100;
  const C = customerReturnRatePercent / 100;
  const N = totalOrders;
  const M = grossMarginPerOrder;
  const RC = customerReturnCharge;

  const rtoOrders = roundToTwo(N * R);
  const customerReturns = roundToTwo(N * C);
  const deliveredOrders = roundToTwo(N * (1 - R - C));

  const totalGrossMargin = roundToTwo(deliveredOrders * M);
  const totalCustomerReturnCharges = roundToTwo(N * C * RC);

  const netProfit = roundToTwo(totalGrossMargin - totalCustomerReturnCharges);
  const netProfitPerOrder = N > 0 ? roundToTwo(netProfit / N) : 0;
  const returnImpactPerOrder = roundToTwo(M - netProfitPerOrder);

  return {
    totalOrders: N,
    rtoOrders,
    customerReturns,
    deliveredOrders,
    grossMarginPerOrder: M,
    totalGrossMargin,
    totalCustomerReturnCharges,
    netProfit,
    netProfitPerOrder,
    returnImpactPerOrder,
  };
}

test("1. Margin Calculator Test (Specification Example)", () => {
  const inputs = {
    basePrice: 313,
    packingCharge: 10,
    shippingLabelCharge: 1,
    petrolTransportCharge: 2,
    otherCharge: 4,
  };
  const settlement = 390;

  const result = calculateProductMargin(inputs, settlement);

  assert.equal(result.totalCost, 330, "Total cost must be 330");
  assert.equal(result.grossMargin, 60, "Gross margin must be 60");
  assert.equal(result.settlement, 390);
  assert.equal(result.grossMarginPercentage, 15.38);
});

test("2. Return-Based Profit Algorithm Test (Specification Example)", () => {
  const inputs = {
    totalOrders: 100,
    rtoRatePercent: 18,
    customerReturnRatePercent: 7,
    grossMarginPerOrder: 60,
    customerReturnCharge: 175,
  };

  const result = calculateReturnBasedProfit(inputs);

  assert.equal(result.totalOrders, 100);
  assert.equal(result.rtoOrders, 18);
  assert.equal(result.customerReturns, 7);
  assert.equal(result.deliveredOrders, 75, "Delivered orders must be 75");
  assert.equal(result.totalGrossMargin, 4500, "Total gross margin must be 4,500");
  assert.equal(
    result.totalCustomerReturnCharges,
    1225,
    "Customer return charges must be 1,225"
  );
  assert.equal(result.netProfit, 3275, "Net profit must be 3,275");
  assert.equal(
    result.netProfitPerOrder,
    32.75,
    "Net profit per total order must be 32.75"
  );
  assert.equal(
    result.returnImpactPerOrder,
    27.25,
    "Return impact per order must be 27.25"
  );
});

test("3. Validation on Rates > 100%", () => {
  assert.throws(
    () => {
      calculateReturnBasedProfit({
        totalOrders: 100,
        rtoRatePercent: 80,
        customerReturnRatePercent: 30,
        grossMarginPerOrder: 60,
        customerReturnCharge: 175,
      });
    },
    { message: /cannot exceed 100%/ }
  );
});
