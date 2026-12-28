// Copies every business, and everything belonging to it, from the "Meesho All Accounts"
// database into this one. The old database is only read, inside a read-only transaction.
// Every copied row is read back and compared; any difference rolls the whole copy back.
//
// It runs once, into a database that has its tables but no businesses yet:
//
//   npm run db:migrate
//   npm run db:import-accounts
//
// Source: ACCOUNTS_DATABASE_URL if set, otherwise the .env of the All Accounts folder next to this one.
import fs from "node:fs";
import { isDeepStrictEqual, parseEnv } from "node:util";
import { Prisma, PrismaClient } from "@prisma/client";

const OLD_ENV = new URL("../../Meesho All Accounts/.env", import.meta.url);
const LONG = { maxWait: 20_000, timeout: 1_800_000 };

function sourceUrl() {
  if (process.env.ACCOUNTS_DATABASE_URL) return process.env.ACCOUNTS_DATABASE_URL;
  if (!fs.existsSync(OLD_ENV)) throw new Error("Set ACCOUNTS_DATABASE_URL to the Meesho All Accounts database.");
  const env = parseEnv(fs.readFileSync(OLD_ENV, "utf8"));
  return env.DATABASE_URL_UNPOOLED || env.DATABASE_URL;
}

/** Same server and database, whether or not the address is the pooled one. */
const identity = (url) => {
  const u = new URL(url);
  return `${u.hostname.replace("-pooler", "")}:${u.port || 5432}${u.pathname}`;
};

const target = new PrismaClient();
let source;

const owned = Prisma.dmmf.datamodel.models.filter((m) => m.fields.some((f) => f.name === "businessId"));
// Parents before children, so links always resolve.
const ordered = [];
const pending = [...owned];
while (pending.length) {
  const i = pending.findIndex((m) =>
    m.fields.every((f) => !f.relationFromFields?.length || f.type === "Business" || ordered.some((d) => d.name === f.type))
  );
  if (i < 0) throw new Error("Circular relations between tables.");
  ordered.push(...pending.splice(i, 1));
}

const table = (db, m) => db[m.name[0].toLowerCase() + m.name.slice(1)];
const columns = (m) => m.fields.filter((f) => f.kind === "scalar").map((f) => f.name);
const plain = (row) =>
  Object.fromEntries(
    Object.entries(row).map(([k, v]) => [
      k,
      Prisma.Decimal.isDecimal(v) ? v.toString() : v instanceof Uint8Array ? Buffer.from(v).toString("base64") : v,
    ])
  );

try {
  const from = sourceUrl();
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set in this project's .env.");
  if (identity(from) === identity(process.env.DATABASE_URL)) {
    throw new Error("The All Accounts and All Channels databases are the same one. This project needs its own database.");
  }
  source = new PrismaClient({ datasourceUrl: from });

  await source.$transaction(
    async (old) => {
      await old.$executeRawUnsafe("SET TRANSACTION READ ONLY");

      await target.$transaction(async (db) => {
        if (await db.business.count()) throw new Error("This database already has businesses. Nothing was copied.");

        // Business IDs are kept, so every row below links to the same business it did before.
        const businessColumns = Prisma.dmmf.datamodel.models
          .find((m) => m.name === "Business")
          .fields.filter((f) => f.kind === "scalar")
          .map((f) => `"${f.name}"`)
          .join(", ");
        const businesses = await old.$queryRawUnsafe(`SELECT ${businessColumns} FROM "Business" ORDER BY "createdAt"`);
        if (!businesses.length) throw new Error("The All Accounts database has no businesses to copy.");
        await db.business.createMany({ data: businesses });
        console.log(`Business: ${businesses.length} copied (${businesses.map((b) => b.businessName).join(", ")})`);

        for (const m of ordered) {
          const list = columns(m).map((c) => `"${c}"`).join(", ");
          // Rows holding a file or a PDF are much larger, so fewer travel at a time.
          const size = columns(m).some((c) => m.fields.find((f) => f.name === c).type === "Bytes") ? 25 : 500;
          let copied = 0;
          for (let after = ""; ; ) {
            const rows = await old.$queryRawUnsafe(`SELECT ${list} FROM "${m.name}" WHERE id > $1 ORDER BY id LIMIT ${size}`, after);
            if (!rows.length) break;
            await table(db, m).createMany({ data: rows });
            const saved = new Map(
              (await table(db, m).findMany({ where: { id: { in: rows.map((r) => r.id) } } })).map((r) => [r.id, r])
            );
            for (const row of rows) {
              if (!isDeepStrictEqual(plain(saved.get(row.id) ?? {}), plain(row))) throw new Error(`${m.name} ${row.id}: the copy differs.`);
            }
            copied += rows.length;
            after = rows.at(-1).id;
          }
          const [{ n }] = await old.$queryRawUnsafe(`SELECT count(*)::int AS n FROM "${m.name}"`);
          if (n !== copied) throw new Error(`${m.name}: ${n} rows in the old database, ${copied} copied.`);
          console.log(`${m.name}: ${copied} rows copied and verified`);
        }
      }, LONG);
    },
    { ...LONG, isolationLevel: "RepeatableRead" }
  );
  console.log("Done. Later uploads in one app do not appear in the other.");
} catch (err) {
  console.error("Nothing was copied:", err.message);
  process.exitCode = 1;
} finally {
  await Promise.all([source?.$disconnect(), target.$disconnect()]);
}
