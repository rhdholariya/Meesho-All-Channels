import { NextRequest, NextResponse } from "next/server";
import { z, ZodError } from "zod";
import prisma from "@/lib/prisma";
import { apiError } from "@/lib/api-error";
import { currentBusinessId } from "@/lib/business-context";
import { withBusiness } from "@/lib/with-business";
import { BusinessError } from "@/services/business.service";
import { checkFlipkartConnection } from "@/services/flipkart/flipkart-sync.service";

/** The secret is never sent back to the browser; only whether one is stored. */
const view = {
  flipkartApiKey: true,
  flipkartAutoSyncEnabled: true,
  flipkartLastSyncAt: true,
  flipkartApiStatus: true,
  flipkartApiMessage: true,
  platform: true,
} as const;

export const GET = withBusiness(async () => {
  try {
    const b = await prisma.business.findUniqueOrThrow({ where: { id: currentBusinessId() }, select: { ...view, flipkartApiSecret: true } });
    const { flipkartApiSecret, ...rest } = b;
    return NextResponse.json({ success: true, config: { ...rest, hasSecret: Boolean(flipkartApiSecret) } });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message ?? "Could not read the Flipkart settings" }, { status: 500 });
  }
});

const changes = z.object({
  apiKey: z.string().trim().max(200).optional(),
  // Left out to keep the stored secret; sent empty to clear it.
  apiSecret: z.string().trim().max(400).optional(),
  autoSync: z.boolean().optional(),
});

export const PUT = withBusiness(async (req: NextRequest) => {
  try {
    const { apiKey, apiSecret, autoSync } = changes.parse(await req.json());
    const business = await prisma.business.findUniqueOrThrow({ where: { id: currentBusinessId() }, select: { platform: true } });
    if (business.platform !== "FLIPKART") throw new BusinessError("Only a Flipkart business can hold Flipkart API credentials.");

    await prisma.business.update({
      where: { id: currentBusinessId() },
      data: {
        ...(apiKey !== undefined && { flipkartApiKey: apiKey || null }),
        ...(apiSecret !== undefined && { flipkartApiSecret: apiSecret || null }),
        ...(autoSync !== undefined && { flipkartAutoSyncEnabled: autoSync }),
        // Any change to the credentials invalidates the cached token.
        ...((apiKey !== undefined || apiSecret !== undefined) && {
          flipkartAccessToken: null,
          flipkartTokenExpiresAt: null,
          flipkartApiStatus: "NOT_CONNECTED",
          flipkartApiMessage: null,
        }),
      },
    });

    // Only worth testing once both halves are there.
    const stored = await prisma.business.findUniqueOrThrow({ where: { id: currentBusinessId() }, select: { flipkartApiKey: true, flipkartApiSecret: true } });
    const check = stored.flipkartApiKey && stored.flipkartApiSecret ? await checkFlipkartConnection() : null;
    return NextResponse.json({ success: true, check });
  } catch (error: any) {
    if (error instanceof ZodError) return apiError(error, "Check the details and try again");
    if (error instanceof BusinessError) return apiError(error, error.message);
    return NextResponse.json({ success: false, error: error.message ?? "Could not save the Flipkart settings" }, { status: 500 });
  }
});
