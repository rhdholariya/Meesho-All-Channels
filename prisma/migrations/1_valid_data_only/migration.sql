-- Only valid data can be saved, whichever part of the app writes it.

-- Text that is a real value: not blank, not an empty-cell marker, not a message such as Meesho's "No data is available".
CREATE FUNCTION is_real_text(value text, max_length int) RETURNS boolean
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  RETURN value IS NOT NULL
    AND btrim(value) <> ''
    AND length(value) <= max_length
    AND value !~* 'no data (is )?(available|found)'
    AND btrim(value) !~* '^(null|undefined|nan|n/?a|none|unknown|-+|#n/a|#ref!|#value!)$';

ALTER TABLE "Business"
  ADD CONSTRAINT "Business_name_valid" CHECK (is_real_text("businessName", 120)),
  ADD CONSTRAINT "Business_platform_valid" CHECK ("platform" IN ('MEESHO','FLIPKART')),
  ADD CONSTRAINT "Business_supplier_valid" CHECK (("supplierId" IS NULL OR "supplierId" ~ '^\d{1,15}$')),
  ADD CONSTRAINT "Business_gstin_valid" CHECK (("businessGstin" IS NULL OR "businessGstin" ~ '^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$')),
  ADD CONSTRAINT "Business_rates_valid" CHECK ("defaultRtoRate" BETWEEN 0 AND 100 AND "defaultCustomerReturnRate" BETWEEN 0 AND 100 AND "defaultGstRate" BETWEEN 0 AND 100),
  ADD CONSTRAINT "Business_charges_valid" CHECK ("defaultPackingCharge" BETWEEN 0 AND 10000000 AND "defaultShippingLabelCharge" BETWEEN 0 AND 10000000 AND "defaultPetrolTransportCharge" BETWEEN 0 AND 10000000 AND "defaultOtherCharge" BETWEEN 0 AND 10000000 AND "defaultCustomerReturnCharge" BETWEEN 0 AND 10000000 AND "defaultCourierRtoCharge" BETWEEN 0 AND 10000000);

ALTER TABLE "ProductCategory"
  ADD CONSTRAINT "ProductCategory_name_valid" CHECK (is_real_text("name", 80));

ALTER TABLE "Product"
  ADD CONSTRAINT "Product_sku_valid" CHECK (is_real_text("sku", 120)),
  ADD CONSTRAINT "Product_name_valid" CHECK (is_real_text("name", 1000)),
  ADD CONSTRAINT "Product_text_valid" CHECK (("brand" IS NULL OR "brand" !~* 'no data (is )?(available|found)') AND ("description" IS NULL OR "description" !~* 'no data (is )?(available|found)') AND ("size" IS NULL OR "size" !~* 'no data (is )?(available|found)') AND ("catalogId" IS NULL OR "catalogId" !~* 'no data (is )?(available|found)')),
  ADD CONSTRAINT "Product_pack_valid" CHECK ("packQuantity" BETWEEN 1 AND 10000),
  ADD CONSTRAINT "Product_rates_valid" CHECK ("gstPercentage" BETWEEN 0 AND 100 AND COALESCE("rtoRate",0) >= 0 AND COALESCE("customerReturnRate",0) >= 0 AND COALESCE("rtoRate",0) + COALESCE("customerReturnRate",0) <= 100),
  ADD CONSTRAINT "Product_prices_valid" CHECK ("purchasePrice" BETWEEN 0 AND 10000000 AND "packingCharge" BETWEEN 0 AND 10000000 AND "shippingLabelCharge" BETWEEN 0 AND 10000000 AND "petrolTransportCharge" BETWEEN 0 AND 10000000 AND "otherCharge" BETWEEN 0 AND 10000000 AND "customerReturnCharge" BETWEEN 0 AND 10000000 AND "courierRtoCharge" BETWEEN 0 AND 10000000 AND "defaultSettlement" BETWEEN 0 AND 10000000 AND "sellingPrice" BETWEEN 0 AND 10000000);

