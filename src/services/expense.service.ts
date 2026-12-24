import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { isRealText } from "@/lib/validation";
import prisma, { type Transaction } from "@/lib/prisma";
import { calculateBill, paymentState, sumRupees, PAYMENT_MODES } from "@/lib/expenses";

/** A mistake the person can fix. Its message is shown to them. */
export class ExpenseError extends Error {}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date").refine((v) => !isNaN(Date.parse(v)), "Enter a valid date");
const text = (max: number) => z.string().trim().max(max).default("");
const money = z.number().finite().max(99_999_999);

export const expenseSchema = z.object({
  date,
  category: z.string().trim().min(1, "Choose a category").max(60),
  supplierId: z.string().min(1).nullable(),
  billNo: text(60),
  gstBill: z.boolean(),
  ratesIncludeGst: z.boolean(),
  otherCharges: money.default(0),
  notes: text(1000),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1, "Every item needs a name").max(200).refine((v) => isRealText(v), "Every item needs a real name"),
        size: text(60),
        quantity: z.number().positive("Quantity must be more than 0").max(9_999_999),
        unit: z.string().trim().min(1).max(30),
        rate: money.nonnegative("Rate cannot be negative"),
        gstPercent: z.number().min(0).max(100),
      })
    )
    .min(1, "Add at least one item")
    .max(100),
  payments: z
    .array(
      z.object({
        id: z.string().min(1).optional(),
        date,
        amount: money.positive("Every payment needs an amount"),
        mode: z.enum(PAYMENT_MODES),
        paidFrom: text(60),
        reference: text(80),
        notes: text(300),
      })
    )
    .max(50),
});

export type ExpenseInput = z.infer<typeof expenseSchema>;

export const supplierSchema = z.object({
  name: z.string().trim().min(1, "Enter the supplier's name").max(120).refine((v) => isRealText(v), "Enter the supplier's real name"),
  phone: text(20),
  gstin: z.string().trim().toUpperCase().default("").refine((v) => !v || /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(v), "This GSTIN is not valid"),
  address: text(300),
  notes: text(500),
});

const include = {
  supplier: true,
  items: { orderBy: { position: "asc" } },
  payments: { orderBy: [{ date: "asc" }, { createdAt: "asc" }] },
  files: { select: { id: true, name: true, mime: true, size: true, paymentId: true }, orderBy: { createdAt: "asc" } },
} satisfies Prisma.ExpenseInclude;

type Row = Prisma.ExpenseGetPayload<{ include: typeof include }>;

function present(row: Row) {
  const total = Number(row.total);
  const payments = row.payments.map((p) => ({
    id: p.id,
    date: p.date,
    amount: Number(p.amount),
    mode: p.mode,
    paidFrom: p.paidFrom,
    reference: p.reference,
    notes: p.notes,
    files: row.files.filter((f) => f.paymentId === p.id),
  }));
  return {
    id: row.id,
    date: row.date,
    category: row.category,
    supplierId: row.supplierId,
    supplier: row.supplier && { id: row.supplier.id, name: row.supplier.name, gstin: row.supplier.gstin, phone: row.supplier.phone },
    billNo: row.billNo,
    gstBill: row.gstBill,
    ratesIncludeGst: row.ratesIncludeGst,
    subtotal: Number(row.subtotal),
    gstAmount: Number(row.gstAmount),
    otherCharges: Number(row.otherCharges),
    total,
    notes: row.notes,
    items: row.items.map((i) => ({
      name: i.name,
      size: i.size,
      quantity: Number(i.quantity),
      unit: i.unit,
      rate: Number(i.rate),
      gstPercent: Number(i.gstPercent),
      amount: Number(i.amount),
    })),
    payments,
    bills: row.files.filter((f) => !f.paymentId),
    ...paymentState(total, payments),
  };
}

export type ExpenseRecord = ReturnType<typeof present>;

export async function listExpenses() {
  const rows = await prisma.expense.findMany({ include, orderBy: [{ date: "desc" }, { createdAt: "desc" }] });
  return rows.map(present);
}

function totalsOf(input: ExpenseInput) {
  const bill = calculateBill(input.items, input.ratesIncludeGst, input.otherCharges);
  if (bill.total <= 0) throw new ExpenseError("The bill total must be more than ₹0");
  const { paid, balance } = paymentState(bill.total, input.payments);
  if (balance < 0) throw new ExpenseError(`Payments of ₹${paid} are more than the bill total of ₹${bill.total}`);
  return bill;
}

function fields(input: ExpenseInput, bill: ReturnType<typeof calculateBill>) {
  return {
    date: input.date,
    category: input.category,
    supplierId: input.supplierId,
    billNo: input.billNo,
    gstBill: input.gstBill,
    ratesIncludeGst: input.ratesIncludeGst,
    subtotal: bill.subtotal,
    gstAmount: bill.gst,
    otherCharges: bill.other,
    total: bill.total,
    notes: input.notes,
  };
}

const itemRows = (input: ExpenseInput, bill: ReturnType<typeof calculateBill>) =>
  input.items.map((item, position) => ({ ...item, position, amount: bill.lines[position].amount }));

