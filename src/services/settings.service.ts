import { z } from "zod";
import prisma from "@/lib/prisma";
import { currentBusinessId } from "@/lib/business-context";
import { businessFields, saveBusiness } from "@/services/business.service";

const amount = z.number().finite().min(0).max(1_000_000);
const percent = z.number().finite().min(0).max(100);

/** Only these can be changed from the settings page. The platform is fixed, because its reports are already saved. */
export const settingsSchema = z
  .object({
    ...businessFields,
    businessAddress: z.string().trim().max(500).nullable(),
    defaultPackingCharge: amount,
    defaultShippingLabelCharge: amount,
    defaultPetrolTransportCharge: amount,
    defaultOtherCharge: amount,
    defaultCustomerReturnCharge: amount,
    defaultRtoRate: percent,
    defaultCustomerReturnRate: percent,
    defaultGstRate: percent,
  })
  .partial();

/** The selected business, with its default charges. */
export const getBusinessSettings = () => prisma.business.findUniqueOrThrow({ where: { id: currentBusinessId() } });

export const updateBusinessSettings = (input: z.infer<typeof settingsSchema>) =>
  saveBusiness(() => prisma.business.update({ where: { id: currentBusinessId() }, data: input }));
