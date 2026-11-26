// Restores a backup made by scripts/db-backup.mts (backups/db/*.json.gz) into an EMPTY database that has the same
// migrations applied, e.g. a new Neon branch. It refuses to write into a database that already holds any rows.
// Usage: DATABASE_URL=<empty target> npx tsx scripts/db-restore.mts <backup.json.gz>
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import type postgres from "postgres";

type Dump = { takenAt: string; counts: Record<string, number>; tables: Record<string, Record<string, unknown>[]> };

/** Loads every table in an order that satisfies foreign keys (parents first), in one transaction. */
export async function restoreInto(sql: postgres.Sql, dump: Dump) {
  // Migrations insert a few starter rows (e.g. team channels), so "empty" means: no real data yet.
  const REAL = ["teachers", "organizations", "classes", "student_sessions", "student_accounts", "quotes", "orders"];
  const nonEmpty = [];
  for (const t of Object.keys(dump.tables).filter((x) => REAL.includes(x))) {
    const [{ n }] = await sql.unsafe(`select count(*)::int as n from "public"."${t}"`);
    if (n > 0) nonEmpty.push(t);
  }
  if (nonEmpty.length) throw new Error(`Target is not empty (${nonEmpty.slice(0, 5).join(", ")}…). Restore only into a fresh database.`);
  // Parents first: order tables by foreign-key dependencies.
  const deps = (await sql.unsafe(`select tc.table_name as child, ccu.table_name as parent from information_schema.table_constraints tc join information_schema.constraint_column_usage ccu on tc.constraint_name = ccu.constraint_name where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public'`)) as unknown as { child: string; parent: string }[];
  const order: string[] = [];
  const visit = (t: string, seen = new Set<string>()) => {
    if (order.includes(t) || seen.has(t)) return;
    seen.add(t);
    for (const d of deps) if (d.child === t && d.parent !== t) visit(d.parent, seen);
    order.push(t);
  };
  Object.keys(dump.tables).forEach((t) => visit(t));
  // Each value as its column needs it: Postgres array literals for text[]/int[], JSON text for json/jsonb.
  const colTypes = (await sql.unsafe(`select table_name as t, column_name as c, data_type as dt from information_schema.columns where table_schema = 'public'`)) as unknown as { t: string; c: string; dt: string }[];
  const typeOf = new Map(colTypes.map((x) => [`${x.t}.${x.c}`, x.dt]));
  const pgArray = (a: unknown[]) => `{${a.map((x) => (x === null ? "NULL" : `"${String(x).replace(/["\\]/g, "\\$&")}"`)).join(",")}}`;
  const encode = (t: string, c: string, v: unknown) => {
    if (v === null || typeof v !== "object") return v;
    return typeOf.get(`${t}.${c}`) === "ARRAY" && Array.isArray(v) ? pgArray(v) : JSON.stringify(v);
  };
  let rows = 0;
  await sql.unsafe("begin");
  try {
    await sql.unsafe("set constraints all deferred");
    for (const t of order) {
      for (const r of dump.tables[t] ?? []) {
        const cols = Object.keys(r);
        if (!cols.length) continue;
        const vals = cols.map((c) => encode(t, c, r[c]));
        await sql.unsafe(`insert into "public"."${t}" (${cols.map((c) => `"${c}"`).join(",")}) values (${cols.map((_, i) => `$${i + 1}`).join(",")}) on conflict do nothing`, vals as never[]);
        rows++;
      }
    }
    await sql.unsafe("commit");
  } catch (e) {
    await sql.unsafe("rollback");
    throw e;
  }
  return rows;
}

if (process.argv[1]?.endsWith("db-restore.mts") && process.argv[2]) {
  const { default: pg } = await import("postgres");
  const sql = pg(process.env.DATABASE_URL!, { max: 1, prepare: false });
  const dump = JSON.parse(gunzipSync(fs.readFileSync(process.argv[2])).toString()) as Dump;
  console.log(`restored ${await restoreInto(sql, dump)} rows from a backup taken ${dump.takenAt}`);
  await sql.end();
}