ALTER TABLE "Order"
  ADD CONSTRAINT "Order_sub_order_valid" CHECK ("subOrderNo" ~ '^[A-Za-z0-9][A-Za-z0-9_-]{5,49}$'),
  ADD CONSTRAINT "Order_sku_valid" CHECK (is_real_text("supplierSku", 120)),
  ADD CONSTRAINT "Order_name_valid" CHECK (is_real_text("productName", 1000)),
  ADD CONSTRAINT "Order_status_valid" CHECK (is_real_text("liveOrderStatus", 60)),
  ADD CONSTRAINT "Order_text_valid" CHECK (("catalogId" IS NULL OR "catalogId" !~* 'no data (is )?(available|found)') AND ("orderSource" IS NULL OR "orderSource" !~* 'no data (is )?(available|found)') AND ("transactionId" IS NULL OR "transactionId" !~* 'no data (is )?(available|found)') AND ("priceType" IS NULL OR "priceType" !~* 'no data (is )?(available|found)') AND ("returnReason" IS NULL OR "returnReason" !~* 'no data (is )?(available|found)') AND ("courierName" IS NULL OR "courierName" !~* 'no data (is )?(available|found)') AND ("awbNumber" IS NULL OR "awbNumber" !~* 'no data (is )?(available|found)') AND ("compensationReason" IS NULL OR "compensationReason" !~* 'no data (is )?(available|found)') AND ("claimsReason" IS NULL OR "claimsReason" !~* 'no data (is )?(available|found)') AND ("recoveryReason" IS NULL OR "recoveryReason" !~* 'no data (is )?(available|found)')),
  ADD CONSTRAINT "Order_dates_valid" CHECK ("orderDate" BETWEEN '2015-01-01' AND '2100-01-01' AND ("dispatchDate" IS NULL OR "dispatchDate" BETWEEN '2015-01-01' AND '2100-01-01')),
  ADD CONSTRAINT "Order_payment_date_valid" CHECK (("paymentDate" IS NULL OR "paymentDate" = 'unscheduled' OR "paymentDate" ~ '^\d{4}-\d{2}-\d{2}')),
  ADD CONSTRAINT "Order_quantity_valid" CHECK ("quantity" BETWEEN 1 AND 1000),
  ADD CONSTRAINT "Order_money_valid" CHECK ("listingPrice" BETWEEN 0 AND 10000000 AND "expectedSettlement" BETWEEN -10000000 AND 10000000 AND "actualSettlement" BETWEEN -10000000 AND 10000000 AND "productGst" BETWEEN 0 AND 100);

ALTER TABLE "PaymentTransaction"
  ADD CONSTRAINT "PaymentTransaction_sub_order_valid" CHECK ("subOrderNo" ~ '^[A-Za-z0-9][A-Za-z0-9_-]{5,49}$'),
  ADD CONSTRAINT "PaymentTransaction_amount_valid" CHECK ("amount" > 0 AND "amount" <= 10000000),
  ADD CONSTRAINT "PaymentTransaction_text_valid" CHECK (("referenceNo" IS NULL OR "referenceNo" !~* 'no data (is )?(available|found)') AND ("notes" IS NULL OR "notes" !~* 'no data (is )?(available|found)')),
  ADD CONSTRAINT "PaymentTransaction_date_valid" CHECK ("paymentDate" BETWEEN '2015-01-01' AND '2100-01-01');

ALTER TABLE "ReturnRecord"
  ADD CONSTRAINT "ReturnRecord_sub_order_valid" CHECK ("subOrderNo" ~ '^[A-Za-z0-9][A-Za-z0-9_-]{5,49}$'),
  ADD CONSTRAINT "ReturnRecord_type_valid" CHECK (is_real_text("returnType", 60) AND is_real_text("returnStatus", 60)),
  ADD CONSTRAINT "ReturnRecord_text_valid" CHECK (("returnReason" IS NULL OR "returnReason" !~* 'no data (is )?(available|found)') AND ("courierName" IS NULL OR "courierName" !~* 'no data (is )?(available|found)') AND ("awbNumber" IS NULL OR "awbNumber" !~* 'no data (is )?(available|found)')),
  ADD CONSTRAINT "ReturnRecord_quantities_valid" CHECK ("sellableQty" >= 0 AND "damagedQty" >= 0 AND "missingQty" >= 0 AND "restockedQty" >= 0),
  ADD CONSTRAINT "ReturnRecord_fee_valid" CHECK ("returnShippingFee" BETWEEN -10000000 AND 10000000);

