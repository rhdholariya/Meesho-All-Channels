-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'ADMIN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Business" (
    "id" TEXT NOT NULL,
    "businessName" TEXT NOT NULL,
    "platform" TEXT NOT NULL DEFAULT 'MEESHO',
    "supplierId" TEXT,
    "ownerName" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL DEFAULT '',
    "businessAddress" TEXT,
    "businessGstin" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "defaultPackingCharge" DOUBLE PRECISION NOT NULL DEFAULT 10.0,
    "defaultShippingLabelCharge" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "defaultPetrolTransportCharge" DOUBLE PRECISION NOT NULL DEFAULT 2.0,
    "defaultOtherCharge" DOUBLE PRECISION NOT NULL DEFAULT 4.0,
    "defaultCustomerReturnCharge" DOUBLE PRECISION NOT NULL DEFAULT 175.0,
    "defaultCourierRtoCharge" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "defaultRtoRate" DOUBLE PRECISION NOT NULL DEFAULT 18.0,
    "defaultCustomerReturnRate" DOUBLE PRECISION NOT NULL DEFAULT 7.0,
    "defaultGstRate" DOUBLE PRECISION NOT NULL DEFAULT 5.0,
    "meeshoConnected" BOOLEAN NOT NULL DEFAULT false,
    "meeshoSellerName" TEXT,
    "meeshoSellerEmail" TEXT,
    "meeshoSellerPhone" TEXT,
    "meeshoSessionStatus" TEXT NOT NULL DEFAULT 'DISCONNECTED',
    "meeshoLastSyncAt" TIMESTAMP(3),
    "meeshoAutoSyncEnabled" BOOLEAN NOT NULL DEFAULT false,
    "meeshoSyncIntervalHours" INTEGER NOT NULL DEFAULT 6,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Business_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductCategory" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "brand" TEXT NOT NULL DEFAULT '',
    "description" TEXT,
    "size" TEXT,
    "packQuantity" INTEGER NOT NULL DEFAULT 1,
    "catalogId" TEXT,
    "purchasePrice" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "packingCharge" DOUBLE PRECISION NOT NULL DEFAULT 10.0,
    "shippingLabelCharge" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "petrolTransportCharge" DOUBLE PRECISION NOT NULL DEFAULT 2.0,
    "otherCharge" DOUBLE PRECISION NOT NULL DEFAULT 4.0,
    "customerReturnCharge" DOUBLE PRECISION NOT NULL DEFAULT 175.0,
    "courierRtoCharge" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "rtoRate" DOUBLE PRECISION,
    "customerReturnRate" DOUBLE PRECISION,
    "defaultSettlement" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "sellingPrice" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "gstPercentage" DOUBLE PRECISION NOT NULL DEFAULT 5.0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "subOrderNo" TEXT NOT NULL,
    "orderDate" TIMESTAMP(3) NOT NULL,
    "dispatchDate" TIMESTAMP(3),
    "productName" TEXT NOT NULL,
    "supplierSku" TEXT NOT NULL,
    "productId" TEXT,
    "catalogId" TEXT,
    "orderSource" TEXT DEFAULT 'Organic',
    "liveOrderStatus" TEXT NOT NULL DEFAULT 'Shipped',
    "productGst" DOUBLE PRECISION NOT NULL DEFAULT 5.0,
    "listingPrice" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "transactionId" TEXT,
    "paymentDate" TEXT DEFAULT 'unscheduled',
    "paymentStatus" TEXT NOT NULL DEFAULT 'Pending',
    "expectedSettlement" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "actualSettlement" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "priceType" TEXT DEFAULT 'BASIC',
    "totalSaleAmount" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "totalSaleReturnAmount" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "fixedFee" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "warehousingFee" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "returnPremium" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "returnPremiumOfReturn" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "meeshoCommissionPercentage" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "meeshoCommission" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "meeshoGoldFee" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "meeshoMallFee" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "returnShippingCharge" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "shippingCharge" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "otherServiceCharges" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "waivers" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "netOtherServiceCharges" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "gstOnNetOtherCharges" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "tcs" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "tds" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "compensation" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "claims" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "recovery" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "compensationReason" TEXT,
    "claimsReason" TEXT,
    "recoveryReason" TEXT,
    "returnStatus" TEXT NOT NULL DEFAULT 'None',
    "returnReason" TEXT,
    "courierName" TEXT,
    "awbNumber" TEXT,
    "returnCreatedDate" TIMESTAMP(3),
    "expectedReturnDeliveryDate" TIMESTAMP(3),
    "actualReturnDeliveryDate" TIMESTAMP(3),
    "inventoryRecoveryStatus" TEXT NOT NULL DEFAULT 'Not Applicable',
    "claimStatus" TEXT NOT NULL DEFAULT 'Not Required',
    "importBatchId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentTransaction" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "orderId" TEXT NOT NULL,
    "subOrderNo" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "paymentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paymentMode" TEXT NOT NULL DEFAULT 'Bank Transfer',
    "referenceNo" TEXT,
    "notes" TEXT,
    "createdBy" TEXT NOT NULL DEFAULT 'Manual',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReturnRecord" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "orderId" TEXT NOT NULL,
    "subOrderNo" TEXT NOT NULL,
    "returnType" TEXT NOT NULL DEFAULT 'Customer Return',
    "returnStatus" TEXT NOT NULL DEFAULT 'In Transit',
    "returnReason" TEXT,
    "courierName" TEXT,
    "awbNumber" TEXT,
    "returnShippingFee" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "createdPickedUpDate" TIMESTAMP(3),
    "expectedDeliveryDate" TIMESTAMP(3),
    "actualDeliveryDate" TIMESTAMP(3),
    "inspectionDate" TIMESTAMP(3),
    "inspectionNotes" TEXT,
    "sellableQty" INTEGER NOT NULL DEFAULT 0,
    "damagedQty" INTEGER NOT NULL DEFAULT 0,
    "missingQty" INTEGER NOT NULL DEFAULT 0,
    "restockedQty" INTEGER NOT NULL DEFAULT 0,
    "inventoryRecoveryStatus" TEXT NOT NULL DEFAULT 'Pending Inspection',
    "claimRequired" BOOLEAN NOT NULL DEFAULT false,
    "claimStatus" TEXT NOT NULL DEFAULT 'Not Required',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReturnRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClaimRecord" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "orderId" TEXT,
    "subOrderNo" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "claimType" TEXT NOT NULL,
    "claimAmount" DOUBLE PRECISION NOT NULL,
    "submittedDate" TIMESTAMP(3),
    "claimReference" TEXT,
    "status" TEXT NOT NULL DEFAULT 'Draft',
    "approvedAmount" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "rejectedAmount" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "settlementDate" TIMESTAMP(3),
    "notes" TEXT,
    "evidenceUrls" TEXT,
    "source" TEXT NOT NULL DEFAULT 'Manual',
    "ticketId" TEXT,
    "ticketStatus" TEXT,
    "issue" TEXT,
    "ticketUpdate" TEXT,
    "reopenUntil" TIMESTAMP(3),
    "cppFlag" TEXT,
    "productName" TEXT,
    "variation" TEXT,
    "quantity" INTEGER,
    "meeshoProductId" TEXT,
    "orderNumber" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClaimRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClaimTicketUpdate" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "claimId" TEXT NOT NULL,
    "ticketStatus" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "message" TEXT,
    "approvedAmount" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClaimTicketUpdate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportBatch" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "fileName" TEXT NOT NULL,
    "fileType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL DEFAULT 0,
    "totalRows" INTEGER NOT NULL DEFAULT 0,
    "newOrders" INTEGER NOT NULL DEFAULT 0,
    "updatedOrders" INTEGER NOT NULL DEFAULT 0,
    "duplicateRows" INTEGER NOT NULL DEFAULT 0,
    "unknownSkusCount" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'Completed',
    "notes" TEXT,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportRow" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "batchId" TEXT NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "subOrderNo" TEXT,
    "sku" TEXT,
    "status" TEXT NOT NULL,
    "message" TEXT,
    "rawData" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportRow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderTimeline" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "orderId" TEXT NOT NULL,
    "subOrderNo" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "actor" TEXT NOT NULL DEFAULT 'System',
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderTimeline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MeeshoSyncLog" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "syncType" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "ordersSynced" INTEGER NOT NULL DEFAULT 0,
    "paymentsSynced" INTEGER NOT NULL DEFAULT 0,
    "returnsSynced" INTEGER NOT NULL DEFAULT 0,
    "claimsSynced" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "errorDetails" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MeeshoSyncLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MeeshoPayout" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "transferId" TEXT NOT NULL,
    "payoutDate" TIMESTAMP(3) NOT NULL,
    "netAmount" DOUBLE PRECISION NOT NULL,
    "netOrderAmount" DOUBLE PRECISION,
    "headerAmount" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MeeshoPayout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderLabel" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "subOrderNo" TEXT NOT NULL,
    "awb" TEXT NOT NULL DEFAULT '',
    "labelType" TEXT NOT NULL DEFAULT 'Original',
    "fileName" TEXT NOT NULL,
    "pageNumber" INTEGER NOT NULL,
    "pdf" BYTEA NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderLabel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderSettlement" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "subOrderNo" TEXT NOT NULL,
    "payKey" TEXT NOT NULL,
    "part" INTEGER NOT NULL DEFAULT 0,
    "paymentDate" TEXT,
    "neftId" TEXT,
    "paid" BOOLEAN NOT NULL DEFAULT false,
    "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "orderStatus" TEXT NOT NULL DEFAULT '',
    "saleAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "saleReturnAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "shippingCharge" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "returnShippingCharge" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tax" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "claims" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "reportDate" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Supplier" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "gstin" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "date" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "supplierId" TEXT,
    "billNo" TEXT NOT NULL DEFAULT '',
    "gstBill" BOOLEAN NOT NULL DEFAULT false,
    "ratesIncludeGst" BOOLEAN NOT NULL DEFAULT false,
    "subtotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "gstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "otherCharges" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseItem" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "expenseId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "name" TEXT NOT NULL,
    "size" TEXT NOT NULL DEFAULT '',
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'Pcs',
    "rate" DECIMAL(12,2) NOT NULL,
    "gstPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "amount" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "ExpenseItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpensePayment" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "expenseId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "mode" TEXT NOT NULL,
    "paidFrom" TEXT NOT NULL DEFAULT '',
    "reference" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpensePayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseFile" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT '',
    "expenseId" TEXT NOT NULL,
    "paymentId" TEXT,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpenseFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Business_platform_businessName_key" ON "Business"("platform", "businessName");

