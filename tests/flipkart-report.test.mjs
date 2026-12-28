// Reads workbooks laid out exactly like the real Flipkart Seller Hub reports.
//
// Every heading below is copied verbatim from a downloaded report, line breaks, double
// spaces, "(Rs.)" and all, because finding a column by its heading is the one thing that
// breaks silently when Flipkart changes a file.
import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { dataRows, detectFlipkartReport, readTable, returnRows, rowProblem } from "../src/lib/flipkart-report.ts";

/** A workbook with one sheet whose cells are given by their address. */
async function book(sheetName, cells, extraSheets = []) {
  const wb = new ExcelJS.Workbook();
  for (const name of extraSheets) wb.addWorksheet(name);
  const ws = wb.addWorksheet(sheetName);
  for (const [ref, value] of Object.entries(cells)) ws.getCell(ref).value = value;
  return wb;
}

/* The Settled Transactions report: group headings on row 1, headings on row 2,
   sub-headings on row 3, data from row 4. It leads with the NEFT ID. */
const SETTLED_HEADERS = {
  A1: "Payment Details", H1: "Transaction Summary", T1: "Marketplace Fees", AK1: "Taxes", BD1: "Order Details",
  A2: "NEFT ID", B2: "Neft Type", C2: " Payment Date", D2: "Bank Settlement Value (Rs.) \n= SUM(J:R)",
  E2: "Input GST + TCS Credits (Rs.)\n[GST+TCS]", F2: "Income Tax Credits (Rs.)\n[TDS]",
  H2: "Order ID", I2: "Order item ID", J2: "Sale Amount (Rs.)", K2: "Total Offer Amount (Rs.)",
  N2: "Marketplace Fee (Rs.)\n= SUM (V:AI)", O2: "Taxes (Rs.)", R2: "Refund (Rs.)", Q2: "Protection Fund (Rs.)",
  U2: "Commission Rate (%)", V2: "Commission (Rs.)", W2: "Fixed Fee  (Rs.)", X2: "Collection Fee (Rs.)",
  Y2: "Pick And Pack Fee (Rs.)", Z2: "Shipping Fee (Rs.)", AA2: "Reverse Shipping Fee (Rs.)",
  AK2: "TCS (Rs.)", AL2: "TDS (Rs.)", AM2: "GST on MP Fees (Rs.)", AP2: "Item GST Rate (%)",
  BD2: "Order Date", BE2: "Dispatch Date", BF2: "Fulfilment Type", BG2: "Seller SKU", BH2: "Quantity",
  BK2: "Return Type", BM2: "Item Return Status",
  BR3: "Total (Rs.) \n",
};

/* The Outstanding report: the same layout, but it leads with the due date and has no NEFT
   ID, so every column after it sits two places to the left. */
const OUTSTANDING_HEADERS = {
  A1: "Payment Details", F1: "Transaction Summary", R1: "Marketplace Fees", AI1: "Taxes", BB1: "Order Details",
  A2: "Due Date", B2: "Bank Settlement Value (Rs.) \n= SUM(H:P)", C2: "Input GST + TCS Credits (Rs.)\n[GST+TCS]",
  F2: "Order ID", G2: "Order item ID", H2: "Sale Amount (Rs.)", P2: "Refund (Rs.)", O2: "Protection Fund (Rs.)",
  S2: "Commission Rate (%)", T2: "Commission (Rs.)", U2: "Fixed Fee  (Rs.)", V2: "Collection Fee (Rs.)",
  W2: "Pick And Pack Fee (Rs.)", X2: "Shipping Fee (Rs.)", Y2: "Reverse Shipping Fee (Rs.)",
  AI2: "TCS (Rs.)", AJ2: "TDS (Rs.)", AK2: "GST on MP Fees (Rs.)", AN2: "Item GST Rate (%)",
  BB2: "Order Date", BC2: "Dispatch Date", BF2: "Seller SKU", BG2: "Quantity",
  BJ2: "Return Type", BL2: "Item Return Status",
};

const PAYMENT_SHEETS = ["Report Help", "Summary of report"];

