import { z } from "zod";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { currentBusinessId } from "@/lib/business-context";
import { isRealText } from "@/lib/validation";
import { PLATFORMS, isSellerId, supplierIdOf, wrongBusiness, type Business } from "@/lib/business";

/** A mistake the person can fix. Its message is shown to them. */
export class BusinessError extends Error {}

export const businessFields = {
  businessName: z.string().trim().min(1, "Enter the business name").max(120).refine((v) => isRealText(v), "Enter a real business name"),
  // Meesho supplier IDs are numbers, Flipkart seller IDs are hexadecimal. Which one applies
  // is checked against the chosen platform below, and by the database itself.
  supplierId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{0,32}$/, "A seller ID is letters and numbers only")
    .nullable()
    .transform((v) => v || null),
  ownerName: z.string().trim().max(120),
  city: z.string().trim().max(80),
  businessGstin: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => !v || /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(v), "This GSTIN is not valid")
    .nullable()
    .transform((v) => v || null),
};

export const newBusinessSchema = z
  .object({
    businessName: businessFields.businessName,
    platform: z.enum(PLATFORMS),
    supplierId: businessFields.supplierId.default(null),
    ownerName: businessFields.ownerName.default(""),
    city: businessFields.city.default(""),
    businessGstin: businessFields.businessGstin.default(null),
  })
  .refine((b) => !b.supplierId || isSellerId(b.platform, b.supplierId), {
    path: ["supplierId"],
    message: "A Meesho supplier ID is numbers only; a Flipkart seller ID is 6 to 32 letters and numbers",
  });

const select = {
  id: true,
  businessName: true,
  platform: true,
  supplierId: true,
  ownerName: true,
  city: true,
  businessGstin: true,
} satisfies Prisma.BusinessSelect;

export const listBusinesses = async () =>
  (await prisma.business.findMany({ select, orderBy: { createdAt: "asc" } })) as Business[];

/** Explains a name or supplier ID that another business already uses. */
export async function saveBusiness<T>(save: () => Promise<T>): Promise<T> {
  try {
    return await save();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new BusinessError(
        String(error.meta?.target).includes("supplierId")
          ? "Another business already uses this supplier ID"
          : "A business with this name already exists on this platform"
      );
    }
    throw error;
  }
}

export async function createBusiness(input: z.infer<typeof newBusinessSchema>) {
  const same = await prisma.business.findFirst({
    where: { platform: input.platform, businessName: { equals: input.businessName, mode: "insensitive" } },
  });
  if (same) throw new BusinessError(`${same.businessName} already exists on this platform`);
  return (await saveBusiness(() => prisma.business.create({ data: input, select }))) as Business;
}

/**
 * Stops a report from going into the wrong business, by the supplier ID in its file name.
 * Returns the ID when the selected business has none yet, so it can be remembered after the import.
 */
export async function checkReportOwner(fileNames: string[]) {
  const id = currentBusinessId();
  const target = (await prisma.business.findUniqueOrThrow({ where: { id }, select })) as Business;
  let newSupplierId: string | null = null;
  for (const fileName of fileNames) {
    const supplierId = supplierIdOf(fileName);
    if (!supplierId) continue;
    const owner = (await prisma.business.findFirst({ where: { platform: target.platform, supplierId }, select })) as Business | null;
    const problem = wrongBusiness(supplierId, target, owner);
    if (problem) throw new BusinessError(problem);
    if (!target.supplierId) newSupplierId = supplierId;
  }
  return newSupplierId;
}

export async function rememberSupplierId(supplierId: string | null) {
  if (supplierId) await prisma.business.updateMany({ where: { id: currentBusinessId(), supplierId: null }, data: { supplierId } });
}
