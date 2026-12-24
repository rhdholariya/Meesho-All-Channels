import ExcelJS from "exceljs";
import JSZip from "jszip";
import { randomUUID } from "crypto";
import type { ClaimRecord, Prisma } from "@prisma/client";
import prisma, { type Transaction } from "@/lib/prisma";
import { BusinessError } from "@/services/business.service";
import { parseCsv, parseTicketRows, resolveClaim, type TicketRow } from "@/lib/claim-tickets";

/** Rows written per transaction. Each transaction either fully applies or not at all. */
const CHUNK_SIZE = 50;

const isCsv = (name: string) => name.toLowerCase().endsWith(".csv");

/** File contents as a grid of text. IDs stay text: as numbers, long order IDs would lose digits. */
async function readGrid(buffer: Buffer, filename: string): Promise<{ grid: string[][]; fileName: string } | null> {
  let data = buffer;
  let name = filename;
  if (filename.toLowerCase().endsWith(".zip")) {
    const zip = await JSZip.loadAsync(buffer);
    const entry = Object.keys(zip.files).find((n) => /\.(csv|xlsx)$/i.test(n) && !zip.files[n].dir);
    if (!entry) return null;
    data = await zip.files[entry].async("nodebuffer");
    name = entry;
  }
  if (isCsv(name)) return { grid: parseCsv(data.toString("utf8")), fileName: name };
  if (!name.toLowerCase().endsWith(".xlsx")) return null;

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(data as any);
  const sheet = workbook.worksheets[0];
  if (!sheet) return null;
  const grid: string[][] = [];
  // Only the header decides whether this is a ticket file; don't read a large order report for nothing.
  const header = ((sheet.getRow(1).values as any[]) || []).map((v) => String(v ?? "").trim().toLowerCase());
  if (!header.includes("ticket id")) return null;
  sheet.eachRow((row) => {
    const cells: string[] = [];
    for (let c = 1; c <= sheet.columnCount; c++) {
      const v = row.getCell(c).value;
      cells.push(v instanceof Date ? v.toISOString().slice(0, 19) : row.getCell(c).text ?? "");
    }
    grid.push(cells);
  });
  return { grid, fileName: name };
}

/** Ticket rows when the file is a Meesho support ticket export, otherwise null. */
export async function readClaimTickets(buffer: Buffer, filename: string) {
  const file = await readGrid(buffer, filename);
  const parsed = file && parseTicketRows(file.grid);
  if (parsed && !parsed.tickets.length) {
    throw new BusinessError(parsed.errors.length ? `None of the rows in this file can be saved. ${parsed.errors[0]}` : "This file has no claim tickets, so there is nothing to import.");
  }
  return parsed ? { ...parsed, fileName: file.fileName } : null;
}

type ClaimTickets = NonNullable<Awaited<ReturnType<typeof readClaimTickets>>>;

const uniq = <T>(list: T[]) => Array.from(new Set(list));

async function loadMatches(db: Transaction, tickets: TicketRow[]) {
  const subOrderNos = uniq(tickets.map((t) => t.subOrderNo));
  const claims = await db.claimRecord.findMany({
    where: { OR: [{ ticketId: { in: tickets.map((t) => t.ticketId) } }, { subOrderNo: { in: subOrderNos } }] },
    orderBy: { createdAt: "desc" },
  });
  const orders = await db.order.findMany({
    where: { subOrderNo: { in: subOrderNos } },
    select: { id: true, subOrderNo: true, supplierSku: true },
  });
  const byTicket = new Map(claims.filter((c) => c.ticketId).map((c) => [c.ticketId!, c]));
  const unticketed = claims.filter((c) => !c.ticketId);

  return {
    orderBySub: new Map(orders.map((o) => [o.subOrderNo, o])),
    /** The claim this ticket belongs to: same ticket, else a claim on the order that has no ticket yet. */
    take(ticket: TicketRow): ClaimRecord | undefined {
      const same = byTicket.get(ticket.ticketId);
      if (same) return same;
      const i = unticketed.findIndex((c) => c.subOrderNo === ticket.subOrderNo);
      return i >= 0 ? unticketed.splice(i, 1)[0] : undefined;
    },
  };
}

export async function previewClaimTickets({ tickets, duplicates, errors, fileName }: ClaimTickets) {
  const matches = await loadMatches(prisma, tickets);
  let existingClaims = 0;
  for (const t of tickets) if (matches.take(t)) existingClaims++;
  return {
    kind: "claims" as const,
    fileName,
    totalRows: tickets.length,
    newClaims: tickets.length - existingClaims,
    existingClaims,
    unlinkedOrders: tickets.filter((t) => !matches.orderBySub.has(t.subOrderNo)).length,
    duplicateRows: duplicates,
    errors,
    previewRows: tickets.slice(0, 10).map((t) => ({
      ticketId: t.ticketId,
      subOrderNo: t.subOrderNo,
      sku: t.sku,
      issue: t.issue,
      ticketStatus: t.ticketStatus,
      createdDate: t.createdDate,
      approvedAmount: t.approvedAmount,
      orderFound: matches.orderBySub.has(t.subOrderNo),
    })),
  };
}