-- CreateIndex
CREATE UNIQUE INDEX "Business_platform_supplierId_key" ON "Business"("platform", "supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductCategory_businessId_id_key" ON "ProductCategory"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ProductCategory_businessId_name_key" ON "ProductCategory"("businessId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "ProductCategory_businessId_slug_key" ON "ProductCategory"("businessId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "Product_businessId_id_key" ON "Product"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Product_businessId_sku_key" ON "Product"("businessId", "sku");

-- CreateIndex
CREATE INDEX "Order_businessId_orderDate_idx" ON "Order"("businessId", "orderDate");

-- CreateIndex
CREATE INDEX "Order_businessId_productId_idx" ON "Order"("businessId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "Order_businessId_id_key" ON "Order"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Order_businessId_subOrderNo_key" ON "Order"("businessId", "subOrderNo");

-- CreateIndex
CREATE INDEX "PaymentTransaction_businessId_orderId_idx" ON "PaymentTransaction"("businessId", "orderId");

-- CreateIndex
CREATE UNIQUE INDEX "ReturnRecord_businessId_orderId_key" ON "ReturnRecord"("businessId", "orderId");

-- CreateIndex
CREATE INDEX "ClaimRecord_businessId_subOrderNo_idx" ON "ClaimRecord"("businessId", "subOrderNo");

-- CreateIndex
CREATE INDEX "ClaimRecord_businessId_orderId_idx" ON "ClaimRecord"("businessId", "orderId");

-- CreateIndex
CREATE UNIQUE INDEX "ClaimRecord_businessId_id_key" ON "ClaimRecord"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ClaimRecord_businessId_ticketId_key" ON "ClaimRecord"("businessId", "ticketId");

-- CreateIndex
CREATE INDEX "ClaimTicketUpdate_businessId_claimId_idx" ON "ClaimTicketUpdate"("businessId", "claimId");

-- CreateIndex
CREATE INDEX "ImportBatch_businessId_importedAt_idx" ON "ImportBatch"("businessId", "importedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ImportBatch_businessId_id_key" ON "ImportBatch"("businessId", "id");

-- CreateIndex
CREATE INDEX "ImportRow_businessId_batchId_idx" ON "ImportRow"("businessId", "batchId");

-- CreateIndex
CREATE INDEX "OrderTimeline_businessId_orderId_idx" ON "OrderTimeline"("businessId", "orderId");

-- CreateIndex
CREATE INDEX "MeeshoSyncLog_businessId_startedAt_idx" ON "MeeshoSyncLog"("businessId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "MeeshoPayout_businessId_transferId_key" ON "MeeshoPayout"("businessId", "transferId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderLabel_businessId_subOrderNo_awb_key" ON "OrderLabel"("businessId", "subOrderNo", "awb");

-- CreateIndex
CREATE INDEX "OrderSettlement_businessId_paymentDate_idx" ON "OrderSettlement"("businessId", "paymentDate");

-- CreateIndex
CREATE UNIQUE INDEX "OrderSettlement_businessId_subOrderNo_payKey_part_key" ON "OrderSettlement"("businessId", "subOrderNo", "payKey", "part");

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_businessId_id_key" ON "Supplier"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_businessId_name_key" ON "Supplier"("businessId", "name");

-- CreateIndex
CREATE INDEX "Expense_businessId_date_idx" ON "Expense"("businessId", "date");

-- CreateIndex
CREATE INDEX "Expense_businessId_supplierId_idx" ON "Expense"("businessId", "supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_businessId_id_key" ON "Expense"("businessId", "id");

-- CreateIndex
CREATE INDEX "ExpenseItem_businessId_expenseId_idx" ON "ExpenseItem"("businessId", "expenseId");

-- CreateIndex
CREATE INDEX "ExpensePayment_businessId_expenseId_idx" ON "ExpensePayment"("businessId", "expenseId");

-- CreateIndex
CREATE INDEX "ExpensePayment_businessId_date_idx" ON "ExpensePayment"("businessId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "ExpensePayment_businessId_id_key" ON "ExpensePayment"("businessId", "id");

-- CreateIndex
CREATE INDEX "ExpenseFile_businessId_expenseId_idx" ON "ExpenseFile"("businessId", "expenseId");

-- CreateIndex
CREATE INDEX "ExpenseFile_businessId_paymentId_idx" ON "ExpenseFile"("businessId", "paymentId");

-- AddForeignKey
ALTER TABLE "ProductCategory" ADD CONSTRAINT "ProductCategory_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_businessId_categoryId_fkey" FOREIGN KEY ("businessId", "categoryId") REFERENCES "ProductCategory"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_businessId_productId_fkey" FOREIGN KEY ("businessId", "productId") REFERENCES "Product"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_businessId_importBatchId_fkey" FOREIGN KEY ("businessId", "importBatchId") REFERENCES "ImportBatch"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_businessId_orderId_fkey" FOREIGN KEY ("businessId", "orderId") REFERENCES "Order"("businessId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReturnRecord" ADD CONSTRAINT "ReturnRecord_businessId_orderId_fkey" FOREIGN KEY ("businessId", "orderId") REFERENCES "Order"("businessId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClaimRecord" ADD CONSTRAINT "ClaimRecord_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClaimRecord" ADD CONSTRAINT "ClaimRecord_businessId_orderId_fkey" FOREIGN KEY ("businessId", "orderId") REFERENCES "Order"("businessId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClaimTicketUpdate" ADD CONSTRAINT "ClaimTicketUpdate_businessId_claimId_fkey" FOREIGN KEY ("businessId", "claimId") REFERENCES "ClaimRecord"("businessId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportBatch" ADD CONSTRAINT "ImportBatch_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportRow" ADD CONSTRAINT "ImportRow_businessId_batchId_fkey" FOREIGN KEY ("businessId", "batchId") REFERENCES "ImportBatch"("businessId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderTimeline" ADD CONSTRAINT "OrderTimeline_businessId_orderId_fkey" FOREIGN KEY ("businessId", "orderId") REFERENCES "Order"("businessId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeeshoSyncLog" ADD CONSTRAINT "MeeshoSyncLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeeshoPayout" ADD CONSTRAINT "MeeshoPayout_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderLabel" ADD CONSTRAINT "OrderLabel_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderSettlement" ADD CONSTRAINT "OrderSettlement_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_businessId_supplierId_fkey" FOREIGN KEY ("businessId", "supplierId") REFERENCES "Supplier"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseItem" ADD CONSTRAINT "ExpenseItem_businessId_expenseId_fkey" FOREIGN KEY ("businessId", "expenseId") REFERENCES "Expense"("businessId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpensePayment" ADD CONSTRAINT "ExpensePayment_businessId_expenseId_fkey" FOREIGN KEY ("businessId", "expenseId") REFERENCES "Expense"("businessId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseFile" ADD CONSTRAINT "ExpenseFile_businessId_expenseId_fkey" FOREIGN KEY ("businessId", "expenseId") REFERENCES "Expense"("businessId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseFile" ADD CONSTRAINT "ExpenseFile_businessId_paymentId_fkey" FOREIGN KEY ("businessId", "paymentId") REFERENCES "ExpensePayment"("businessId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

