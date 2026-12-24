import prisma from "@/lib/prisma";
import { roundToTwo } from "@/lib/utils";

export interface CreateClaimInput {
  orderId?: string;
  subOrderNo: string;
  sku: string;
  claimType: string;
  claimAmount: number;
  submittedDate?: Date;
  claimReference?: string;
  status?: string;
  notes?: string;
}

export interface UpdateClaimInput {
  id: string;
  status: string;
  claimAmount?: number;
  approvedAmount?: number;
  rejectedAmount?: number;
  settlementDate?: Date;
  claimReference?: string;
  notes?: string;
}

export async function getClaimsSummary() {
  const claims = await prisma.claimRecord.findMany();

  let totalClaims = claims.length;
  let pendingCount = 0;
  let approvedCount = 0;
  let rejectedCount = 0;
  let totalClaimedAmount = 0;
  let totalApprovedAmount = 0;
  let totalRecoveredPaid = 0;

  for (const c of claims) {
    totalClaimedAmount += c.claimAmount;
    totalApprovedAmount += c.approvedAmount;
    if (c.status === "Draft" || c.status === "Submitted" || c.status === "Under Review") {
      pendingCount++;
    }
    if (c.status === "Approved" || c.status === "Partially Approved") {
      approvedCount++;
    }
    if (c.status === "Rejected") {
      rejectedCount++;
    }
    if (c.status === "Paid") {
      totalRecoveredPaid += c.approvedAmount;
    }
  }

  return {
    totalClaims,
    pendingCount,
    approvedCount,
    rejectedCount,
    totalClaimedAmount: roundToTwo(totalClaimedAmount),
    totalApprovedAmount: roundToTwo(totalApprovedAmount),
    totalRecoveredPaid: roundToTwo(totalRecoveredPaid),
  };
}

export async function getClaimsList(options?: {
  status?: string;
  claimType?: string;
  search?: string;
  limit?: number;
  offset?: number;
}) {
  const where: any = {};

  if (options?.status && options.status !== "ALL") {
    where.status = options.status;
  }
  if (options?.claimType && options.claimType !== "ALL") {
    where.claimType = options.claimType;
  }
  if (options?.search) {
    where.OR = [
      { subOrderNo: { contains: options.search, mode: "insensitive" } },
      { sku: { contains: options.search, mode: "insensitive" } },
      { claimReference: { contains: options.search, mode: "insensitive" } },
      { ticketId: { contains: options.search, mode: "insensitive" } },
      { issue: { contains: options.search, mode: "insensitive" } },
      { productName: { contains: options.search, mode: "insensitive" } },
      { notes: { contains: options.search, mode: "insensitive" } },
    ];
  }

  const [total, claims] = await Promise.all([
    prisma.claimRecord.count({ where }),
    prisma.claimRecord.findMany({
      where,
      include: {
        order: {
          select: {
            id: true,
            productName: true,
            orderDate: true,
            listingPrice: true,
          },
        },
        ticketUpdates: { orderBy: { createdAt: "desc" } },
      },
      orderBy: [{ submittedDate: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: options?.limit || 25,
      skip: options?.offset || 0,
    }),
  ]);

  return { total, claims };
}

export async function createClaim(input: CreateClaimInput) {
  let orderId = input.orderId;
  if (!orderId) {
    const order = await prisma.order.findFirst({
      where: { subOrderNo: input.subOrderNo },
    });
    if (!order) throw new Error(`Order ${input.subOrderNo} not found`);
    orderId = order.id;
  }

  const claim = await prisma.claimRecord.create({
    data: {
      orderId,
      subOrderNo: input.subOrderNo,
      sku: input.sku,
      claimType: input.claimType,
      claimAmount: input.claimAmount,
      submittedDate: input.submittedDate || new Date(),
      claimReference: input.claimReference,
      status: input.status || "Submitted",
      notes: input.notes,
    },
  });

  await prisma.order.update({
    where: { id: orderId },
    data: { claimStatus: input.status || "Submitted" },
  });

  await prisma.orderTimeline.create({
    data: {
      orderId,
      subOrderNo: input.subOrderNo,
      eventType: "Claim Submitted",
      title: "Claim Submitted to Meesho",
      description: `${input.claimType} claim of ₹${input.claimAmount} submitted. (Ref: ${input.claimReference || "N/A"})`,
    },
  });

  return claim;
}

export async function updateClaim(input: UpdateClaimInput) {
  const claim = await prisma.claimRecord.findUnique({
    where: { id: input.id },
    include: { order: true },
  });

  if (!claim) throw new Error("Claim not found");

  const updated = await prisma.claimRecord.update({
    where: { id: input.id },
    data: {
      status: input.status,
      claimAmount: input.claimAmount ?? claim.claimAmount,
      approvedAmount: input.approvedAmount ?? claim.approvedAmount,
      rejectedAmount: input.rejectedAmount ?? claim.rejectedAmount,
      settlementDate: input.settlementDate || claim.settlementDate,
      claimReference: input.claimReference || claim.claimReference,
      notes: input.notes || claim.notes,
    },
  });

  // A ticket whose order is not imported yet has nothing more to update
  if (!claim.orderId) return updated;

  // Update order's claimStatus
  await prisma.order.update({
    where: { id: claim.orderId },
    data: { claimStatus: input.status },
  });

  // Timeline
  let eventType = "Claim Submitted";
  let title = `Claim Status: ${input.status}`;
  let desc = `Status updated to ${input.status}.`;
  if (input.status === "Approved" || input.status === "Paid") {
    eventType = "Claim Approved";
    title = `Claim Approved: ₹${input.approvedAmount || claim.approvedAmount}`;
    desc = `Approved amount of ₹${input.approvedAmount || claim.approvedAmount} recorded.`;
  } else if (input.status === "Rejected") {
    eventType = "Claim Rejected";
    title = "Claim Rejected by Meesho";
    desc = `Claim was rejected. Reason/Notes: ${input.notes || "No reason specified"}`;
  }

  await prisma.orderTimeline.create({
    data: {
      orderId: claim.orderId,
      subOrderNo: claim.subOrderNo,
      eventType,
      title,
      description: desc,
    },
  });

  return updated;
}