async function writeChunk(tickets: TicketRow[], batchId: string) {
  return prisma.$transaction(
    async (tx) => {
      const matches = await loadMatches(tx, tickets);
      const counts = { created: 0, updated: 0, unchanged: 0, unlinked: 0 };
      const updates: Prisma.ClaimTicketUpdateCreateManyInput[] = [];
      const timelines: Prisma.OrderTimelineCreateManyInput[] = [];
      const rows: Prisma.ImportRowCreateManyInput[] = [];
      const newClaims: Prisma.ClaimRecordCreateManyInput[] = [];

      for (const t of tickets) {
        const existing = matches.take(t);
        const order = matches.orderBySub.get(t.subOrderNo);
        if (!order) counts.unlinked++;

        const resolved = resolveClaim(t, existing);
        const data = {
          ticketId: t.ticketId,
          ticketStatus: t.ticketStatus,
          issue: t.issue,
          ticketUpdate: t.lastUpdate,
          reopenUntil: t.reopenUntil,
          cppFlag: t.cppFlag,
          productName: t.productName,
          variation: t.variation,
          quantity: t.quantity,
          meeshoProductId: t.meeshoProductId,
          orderNumber: t.orderNumber,
          submittedDate: t.createdDate ?? existing?.submittedDate ?? null,
          orderId: order?.id ?? existing?.orderId ?? null,
          ...resolved,
        };

        const changed =
          !existing ||
          (Object.keys(data) as (keyof typeof data)[]).some((k) => {
            const before = existing[k];
            const after = data[k];
            return before instanceof Date || after instanceof Date
              ? (before as Date | null)?.getTime() !== (after as Date | null)?.getTime()
              : (before ?? null) !== (after ?? null);
          });

        const claimId = existing?.id ?? randomUUID();
        if (!existing) {
          newClaims.push({ id: claimId, subOrderNo: t.subOrderNo, sku: t.sku || order?.supplierSku || "", source: "Meesho Ticket", ...data });
          counts.created++;
        } else if (changed) {
          await tx.claimRecord.update({ where: { id: existing.id }, data });
          counts.updated++;
        } else {
          counts.unchanged++;
        }

        const newsworthy =
          !existing ||
          existing.ticketStatus !== t.ticketStatus ||
          existing.ticketUpdate !== t.lastUpdate ||
          existing.status !== resolved.status;
        if (newsworthy) {
          updates.push({
            claimId,
            ticketStatus: t.ticketStatus,
            status: resolved.status,
            message: t.lastUpdate,
            approvedAmount: resolved.approvedAmount,
          });
          if (order) {
            timelines.push({
              orderId: order.id,
              subOrderNo: t.subOrderNo,
              eventType: resolved.status === "Approved" ? "Claim Approved" : resolved.status === "Rejected" ? "Claim Rejected" : "Claim Submitted",
              title: `Claim ticket ${t.ticketId}: ${resolved.status}`,
              description: t.lastUpdate?.slice(0, 500) ?? t.issue,
            });
          }
        }
        if (order) {
          await tx.order.updateMany({
            where: { id: order.id, claimStatus: { not: resolved.status } },
            data: { claimStatus: resolved.status },
          });
          await tx.returnRecord.updateMany({
            where: { orderId: order.id, OR: [{ claimStatus: { not: resolved.status } }, { claimRequired: false }] },
            data: { claimStatus: resolved.status, claimRequired: true },
          });
        }

        rows.push({
          batchId,
          rowNumber: t.rowNumber,
          subOrderNo: t.subOrderNo,
          sku: t.sku,
          status: existing ? "Updated" : "Success",
          message: `Ticket ${t.ticketId}: ${!existing ? "claim created" : changed ? "claim updated" : "no change"}${order ? "" : "; order not imported yet"}.`,
        });
      }

      await tx.claimRecord.createMany({ data: newClaims });
      await tx.claimTicketUpdate.createMany({ data: updates });
      await tx.orderTimeline.createMany({ data: timelines });
      await tx.importRow.createMany({ data: rows });
      return counts;
    },
    { timeout: 30000 }
  );
}

export async function executeClaimImport({ tickets, duplicates, errors: parseErrors, fileName }: ClaimTickets, fileSize: number) {
  const batch = await prisma.importBatch.create({
    data: { fileName, fileType: "CLAIMS", fileSize, status: "Processing" },
  });
  const totals = { created: 0, updated: 0, unchanged: 0, unlinked: 0 };
  const errors = [...parseErrors];
  const add = (c: typeof totals) => (Object.keys(totals) as (keyof typeof totals)[]).forEach((k) => (totals[k] += c[k]));

  for (let i = 0; i < tickets.length; i += CHUNK_SIZE) {
    const chunk = tickets.slice(i, i + CHUNK_SIZE);
    try {
      add(await writeChunk(chunk, batch.id));
    } catch {
      // The chunk rolled back: retry one by one so a single bad row cannot block the rest.
      for (const t of chunk) {
        try {
          add(await writeChunk([t], batch.id));
        } catch (err: any) {
          errors.push(`Row ${t.rowNumber} (ticket ${t.ticketId}): ${err?.message || "Failed to save."}`);
        }
      }
    }
  }

  const saved = totals.created + totals.updated + totals.unchanged;
  await prisma.importBatch.update({
    where: { id: batch.id },
    data: {
      totalRows: tickets.length,
      newOrders: totals.created,
      updatedOrders: totals.updated,
      duplicateRows: duplicates,
      status: errors.length > 0 && saved === 0 ? "Failed" : "Completed",
      notes: errors.length
        ? `Claim tickets: ${errors.length} rows had errors.`
        : `Claim tickets${totals.unlinked ? `: ${totals.unlinked} waiting for their order` : ""}.`,
    },
  });

  return {
    kind: "claims" as const,
    batchId: batch.id,
    fileName,
    totalRows: tickets.length,
    newClaims: totals.created,
    updatedClaims: totals.updated,
    unchangedClaims: totals.unchanged,
    unlinkedOrders: totals.unlinked,
    duplicateRows: duplicates,
    errors,
  };
}
