/**
 * Which of the two kinds of return an order is, if either.
 *
 * An order is a courier return or a customer return, never both. A channel that reports only
 * "returned" would otherwise land in both counts and the two would not add up to the returns
 * the channel itself shows.
 *
 * Only a return whose kind is actually known counts as one. Flipkart's orders report says
 * RETURNED for a courier return and a customer return alike, so reading the kind off the order
 * status invents customer returns: 14 of them on the first month's data, which pushed the two
 * counts past the total Flipkart itself reports. The kind comes from the returns report or the
 * profit and loss report, which name it. Until one of those covers the order its return has no
 * kind, and it is counted and shown as exactly that.
 *
 * Both arguments are already lowercased.
 */
export function classifyReturn(orderStatus: string, returnStatus: string) {
  const isRto = returnStatus.includes("courier rto") || orderStatus.includes("rto");
  const isReturn = !isRto && returnStatus.includes("customer return");
  const isUntypedReturn = !isRto && !isReturn && orderStatus.includes("return");
  return { isRto, isReturn, isUntypedReturn };
}