ALTER TABLE "ClaimRecord"
  ADD CONSTRAINT "ClaimRecord_sub_order_valid" CHECK ("subOrderNo" ~ '^[A-Za-z0-9][A-Za-z0-9_-]{5,49}$'),
  ADD CONSTRAINT "ClaimRecord_type_valid" CHECK (is_real_text("claimType", 300)),
  ADD CONSTRAINT "ClaimRecord_status_valid" CHECK ("status" IN ('Not Required','Required','Draft','Filed','Submitted','Under Review','Additional Information Required','Approved','Partially Approved','Rejected','Paid','Closed')),
  ADD CONSTRAINT "ClaimRecord_text_valid" CHECK (("sku" IS NULL OR "sku" !~* 'no data (is )?(available|found)') AND ("issue" IS NULL OR "issue" !~* 'no data (is )?(available|found)') AND ("notes" IS NULL OR "notes" !~* 'no data (is )?(available|found)') AND ("productName" IS NULL OR "productName" !~* 'no data (is )?(available|found)')),
  ADD CONSTRAINT "ClaimRecord_ticket_valid" CHECK (("ticketId" IS NULL OR "ticketId" ~ '^\d{6,20}$')),
  ADD CONSTRAINT "ClaimRecord_amounts_valid" CHECK ("claimAmount" BETWEEN 0 AND 10000000 AND "approvedAmount" BETWEEN 0 AND 10000000 AND "rejectedAmount" BETWEEN 0 AND 10000000),
  ADD CONSTRAINT "ClaimRecord_quantity_valid" CHECK (("quantity" IS NULL OR "quantity" >= 0));

ALTER TABLE "ClaimTicketUpdate"
  ADD CONSTRAINT "ClaimTicketUpdate_status_valid" CHECK (is_real_text("ticketStatus", 60) AND is_real_text("status", 60)),
  ADD CONSTRAINT "ClaimTicketUpdate_text_valid" CHECK (("message" IS NULL OR "message" !~* 'no data (is )?(available|found)')),
  ADD CONSTRAINT "ClaimTicketUpdate_amount_valid" CHECK ("approvedAmount" BETWEEN 0 AND 10000000);

ALTER TABLE "ImportBatch"
  ADD CONSTRAINT "ImportBatch_file_valid" CHECK (is_real_text("fileName", 500)),
  ADD CONSTRAINT "ImportBatch_counts_valid" CHECK ("totalRows" >= 0 AND "newOrders" >= 0 AND "updatedOrders" >= 0 AND "duplicateRows" >= 0);

ALTER TABLE "ImportRow"
  ADD CONSTRAINT "ImportRow_sub_order_valid" CHECK (("subOrderNo" IS NULL OR "subOrderNo" ~ '^[A-Za-z0-9][A-Za-z0-9_-]{5,49}$')),
  ADD CONSTRAINT "ImportRow_sku_valid" CHECK (("sku" IS NULL OR "sku" !~* 'no data (is )?(available|found)'));

ALTER TABLE "OrderTimeline"
  ADD CONSTRAINT "OrderTimeline_sub_order_valid" CHECK ("subOrderNo" ~ '^[A-Za-z0-9][A-Za-z0-9_-]{5,49}$'),
  ADD CONSTRAINT "OrderTimeline_title_valid" CHECK (is_real_text("title", 500)),
  ADD CONSTRAINT "OrderTimeline_text_valid" CHECK (("description" IS NULL OR "description" !~* 'no data (is )?(available|found)'));

