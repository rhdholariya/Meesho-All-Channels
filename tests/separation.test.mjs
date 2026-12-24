// Every business only ever sees and changes its own data. Runs on the scoped client the app uses.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after, before } from "node:test";

// These tests write rows, so never fall back to the live DATABASE_URL.
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a separate test database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const { prisma } = await import("../src/lib/prisma.ts");
const { runForBusiness } = await import("../src/lib/business-context.ts");
const { Prisma, PrismaClient } = await import("@prisma/client");
const raw = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });

const tag = randomUUID().slice(0, 8);
const subOrderNo = `TEST_${tag}_1`;
let a, b;
const order = (extra) => ({ subOrderNo, orderDate: new Date("2026-11-20"), productName: "Diaper", supplierSku: "SKU", expectedSettlement: 390, ...extra });

before(async () => {
  a = (await raw.business.create({ data: { businessName: `A ${tag}` } })).id;
  b = (await raw.business.create({ data: { businessName: `B ${tag}`, platform: "FLIPKART" } })).id;
});
after(async () => {
  const where = { businessId: { in: [a, b] } };
  for (const m of ["order", "product", "productCategory", "expense", "supplier"]) await raw[m].deleteMany({ where });
  await raw.business.deleteMany({ where: { id: { in: [a, b] } } });
  await Promise.all([raw.$disconnect(), prisma.$disconnect()]);
});

test("every table with business data is owned by a business", () => {
  const open = Prisma.dmmf.datamodel.models.filter((m) => !m.fields.some((f) => f.name === "businessId")).map((m) => m.name);
  assert.deepEqual(open.sort(), ["Business", "User"]);
});

test("nothing can be read or saved without a business", async () => {
  await assert.rejects(async () => await prisma.order.findMany(), /No business selected/);
  await assert.rejects(async () => await prisma.order.create({ data: order() }), /No business selected/);
  await assert.rejects(raw.order.create({ data: order() })); // the database refuses it too
});

test("the same sub order in two businesses stays two orders", async () => {
  const inA = await runForBusiness(a, () => prisma.order.create({ data: order({ notes: "Keep me" }) }));
  // Trying to name another business is ignored
  const inB = await runForBusiness(b, () => prisma.order.create({ data: order({ expectedSettlement: 100, businessId: a }) }));
  assert.equal(inB.businessId, b);

  await runForBusiness(b, async () => {
    assert.deepEqual((await prisma.order.findMany()).map((o) => o.id), [inB.id]);
    assert.equal(await prisma.order.count(), 1);
    assert.equal(await prisma.order.findUnique({ where: { id: inA.id } }), null);
    assert.equal(await prisma.order.findFirst({ where: { OR: [{ id: inA.id }] } }), null);
    assert.equal((await prisma.order.aggregate({ _sum: { expectedSettlement: true } }))._sum.expectedSettlement, 100);
    assert.equal((await prisma.order.groupBy({ by: ["supplierSku"], _count: true }))[0]._count, 1);
    await assert.rejects(async () => await prisma.order.update({ where: { id: inA.id }, data: { notes: "x" } }));
    await assert.rejects(async () => await prisma.order.delete({ where: { id: inA.id } }));
    await prisma.order.updateMany({ data: { notes: "B only", businessId: a } });
    await prisma.$transaction(async (tx) => {
      assert.equal(await tx.order.count(), 1);
      await tx.order.deleteMany({ where: { subOrderNo } });
    });
  });
  const kept = await raw.order.findUnique({ where: { id: inA.id } });
  assert.deepEqual([kept.businessId, kept.notes], [a, "Keep me"]);
  await runForBusiness(a, () => assert.rejects(async () => await prisma.order.create({ data: order() }), /Unique/));
});

test("requests running at the same time do not mix", async () => {
  const names = await Promise.all(
    Array.from({ length: 40 }, (_, i) => (i % 2 ? a : b)).map((id) =>
      runForBusiness(id, async () => {
        const [row] = await prisma.$transaction([prisma.supplier.create({ data: { name: `S ${randomUUID()}` } })]);
        await new Promise((r) => setTimeout(r, Math.random() * 20));
        const rows = await prisma.supplier.findMany();
        return row.businessId === id && rows.every((r) => r.businessId === id);
      })
    )
  );
  assert.ok(names.every(Boolean));
});

test("records of two businesses cannot be linked", async () => {
  const category = await runForBusiness(a, () => prisma.productCategory.create({ data: { name: "Diapers", slug: "diapers" } }));
  await assert.rejects(runForBusiness(b, () => prisma.product.create({ data: { sku: "X", name: "X", categoryId: category.id } })), /Foreign key/);
  const supplier = await runForBusiness(a, () => prisma.supplier.create({ data: { name: "Bags" } }));
  const bill = { date: "2026-12-01", category: "Bags", supplierId: supplier.id, total: 5 };
  await assert.rejects(runForBusiness(b, () => prisma.expense.create({ data: bill })), /Foreign key/);
  const saved = await runForBusiness(a, () =>
    prisma.expense.create({ data: { ...bill, items: { create: [{ name: "Bag", quantity: 1, rate: 5, amount: 5 }] } }, include: { items: true } })
  );
  assert.equal(saved.items[0].businessId, a);
});