test("a Settled Transactions report is recognised and read", async () => {
  const wb = await book("Orders", {
    ...SETTLED_HEADERS,
    A4: "AXISP00012345", C4: "2026-12-12", D4: 269.452,
    H4: "OD339332541883174100", I4: "339332541883174100",
    J4: 271.0, Q4: 0, R4: 0, U4: 0, V4: 0, W4: 0, X4: 0, Y4: 0, Z4: 0, AA4: 0,
    AK4: -1.29, AL4: -0.258, AM4: 0, AP4: 0,
    BD4: "2026-12-05", BE4: "2026-12-10", BF4: "seller_easy_ship", BG4: "skirt_cream_01", BH4: 1.0,
    BK4: "NA", BM4: "NA",
  }, PAYMENT_SHEETS);

  const found = detectFlipkartReport(wb);
  assert.equal(found.report, "SETTLED");
  assert.equal(found.table.firstDataRow, 4);

  const [row] = [...dataRows(found.table, found.report)];
  assert.equal(rowProblem(row), null);
  assert.equal(row.subOrderNo, "339332541883174100");
  assert.equal(row.orderId, "OD339332541883174100");
  assert.equal(row.settlement, 269.45);
  assert.equal(row.saleAmount, 271);
  assert.equal(row.neftId, "AXISP00012345");
  assert.equal(row.paymentDay, "2026-12-12");
  assert.equal(row.sku, "skirt_cream_01");
  assert.equal(row.quantity, 1);
  assert.equal(row.tcs, -1.29);
  assert.equal(row.tds, -0.26);
  assert.equal(row.returnStatus, "None");
  assert.ok(row.hasMoney);
  assert.equal(row.orderDate.toISOString().slice(0, 10), "2026-12-04"); // 2026-12-05 IST
});

test("an Outstanding report is told apart from a settled one, columns and all", async () => {
  const wb = await book("Orders", {
    ...OUTSTANDING_HEADERS,
    A4: "2026-12-22", B4: 269.452,
    F4: "OD339332541883174100", G4: "339332541883174100",
    H4: 271.0, S4: 0, T4: 0, AI4: -1.29, AJ4: -0.258,
    BB4: "2026-12-05", BC4: "2026-12-10", BF4: "skirt_cream_01", BG4: 1.0,
    BJ4: "Logistics Return", BL4: "Expect Product",
  }, PAYMENT_SHEETS);

  const found = detectFlipkartReport(wb);
  assert.equal(found.report, "OUTSTANDING");

  const [row] = [...dataRows(found.table, found.report)];
  assert.equal(row.subOrderNo, "339332541883174100");
  assert.equal(row.settlement, 269.45);
  // Outstanding money has no NEFT ID; its date is the day Flipkart says it is due.
  assert.equal(row.neftId, null);
  assert.equal(row.paymentDay, "2026-12-22");
  assert.equal(row.returnStatus, "Courier RTO");
});

test("the Orders report brings the product and the status the payment reports lack", async () => {
  const wb = await book("Orders", {
    A1: "order_item_id", B1: "order_id", C1: "fulfilment_source", D1: "fulfilment_type",
    E1: "order_date", F1: "order_approval_date", G1: "order_item_status", H1: "sku", I1: "fsn",
    J1: "product_title", K1: "quantity", M1: "delivery_logistics_partner", N1: "pickup_logistics_partner",
    O1: "delivery_tracking_id", S1: "cancellation_reason", AC1: "dispatched_date",
    A2: '"""OI:339149711803439400"""', B2: "OD339149711803439400", C2: "Seller", D2: "NON_FBF",
    E2: "2026-11-14 13:06:43", G2: "CANCELLED", H2: '"""SKU:R00S_75"""', I2: "IIOHSMN8ZZGJCPME",
    J2: '"""Ruhi diaper 01 - S 75 Pieces"""', K2: 1, N2: "flipkartlogistics-cod",
    O2: "FMPC6833014652", S2: "Customer changed mind", AC2: "2026-11-16 10:00:00",
  }, ["Help"]);

  const found = detectFlipkartReport(wb);
  assert.equal(found.report, "ORDERS");
  assert.equal(found.table.firstDataRow, 2);

  const [row] = [...dataRows(found.table, found.report)];
  assert.equal(rowProblem(row), null);
  // The orders report labels and quotes what the other reports write plainly.
  assert.equal(row.subOrderNo, "339149711803439400");
  assert.equal(row.productName, "Ruhi diaper 01 - S 75 Pieces");
  assert.deepEqual(row.skuOptions, ["SKU:R00S_75", "R00S_75"]);
  assert.equal(row.liveOrderStatus, "Cancelled");
  assert.equal(row.catalogId, "IIOHSMN8ZZGJCPME");
  assert.equal(row.awbNumber, "FMPC6833014652");
  assert.equal(row.courierName, "flipkartlogistics-cod");
  assert.equal(row.dispatchDate.toISOString().slice(0, 10), "2026-11-16");
  // It carries no money at all, so it must never overwrite a settlement with zero.
  assert.equal(row.hasMoney, false);
});

