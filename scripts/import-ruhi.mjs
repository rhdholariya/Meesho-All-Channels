// Copies everything from the old single-business Ruhi Enterprise database into the "Ruhi Enterprise" business here.
// The old database is only read, inside a read-only transaction. Any problem rolls the whole copy back.
//
// Source: RUHI_DATABASE_URL if set, otherwise the .env of the old project folder next to this one.
import fs from "node:fs";
import { isDeepStrictEqual, parseEnv } from "node:util";
import { Prisma, PrismaClient } from "@prisma/client";
import { supplierIdOf } from "../src/lib/business.ts";

const OLD_ENV = new URL("../../Meesho Ruhi Enterprise/.env", import.meta.url);
const NAME = "Ruhi Enterprise";
const LONG = { maxWait: 20_000, timeout: 1_800_000 };

function sourceUrl() {
  if (process.env.RUHI_DATABASE_URL) return process.env.RUHI_DATABASE_URL;
  if (!fs.existsSync(OLD_ENV)) throw new Error("Set RUHI_DATABASE_URL to the old Ruhi Enterprise database.");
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

const models = Prisma.dmmf.datamodel.models.filter((m) => m.fields.some((f) => f.name === "businessId"));
// Parents before children, so links always resolve.
const ordered = [];
const pending = [...models];
while (pending.length) {
  const i = pending.findIndex((m) =>
    m.fields.every((f) => !f.relationFromFields?.length || f.type === "Business" || ordered.some((d) => d.name === f.type))
  );
  if (i < 0) throw new Error("Circular relations between tables.");
  ordered.push(...pending.splice(i, 1));
}
const table = (db, m) => db[m.name[0].toLowerCase() + m.name.slice(1)];
const columns = (m) => m.fields.filter((f) => f.kind === "scalar" && f.name !== "businessId").map((f) => f.name);
const plain = (row) =>
  Object.fromEntries(
    Object.entries(row).map(([k, v]) => [k, Prisma.Decimal.isDecimal(v) ? v.toString() : v instanceof Uint8Array ? Buffer.from(v).toString("base64") : v])
  );

try {
  const from = sourceUrl();
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set in this project's .env.");
  if (identity(from) === identity(process.env.DATABASE_URL)) throw new Error("The old and new databases are the same one. This project needs its own database.");
  source = new PrismaClient({ datasourceUrl: from });

  await source.$transaction(
    async (old) => {
      await old.$executeRawUnsafe("SET TRANSACTION READ ONLY");
      const [settings] = await old.$queryRawUnsafe(`SELECT * FROM "BusinessSettings" WHERE id = 'default'`);
      const files = await old.$queryRawUnsafe(`SELECT "fileName" FROM "ImportBatch"`);
      const suppliers = [...new Set(files.map((f) => supplierIdOf(f.fileName)).filter(Boolean))];
      if (suppliers.length > 1) console.log(`Reports from several supplier IDs were found (${suppliers.join(", ")}), so none is set. Add the right one in Settings.`);

      await target.$transaction(async (db) => {
        const known = new Set(Prisma.dmmf.datamodel.models.find((m) => m.name === "Business").fields.filter((f) => f.kind === "scalar").map((f) => f.name));
        const { id: _id, updatedAt: _updatedAt, ...old_settings } = settings ?? {};
        // The saved Meesho login stays with the old app, so this one starts disconnected.
        const details = Object.fromEntries(Object.entries(old_settings).filter(([k]) => known.has(k) && !["meeshoConnected", "meeshoSessionStatus", "meeshoAutoSyncEnabled"].includes(k)));
        const data = { ...details, businessName: NAME, ...(suppliers.length === 1 && { supplierId: suppliers[0] }) };
        const where = { platform_businessName: { platform: "MEESHO", businessName: NAME } };
        if (!(await db.business.findUnique({ where }))) throw new Error(`${NAME} does not exist here yet. Run "npm run db:setup" first.`);
        const { id: businessId } = await db.business.update({ where, data });

        for (const m of ordered) {
          if (await table(db, m).count({ where: { businessId } })) throw new Error(`${NAME} already has data in ${m.name}. Nothing was copied.`);
        }
        for (const m of ordered) {
          const list = columns(m).map((c) => `"${c}"`).join(", ");
          const size = columns(m).some((c) => m.fields.find((f) => f.name === c).type === "Bytes") ? 25 : 500;
          let copied = 0;
          for (let after = ""; ; ) {
            const rows = await old.$queryRawUnsafe(`SELECT ${list} FROM "${m.name}" WHERE id > $1 ORDER BY id LIMIT ${size}`, after);
            if (!rows.length) break;
            await table(db, m).createMany({ data: rows.map((r) => ({ ...r, businessId })) });
            const saved = new Map((await table(db, m).findMany({ where: { businessId, id: { in: rows.map((r) => r.id) } } })).map((r) => [r.id, r]));
            for (const row of rows) {
              const { businessId: _owner, ...now } = saved.get(row.id) ?? {};
              if (!isDeepStrictEqual(plain(now), plain(row))) throw new Error(`${m.name} ${row.id}: the copy differs.`);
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
  console.log("Done.");
} catch (err) {
  console.error("Nothing was copied:", err.message);
  process.exitCode = 1;
} finally {
  await Promise.all([source?.$disconnect(), target.$disconnect()]);
}
