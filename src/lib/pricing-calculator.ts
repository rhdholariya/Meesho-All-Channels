import { roundToTwo } from "./utils";

/** Used for a SKU until its own rates are saved in Pricing & Margin. */
export const DEFAULT_RTO_RATE = 18;
export const DEFAULT_CUSTOMER_RETURN_RATE = 7;

export interface CostInputs {
  basePrice: number;
  packingCharge: number;
  shippingLabelCharge: number;
  petrolTransportCharge: number;
  otherCharge: number;
  customerReturnCharge?: number;
}

export interface MarginResult {
  totalCost: number; // Final Padtar Price
  settlement: number;
  grossMargin: number;
  grossMarginPercentage: number;
}

export interface ReturnProfitInputs {
  totalOrders: number;
  rtoRatePercent: number; // e.g. 18 for 18%
  customerReturnRatePercent: number; // e.g. 7 for 7%
  grossMarginPerOrder: number; // M
  customerReturnCharge: number; // RC e.g. 175
}

export interface ReturnProfitResult {
  totalOrders: number;
  rtoOrders: number;
  customerReturns: number;
  deliveredOrders: number;
  grossMarginPerOrder: number;
  totalGrossMargin: number;
  totalCustomerReturnCharges: number;
  netProfit: number;
  netProfitPerOrder: number;
  returnImpactPerOrder: number;
}

export interface NetMarginInputs {
  settlement?: number;
  settlementAmount?: number;
  totalCost?: number; // padtar price
  grossMargin?: number;
  rtoRatePercent?: number; // default 18
  customerReturnRatePercent?: number; // default 7
  customerReturnCharge?: number; // default 175
}

export interface NetMarginResult {
  grossMargin: number;
  grossMarginPercentage: number;
  netMargin: number; // Net Margin in ₹ per dispatched unit
  netMarginPercentage: number; // Net Margin % of settlement
  deliveredRatio: number;
  customerReturnCostPerOrder: number;
}

/**
 * Calculates Final Padtar Price (Total Cost) and Gross Margin
 */
export function calculateProductMargin(
  inputs: CostInputs,
  settlementAmount: number
): MarginResult {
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

/**
 * Calculates Expected Net Profit considering RTO and Customer Return rates
 */
export function calculateReturnBasedProfit(
  inputs: ReturnProfitInputs
): ReturnProfitResult {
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

/**
 * Calculates unit Net Margin (actual expected profit per order after subtracting
 * RTO risk ratio and Customer Return penalty charges).
 */
export function calculateNetMargin(inputs: NetMarginInputs): NetMarginResult {
  const settlement = roundToTwo(inputs.settlement ?? inputs.settlementAmount ?? 0);
  const totalCost = roundToTwo(inputs.totalCost ?? 0);
  const grossMargin =
    inputs.grossMargin !== undefined
      ? roundToTwo(inputs.grossMargin)
      : roundToTwo(settlement - totalCost);
  const grossMarginPercentage =
    settlement > 0 ? roundToTwo((grossMargin / settlement) * 100) : 0;

  const R = (inputs.rtoRatePercent ?? DEFAULT_RTO_RATE) / 100;
  const C = (inputs.customerReturnRatePercent ?? DEFAULT_CUSTOMER_RETURN_RATE) / 100;

  const deliveredRatio = Math.max(0, 1 - R - C);
  const customerReturnCostPerOrder = roundToTwo(C * (inputs.customerReturnCharge ?? 175));
  const netMargin = roundToTwo(deliveredRatio * grossMargin - customerReturnCostPerOrder);
  const netMarginPercentage =
    settlement > 0 ? roundToTwo((netMargin / settlement) * 100) : 0;

  return {
    grossMargin,
    grossMarginPercentage,
    netMargin,
    netMarginPercentage,
    deliveredRatio,
    customerReturnCostPerOrder,
  };
}