test("the Returns report is recognised and its reverse shipments read", async () => {
  const wb = await book("Sheet1", {
    A1: "Location ID", B1: "Order ID", C1: "Order Item ID", D1: "Return ID", E1: "Tracking ID",
    H1: "SKU", I1: "FSN", J1: "Product", K1: "Total Price", L1: "Quantity",
    N1: "Return Requested Date", O1: "Return Approval Date", P1: "Completed Date",
    R1: "Return Delivery Promise Date", S1: "Picked Up Date", T1: "Shipment Type",
    U1: "Return Status", V1: "Completion Status", W1: "Return Type", X1: "Return Reason",
    Y1: "Return Sub-reason", AA1: "Vendor Name",
    A2: "LOCfd9b009d", B2: "OD339347125591845100", C2: "339347125591845100",
    D2: "12225375610198400140742656", E2: "FMPR1021179023", H2: "skirt_cream_01",
    J2: "THE SATYAY FASHION Dyed Women Flared Gold Skirt", K2: "271.0", L2: "1",
    N2: "13 December, 2026", R2: "27 December, 2026", T2: "NORMAL",
    U2: "in_transit", V2: "Open", W2: "customer_return",
    X2: "QUALITY_ISSUE", Y2: "QUALITY_NOT_AS_EXPECTED", AA2: "flipkartlogistics",
  });

  const found = detectFlipkartReport(wb);
  assert.equal(found.report, "RETURNS");

  const [row] = [...returnRows(found.table)];
  assert.equal(row.subOrderNo, "339347125591845100");
  assert.equal(row.returnType, "Customer Return");
  assert.equal(row.returnStatus, "In Transit");
  assert.equal(row.returnReason, "QUALITY_ISSUE - QUALITY_NOT_AS_EXPECTED");
  assert.equal(row.courierName, "flipkartlogistics");
  assert.equal(row.awbNumber, "FMPR1021179023");
  assert.equal(row.pickedUp.toISOString().slice(0, 10), "2026-12-12"); // 13 December IST
});

test("a courier return in the returns report is an RTO, not a customer return", async () => {
  const wb = await book("Sheet1", {
    A1: "Order Item ID", B1: "Return ID", C1: "Return Status", D1: "Completion Status", E1: "Return Type",
    A2: "339334192321914100", B2: "10598525610198705789751296", C2: "in_transit", D2: "Open", E2: "courier_return",
  });
  const found = detectFlipkartReport(wb);
  assert.equal(found.report, "RETURNS");
  const [row] = [...returnRows(found.table)];
  assert.equal(row.returnType, "Courier RTO");
});

test("a Meesho report is never read as a Flipkart one", async () => {
  const wb = await book("Order Payments", {
    A2: "Sub Order No", B2: "Order Date", D2: "Product Name", E2: "Supplier SKU",
    H2: "Live Order Status", N2: "Final Settlement Amount",
    A4: "357397100892863040_1", B4: "2026-12-01", D4: "Diaper", E4: "R00S_75", H4: "Delivered", N4: 100,
  });
  assert.equal(detectFlipkartReport(wb), null);
});

test("a row that is missing what an order needs is refused, not guessed at", async () => {
  const wb = await book("Orders", {
    ...OUTSTANDING_HEADERS,
    A4: "2026-12-22", B4: 10, G4: "339332541883174100", BB4: "", BF4: "skirt_cream_01", BG4: 1,
    A5: "2026-12-22", B5: 10, G5: "not-an-id", BB5: "2026-12-05", BF5: "skirt_cream_01", BG5: 1,
    A6: "2026-12-22", B6: 10, G6: "339332541883174101", BB6: "2026-12-05", BF6: "NA", BG6: 1,
  }, PAYMENT_SHEETS);

  const found = detectFlipkartReport(wb);
  const problems = [...dataRows(found.table, found.report)].map(rowProblem);
  assert.match(problems[0], /order date/);
  assert.match(problems[1], /Order item ID/);
  assert.match(problems[2], /seller SKU/);
});

test("a sheet with no headings this app knows is not a report", async () => {
  const wb = await book("Sheet1", { A1: "Something", B1: "Else", A2: "1", B2: "2" });
  assert.equal(readTable(wb.getWorksheet("Sheet1")), null);
  assert.equal(detectFlipkartReport(wb), null);
});

