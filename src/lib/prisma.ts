import { Prisma, PrismaClient } from "@prisma/client";
import { currentBusinessId } from "./business-context.ts";

// Vercel functions run in UTC and reserve the TZ variable. Report dates and
// day boundaries in this app are Indian Standard Time, so pin it in code.
process.env.TZ = "Asia/Kolkata";

/** Every table with a businessId, read from the schema so a new table cannot be forgotten. */
const OWNED = new Set<string>(
  Prisma.dmmf.datamodel.models.filter((m) => m.fields.some((f) => f.name === "businessId")).map((m) => m.name)
);

/**
 * Limits a query to one business: reads and changes only match its rows, and new rows are stamped with it.
 * Related records need nothing here, because the schema links them by (businessId, id).
 */
export function scopeToBusiness(operation: string, args: any, businessId: string) {
  const scoped = { ...args };
  const stamp = (row: any) => ({ ...row, businessId });
  const keepOwner = ({ businessId: _ignored, ...data }: any) => data;

  if (operation === "create") scoped.data = stamp(args.data);
  else if (operation === "createMany" || operation === "createManyAndReturn") {
    scoped.data = Array.isArray(args.data) ? args.data.map(stamp) : stamp(args.data);
  } else {
    scoped.where = { ...args?.where, businessId };
    if (operation === "upsert") {
      scoped.create = stamp(args.create);
      scoped.update = keepOwner(args.update);
    } else if (operation === "update" || operation === "updateMany") scoped.data = keepOwner(args.data);
  }
  return scoped;
}

function createClient() {
  const client = new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    // Network round trips make transactions slower than a local file did.
    transactionOptions: { maxWait: 10_000, timeout: 30_000 },
  });
  return client.$extends({
    name: "business-scope",
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          return query(OWNED.has(model) ? scopeToBusiness(operation, args, currentBusinessId()) : args);
        },
      },
    },
  });
}

type Client = ReturnType<typeof createClient>;
/** The client inside `prisma.$transaction(async (tx) => ...)`. */
export type Transaction = Parameters<Parameters<Client["$transaction"]>[0]>[0];

const globalForPrisma = globalThis as unknown as { prisma: Client | undefined };

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export default prisma;
