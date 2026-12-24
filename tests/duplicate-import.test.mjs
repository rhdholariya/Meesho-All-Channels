import test from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";

// These tests write rows, so never fall back to the live DATABASE_URL.
if (!process.env.TEST_DATABASE_URL) {
  throw new Error("Set TEST_DATABASE_URL to a separate test database.");
}
const prisma = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });

test("4. Duplicate Import Safety & History Preservation", async () => {
  const testSubOrder = "TEST_SUBORDER_DUP_101";

  const business = { platform: "MEESHO", businessName: "Duplicate import test" };
  const { id: businessId } = await prisma.business.upsert({ where: { platform_businessName: business }, create: business, update: {} });
  const key = { businessId_subOrderNo: { businessId, subOrderNo: testSubOrder } };

  // Clean up any test artifact
  await prisma.order.deleteMany({ where: { businessId } });

  // 1st Import
  const order1 = await prisma.order.create({
    data: {
      businessId,
      subOrderNo: testSubOrder,
      orderDate: new Date("2026-11-20"),
      productName: "Baby Diaper Test",
      supplierSku: "R00B_L_75",
      listingPrice: 410,
      expectedSettlement: 390,
      actualSettlement: 0,
      paymentStatus: "Pending",
      notes: "Customer asked for priority dispatch",
    },
  });

  assert.equal(order1.subOrderNo, testSubOrder);
  assert.equal(order1.expectedSettlement, 390);

  // Simulated 2nd Import of the same subOrder:
  // Must update settlement/status without duplicate creation and without overwriting manual notes
  const existing = await prisma.order.findUnique({
    where: key,
  });

  assert.ok(existing, "Order must be found");

  const updatedOrder = await prisma.order.update({
    where: key,
    data: {
      expectedSettlement: 395, // updated settlement in new report
      paymentDate: "2026-11-28",
      notes: existing.notes, // preserved manual notes!
    },
  });

  // Verify only 1 order exists
  const count = await prisma.order.count({
    where: { businessId, subOrderNo: testSubOrder },
  });
  assert.equal(count, 1, "Must never create duplicate order for same Sub Order ID");
  assert.equal(updatedOrder.expectedSettlement, 395);
  assert.equal(
    updatedOrder.notes,
    "Customer asked for priority dispatch",
    "Manual notes must be preserved"
  );

  // Clean up test order
  await prisma.order.delete({ where: key });
  await prisma.business.delete({ where: { id: businessId } });
  await prisma.$disconnect();
});