test("a payment report never reads a returned parcel as a delivered order", async () => {
  // "Product Delivered" here means the parcel reached the seller, not the customer.
  const wb = await book("Orders", {
    ...OUTSTANDING_HEADERS,
    A4: "2026-12-22", B4: 269.452, G4: "339332541883174100", H4: 271.0,
    BB4: "2026-12-05", BF4: "skirt_cream_01", BG4: 1.0,
    BJ4: "Customer Return", BL4: "Product Delivered",
    A5: "2026-12-22", B5: 269.452, G5: "339332541883174101", H5: 271.0,
    BB5: "2026-12-05", BF5: "skirt_cream_01", BG5: 1.0, BJ5: "NA", BL5: "NA",
  }, PAYMENT_SHEETS);

  const found = detectFlipkartReport(wb);
  const [returned, plain] = [...dataRows(found.table, found.report)];
  assert.equal(returned.liveOrderStatus, "Customer Return");
  assert.equal(returned.returnStatus, "Customer Return");
  // An order the payment report says nothing about stays Shipped rather than being guessed at.
  assert.equal(plain.liveOrderStatus, "Shipped");
  assert.equal(plain.returnStatus, "None");
});

test("several reverse shipments of one order item collapse to the newest", async () => {
  // The real returns report lists a failed pickup and its retry as two rows of one order.
  const wb = await book("Sheet1", {
    A1: "Order Item ID", B1: "Return ID", C1: "Return Status", D1: "Completion Status",
    E1: "Return Type", F1: "Tracking ID",
    A2: "339347125591845100", B2: "111", C2: "in_transit", D2: "Open", E2: "customer_return", F2: "FMPR1",
    A3: "339347125591845100", B3: "222", C3: "delivered", D3: "Closed", E3: "customer_return", F3: "FMPR2",
  });
  const found = detectFlipkartReport(wb);
  const rows = [...returnRows(found.table)];
  assert.equal(rows.length, 2);
  assert.equal(rows[0].awbNumber, "FMPR1");
  // The importer keeps the last row of an order item, so the return ends up Delivered.
  assert.equal(rows[1].returnStatus, "Delivered");
  assert.equal(rows[1].awbNumber, "FMPR2");
});

/* The Profit and Loss report heads its columns twice: a group row, then a detail row that
   repeats most of the names. Only the detail row names the return columns. */
const PANDL_HEADERS = {
  A1: "Order Date", B1: "Order ID", C1: "Order Item ID", D1: "SKU Name", H1: "Order Status",
  J1: "Gross Units", K1: "Returned & Cancelled Units",
  L1: "Returned & Cancelled Units (Breakup)", M1: "Returned & Cancelled Units (Breakup)", N1: "Returned & Cancelled Units (Breakup)",
  Q1: "Order Item Value", AB1: "Total Expenses (INR)", BD1: "Bank Settlement [Projected] (INR)",
  BE1: "Amount Settled (INR)", BF1: "Amount Pending (INR)",
  A2: "Order Date", B2: "Order ID", C2: "Order Item ID", D2: "SKU Name", H2: "Order Status",
  J2: "Gross Units", K2: "Returned & Cancelled Units",
  L2: "RTO (Logistics Return)", M2: "RVP (Customer Return)", N2: "Cancelled Units",
  Q2: "Order Item Value", AC2: "Commission Fee", AG2: "Forward Shipping Fee", AI2: "Reverse Shipping Fee",
  AR2: "Taxes (GST)", AS2: "Taxes (TCS)", AT2: "Taxes (TDS)",
  BD2: "Bank Settlement [Projected] (INR)", BE2: "Amount Settled (INR)", BF2: "Amount Pending (INR)",
  BK2: "Payment Date", BM2: "NEFT ID",
};

test("the Profit and Loss report is the one that says what is still owed", async () => {
  const wb = await book("Orders P&L", {
    ...PANDL_HEADERS,
    A3: "2026-12-15", B3: "OD339413999957160100", C3: "339413999957160100", D3: "ROOC_1",
    H3: "DELIVERED", J3: 1, Q3: 342.0, AS3: -1.305, AT3: -0.261,
    BD3: 272.434, BE3: 0, BF3: 272.434, BK3: "2026-12-28", BM3: "NA",
  }, ["Overall Summary", "SKU-level P&L"]);

  const found = detectFlipkartReport(wb);
  assert.equal(found.report, "PANDL");
  // The detail row, not the group row above it, or the return columns would be missing.
  assert.equal(found.table.firstDataRow, 3);

  const [row] = [...dataRows(found.table, found.report)];
  assert.equal(rowProblem(row), null);
  assert.equal(row.subOrderNo, "339413999957160100");
  assert.equal(row.sku, "ROOC_1");
  assert.equal(row.liveOrderStatus, "Delivered");
  assert.equal(row.settlement, 272.43);
  assert.equal(row.settled, 0);
  assert.equal(row.pending, 272.43);
  assert.ok(row.hasMoney);
});