async function checkBillIsNew(tx: Transaction, input: ExpenseInput, ignoreId?: string) {
  if (!input.billNo || !input.supplierId) return;
  const same = await tx.expense.findFirst({
    where: { supplierId: input.supplierId, billNo: { equals: input.billNo, mode: "insensitive" }, NOT: ignoreId ? { id: ignoreId } : undefined },
    select: { date: true },
  });
  if (same) throw new ExpenseError(`Bill ${input.billNo} from this supplier is already saved (${same.date})`);
}

/** Saves a new expense, or every change to an existing one. Payments keep their screenshots. */
export async function saveExpense(input: ExpenseInput, id?: string): Promise<ExpenseRecord> {
  const bill = totalsOf(input);
  const savedId = await prisma.$transaction(async (tx) => {
    await checkBillIsNew(tx, input, id);
    if (!id) {
      const created = await tx.expense.create({ data: { ...fields(input, bill), items: { create: itemRows(input, bill) } } });
      for (const { id: _ignored, ...payment } of input.payments) await tx.expensePayment.create({ data: { ...payment, expenseId: created.id } });
      return created.id;
    }

    const existing = await tx.expense.findUnique({ where: { id }, select: { payments: { select: { id: true } } } });
    if (!existing) throw new ExpenseError("This expense no longer exists");
    const known = new Set(existing.payments.map((p) => p.id));
    const kept = input.payments.flatMap((p) => (p.id && known.has(p.id) ? [p.id] : []));
    await tx.expense.update({ where: { id }, data: fields(input, bill) });
    await tx.expenseItem.deleteMany({ where: { expenseId: id } });
    await tx.expenseItem.createMany({ data: itemRows(input, bill).map((item) => ({ ...item, expenseId: id })) });
    await tx.expensePayment.deleteMany({ where: { expenseId: id, id: { notIn: kept } } });
    for (const { id: paymentId, ...payment } of input.payments) {
      if (paymentId && known.has(paymentId)) await tx.expensePayment.update({ where: { id: paymentId }, data: payment });
      else await tx.expensePayment.create({ data: { ...payment, expenseId: id } });
    }
    return id;
  });
  return present(await prisma.expense.findUniqueOrThrow({ where: { id: savedId }, include }));
}

export async function deleteExpense(id: string) {
  await prisma.expense.deleteMany({ where: { id } });
}

export const bulkSchema = z.object({
  date,
  mode: z.enum(PAYMENT_MODES),
  paidFrom: text(60),
  rows: z.array(z.object({ amount: money.positive(), details: z.string().trim().min(1).max(200), category: z.string().trim().min(1).max(60) })).min(1).max(500),
});

/** Adds rows from the old sheet as paid expenses, all or nothing. */
export async function addSheetRows(input: z.infer<typeof bulkSchema>) {
  await prisma.$transaction(
    input.rows.map((row) =>
      prisma.expense.create({
        data: {
          date: input.date,
          category: row.category,
          subtotal: row.amount,
          total: row.amount,
          notes: "From the old expense sheet",
          items: { create: { name: row.details, quantity: 1, unit: "Pcs", rate: row.amount, amount: row.amount } },
          payments: { create: { date: input.date, amount: row.amount, mode: input.mode, paidFrom: input.paidFrom } },
        },
      })
    )
  );
  return input.rows.length;
}

export async function listSuppliers() {
  const suppliers = await prisma.supplier.findMany({ orderBy: { name: "asc" } });
  return suppliers.map(({ createdAt: _createdAt, ...s }) => s);
}

export type SupplierRecord = Awaited<ReturnType<typeof listSuppliers>>[number];

export async function saveSupplier(input: z.infer<typeof supplierSchema>, id?: string) {
  const same = await prisma.supplier.findFirst({ where: { name: { equals: input.name, mode: "insensitive" }, NOT: id ? { id } : undefined } });
  if (same) throw new ExpenseError(`${same.name} is already in your list`);
  const { createdAt: _createdAt, ...saved } = id
    ? await prisma.supplier.update({ where: { id }, data: input })
    : await prisma.supplier.create({ data: input });
  return saved;
}

export async function deleteSupplier(id: string) {
  const used = await prisma.expense.count({ where: { supplierId: id } });
  if (used) throw new ExpenseError(`This supplier has ${used} saved ${used === 1 ? "bill" : "bills"} and cannot be deleted`);
  await prisma.supplier.deleteMany({ where: { id } });
}

/** What Meesho has paid so far, to compare with the money spent. */
export async function meeshoReceived() {
  const result = await prisma.orderSettlement.aggregate({ _sum: { amount: true }, where: { paid: true } });
  return sumRupees([result._sum.amount ?? 0]);
}

export async function addFile(input: { expenseId: string; paymentId: string | null; name: string; mime: string; data: Buffer }) {
  const expense = await prisma.expense.findUnique({ where: { id: input.expenseId }, select: { payments: { select: { id: true } } } });
  if (!expense) throw new ExpenseError("This expense no longer exists");
  if (input.paymentId && !expense.payments.some((p) => p.id === input.paymentId)) throw new ExpenseError("This payment no longer exists");
  const { id, name, mime, size, paymentId } = await prisma.expenseFile.create({ data: { ...input, size: input.data.length } });
  return { id, name, mime, size, paymentId };
}

export const getFile = (id: string) => prisma.expenseFile.findUnique({ where: { id } });

export const deleteFile = (id: string) => prisma.expenseFile.deleteMany({ where: { id } });