ALTER TABLE "MeeshoPayout"
  ADD CONSTRAINT "MeeshoPayout_transfer_valid" CHECK (is_real_text("transferId", 80)),
  ADD CONSTRAINT "MeeshoPayout_amount_valid" CHECK ("netAmount" BETWEEN -10000000 AND 10000000),
  ADD CONSTRAINT "MeeshoPayout_date_valid" CHECK ("payoutDate" BETWEEN '2015-01-01' AND '2100-01-01');

ALTER TABLE "OrderLabel"
  ADD CONSTRAINT "OrderLabel_sub_order_valid" CHECK ("subOrderNo" ~ '^[A-Za-z0-9][A-Za-z0-9_-]{5,49}$'),
  ADD CONSTRAINT "OrderLabel_type_valid" CHECK ("labelType" IN ('Original','Exchange')),
  ADD CONSTRAINT "OrderLabel_page_valid" CHECK ("pageNumber" >= 1),
  ADD CONSTRAINT "OrderLabel_pdf_valid" CHECK (octet_length("pdf") > 0);

ALTER TABLE "OrderSettlement"
  ADD CONSTRAINT "OrderSettlement_sub_order_valid" CHECK ("subOrderNo" ~ '^[A-Za-z0-9][A-Za-z0-9_-]{5,49}$'),
  ADD CONSTRAINT "OrderSettlement_pay_key_valid" CHECK (is_real_text("payKey", 120)),
  ADD CONSTRAINT "OrderSettlement_status_valid" CHECK (("orderStatus" IS NULL OR "orderStatus" !~* 'no data (is )?(available|found)')),
  ADD CONSTRAINT "OrderSettlement_dates_valid" CHECK (("paymentDate" IS NULL OR "paymentDate" ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$') AND "reportDate" ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$'),
  ADD CONSTRAINT "OrderSettlement_paid_valid" CHECK ((NOT "paid" OR "paymentDate" IS NOT NULL)),
  ADD CONSTRAINT "OrderSettlement_amount_valid" CHECK ("amount" BETWEEN -10000000 AND 10000000 AND "saleAmount" BETWEEN -10000000 AND 10000000 AND "saleReturnAmount" BETWEEN -10000000 AND 10000000 AND "shippingCharge" BETWEEN -10000000 AND 10000000 AND "returnShippingCharge" BETWEEN -10000000 AND 10000000 AND "tax" BETWEEN -10000000 AND 10000000 AND "claims" BETWEEN -10000000 AND 10000000);

ALTER TABLE "Supplier"
  ADD CONSTRAINT "Supplier_name_valid" CHECK (is_real_text("name", 120));

ALTER TABLE "Expense"
  ADD CONSTRAINT "Expense_date_valid" CHECK ("date" ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$'),
  ADD CONSTRAINT "Expense_category_valid" CHECK (is_real_text("category", 60)),
  ADD CONSTRAINT "Expense_total_valid" CHECK ("total" > 0);

ALTER TABLE "ExpenseItem"
  ADD CONSTRAINT "ExpenseItem_name_valid" CHECK (is_real_text("name", 200)),
  ADD CONSTRAINT "ExpenseItem_amounts_valid" CHECK ("quantity" > 0 AND "rate" >= 0 AND "gstPercent" BETWEEN 0 AND 100);

ALTER TABLE "ExpensePayment"
  ADD CONSTRAINT "ExpensePayment_date_valid" CHECK ("date" ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$'),
  ADD CONSTRAINT "ExpensePayment_amount_valid" CHECK ("amount" > 0),
  ADD CONSTRAINT "ExpensePayment_mode_valid" CHECK (is_real_text("mode", 40));

ALTER TABLE "ExpenseFile"
  ADD CONSTRAINT "ExpenseFile_name_valid" CHECK (is_real_text("name", 250)),
  ADD CONSTRAINT "ExpenseFile_size_valid" CHECK ("size" > 0);