test("the Profit and Loss report counts returned units instead of naming a type", async () => {
  const wb = await book("Orders P&L", {
    ...PANDL_HEADERS,
    A3: "2026-12-07", C3: "339347125591845100", D3: "skirt_cream_01", H3: "RETURN_REQUESTED",
    J3: 2, K3: 2, L3: 0, M3: 2, Q3: 0, AI3: -314, AR3: -15.7,
    BD3: -329.7, BE3: -329.7, BF3: 0, BK3: "2026-12-21", BM3: "NFT-/XUTR/DEUTH026",
    A4: "2026-12-08", C4: "339360676666319100", D4: "skirt_cream_01", H4: "RETURNED",
    J4: 1, K4: 1, L4: 1, M4: 0, Q4: 0, BD4: 0, BE4: 0, BF4: 0,
  }, ["Overall Summary"]);

  const found = detectFlipkartReport(wb);
  const [customer, courier] = [...dataRows(found.table, found.report)];
  assert.equal(customer.returnStatus, "Customer Return");
  assert.equal(customer.reverseShippingFee, -314);
  assert.equal(customer.settled, -329.7);
  // A courier return costs nothing: Flipkart charges reverse shipping only on RVP.
  assert.equal(courier.returnStatus, "Courier RTO");
  assert.equal(courier.reverseShippingFee, 0);
});

test("a courier return is never relabelled a customer return by the P&L status", async () => {
  // Flipkart writes RETURNED for both kinds. Only the RTO and RVP columns tell them apart,
  // and getting this wrong put the same order in both the return and the RTO count.
  const wb = await book("Orders P&L", {
    ...PANDL_HEADERS,
    A3: "2026-12-08", C3: "339360676666319100", D3: "skirt_cream_01", H3: "RETURNED",
    J3: 1, K3: 1, L3: 1, M3: 0, Q3: 0, BD3: 0, BE3: 0, BF3: 0,
    A4: "2026-12-07", C4: "339347125591845100", D4: "skirt_cream_01", H4: "RETURNED",
    J4: 1, K4: 1, L4: 0, M4: 1, Q4: 0, AI4: -174, BD4: -174, BE4: -174, BF4: 0,
    A5: "2026-12-09", C5: "339360676666319101", D5: "skirt_cream_01", H5: "CANCELLED",
    J5: 1, K5: 1, L5: 0, M5: 0, N5: 1, Q5: 0, BD5: 0, BE5: 0, BF5: 0,
  }, ["Overall Summary"]);

  const found = detectFlipkartReport(wb);
  const [rto, rvp, cancelled] = [...dataRows(found.table, found.report)];
  assert.equal(rto.liveOrderStatus, "Courier RTO");
  assert.equal(rto.returnStatus, "Courier RTO");
  assert.equal(rvp.liveOrderStatus, "Customer Return");
  assert.equal(rvp.returnStatus, "Customer Return");
  // A cancelled order is not a return, whatever the unit columns say.
  assert.equal(cancelled.liveOrderStatus, "Cancelled");
  assert.equal(cancelled.returnStatus, "None");
});

test("a settlement report says nothing about what became of an order", async () => {
  // The payment reports have no order status column at all. The reader fills in a stand-in
  // so the row is valid, but it must be marked as a guess: importing one of these over a
  // delivered order once turned 54 of them back into in-transit ones and cut the profit.
  const wb = await book("Orders", {
    ...OUTSTANDING_HEADERS,
    A4: "2026-12-22", B4: 269.452, G4: "339332541883174100", H4: 271.0,
    BB4: "2026-12-05", BF4: "skirt_cream_01", BG4: 1.0, BJ4: "NA", BL4: "NA",
  }, PAYMENT_SHEETS);
  const payment = detectFlipkartReport(wb);
  const [paymentRow] = [...dataRows(payment.table, payment.report)];
  assert.equal(paymentRow.liveOrderStatus, "Shipped");
  assert.equal(paymentRow.knowsStatus, false);

  // The orders report and the P&L do state one, so theirs is trusted.
  const orders = await book("Orders", {
    A1: "order_item_id", E1: "order_date", G1: "order_item_status", H1: "sku", J1: "product_title", K1: "quantity",
    A2: "339332541883174100", E2: "2026-12-05", G2: "DELIVERED", H2: "skirt_cream_01", J2: "Skirt", K2: 1,
  }, ["Help"]);
  const found = detectFlipkartReport(orders);
  const [orderRow] = [...dataRows(found.table, found.report)];
  assert.equal(orderRow.liveOrderStatus, "Delivered");
  assert.equal(orderRow.knowsStatus, true);
});
