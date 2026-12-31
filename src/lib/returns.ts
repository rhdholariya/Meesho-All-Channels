/**
 * Which of the two kinds of return an order is, if either.
 *
 * An order is a courier return or a customer return, never both. A channel that reports only
 * "returned" would otherwise land in both counts and the two would not add up to the returns
 * the channel itself shows.
 *
 * The order status is trusted here because by this point it has already been resolved. On
 * Flipkart orderStatusOf turns RETURN_REQUESTED and RETURNED into "Customer Return", and the
 * returns report and the profit and loss report then correct the ones that were really the
 * courier's, writing "Courier RTO" into returnStatus. The courier check runs first so that
 * correction wins.
 *
 * Counting only the returns a report had already named was tried and was wrong. It dropped the
 * 14 orders sitting at RETURN_REQUESTED, which the returns report does not carry because that
 * report lists approved returns only, and took the card from 47 to 33 when Flipkart's own
 * returns panel, filtered to Customer Return, says 47. A return request is by nature the
 * customer's: nobody requests an RTO, the courier raises it when delivery fails.
 *
 * Both arguments are already lowercased.
 */
export function classifyReturn(orderStatus: string, returnStatus: string) {
  const isRto = returnStatus.includes("courier rto") || orderStatus.includes("rto");
  const isReturn = !isRto && (returnStatus.includes("customer return") || orderStatus.includes("return"));
  return { isRto, isReturn };
}
