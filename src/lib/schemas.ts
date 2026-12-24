import { z } from "zod";
import { isMessage, isRealText, isSubOrderNo } from "@/lib/validation";

/** Checks on everything the forms send. Unknown fields are dropped, so only these can be saved. */

const required = (label: string, max: number) =>
  z.string({ required_error: `Enter the ${label}`, invalid_type_error: `Enter the ${label}` }).trim().max(max, `The ${label} is too long`).refine((v) => isRealText(v, max), `Enter a valid ${label}`);
const optional = (max: number) =>
  z.string().trim().max(max, "The text is too long").refine((v) => !isMessage(v), "This text is not valid").nullish().transform((v) => v ?? undefined);
const money = (label: string) =>
  z.number({ required_error: `Enter the ${label}`, invalid_type_error: `Enter the ${label}` }).finite().min(0, `The ${label} cannot be negative`).max(10_000_000, `The ${label} is too high`);
const percent = (label: string) => z.number({ invalid_type_error: `Enter the ${label}` }).min(0, `The ${label} must be 0 to 100`).max(100, `The ${label} must be 0 to 100`);
const pieces = z.number({ invalid_type_error: "Enter the quantity" }).int("Quantities are whole numbers").min(0, "Quantities cannot be negative").max(1000);
const id = z.string().min(1).max(100);
const subOrderNo = z.string({ required_error: "Enter the Sub Order ID" }).trim().refine(isSubOrderNo, "Enter a valid Sub Order ID, for example 357397100892863040_1");

export const CLAIM_STATUSES = [
  "Not Required", "Required", "Draft", "Filed", "Submitted", "Under Review", "Additional Information Required",
  "Approved", "Partially Approved", "Rejected", "Paid", "Closed",
] as const;
const claimStatus = z.enum(CLAIM_STATUSES, { errorMap: () => ({ message: "Choose a claim status" }) });

export const categorySchema = z.object({ name: required("category name", 80), description: optional(300) });

const productFields = z.object({
  sku: required("SKU", 120),
  name: required("product name", 1000),
  categoryId: id,
  brand: optional(80),
  description: optional(2000),
  size: optional(40),
  packQuantity: z.number().int("Pack quantity is a whole number").min(1, "Pack quantity must be at least 1").max(10_000).optional(),
  catalogId: optional(40),
  purchasePrice: money("purchase price"),
  packingCharge: money("packing charge").optional(),
  shippingLabelCharge: money("label charge").optional(),
  petrolTransportCharge: money("transport charge").optional(),
  otherCharge: money("other charge").optional(),
  customerReturnCharge: money("return charge").optional(),
  courierRtoCharge: money("RTO charge").optional(),
  rtoRate: percent("RTO rate").nullish(),
  customerReturnRate: percent("customer return rate").nullish(),
  defaultSettlement: money("settlement amount").optional(),
  sellingPrice: money("selling price").optional(),
  gstPercentage: percent("GST").optional(),
  isActive: z.boolean().optional(),
});
const ratesFit = (p: { rtoRate?: number | null; customerReturnRate?: number | null }) => (p.rtoRate ?? 0) + (p.customerReturnRate ?? 0) <= 100;
const ratesMessage = "RTO and customer returns together cannot be more than 100%";
export const newProductSchema = productFields.refine(ratesFit, ratesMessage);
export const productChangesSchema = productFields.partial().refine(ratesFit, ratesMessage);

export const newClaimSchema = z.object({
  subOrderNo,
  claimType: required("claim type", 200),
  claimAmount: money("claim amount"),
  claimReference: optional(80),
  status: claimStatus.optional(),
  notes: optional(2000),
});
export const claimChangesSchema = z.object({
  status: claimStatus,
  claimAmount: money("claim amount").optional(),
  approvedAmount: money("approved amount").optional(),
  rejectedAmount: money("rejected amount").optional(),
  settlementDate: z.coerce.date().optional(),
  claimReference: optional(80),
  notes: optional(2000),
});

export const paymentSchema = z
  .object({
    orderId: id.optional(),
    subOrderNo: subOrderNo.optional(),
    amount: money("payment amount").positive("The payment must be more than ₹0"),
    paymentDate: z.coerce.date().optional(),
    paymentMode: optional(60),
    referenceNo: optional(80),
    notes: optional(1000),
  })
  .refine((p) => p.orderId || p.subOrderNo, "Choose an order");

export const inspectionSchema = z.object({
  returnId: id,
  inspectionStatus: z.enum(["Pending Inspection", "Completed", "Sellable", "Damaged", "Missing", "Restocked", "Disposed"]),
  productCondition: optional(60),
  originalProductReceived: z.boolean().optional(),
  sellableQty: pieces,
  damagedQty: pieces,
  missingQty: pieces,
  createClaim: z.boolean().optional(),
  claimType: optional(200),
  claimReason: optional(1000),
  claimAmount: money("claim amount").optional(),
  notes: optional(2000),
});

export const orderChangesSchema = z.object({ notes: optional(2000) }).strict();
export const skuMappingSchema = z.object({ sku: z.string().trim().min(1).max(120), productId: id });
