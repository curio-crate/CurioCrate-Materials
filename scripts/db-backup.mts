// Full backup of the production database, taken by the deploy BEFORE any new migration runs (DECISIONS D9).
// Runs from scripts/db-migrate.mts. When migrations are pending, it exports every table in the public schema
// (all rows, as JSON) plus the migration journal, gzips it, and stores it in the private S3/R2 bucket under
// backups/db/. If the backup can't be written, it throws, the build stops, and no migration runs.
// No pending migrations: nothing to do (Neon's own point-in-time restore still covers everyday changes).
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import fs from "node:fs";
import { gzipSync } from "node:zlib";
import type postgres from "postgres";

export async function pendingMigrations(sql: postgres.Sql) {
  const journal = JSON.parse(fs.readFileSync("./drizzle/meta/_journal.json", "utf8")) as { entries: { tag: string }[] };
  const [{ exists }] = await sql`select to_regclass('drizzle.__drizzle_migrations') is not null as exists`;
  const applied = exists ? Number((await sql`select count(*)::int as n from drizzle.__drizzle_migrations`)[0].n) : 0;
  return journal.entries.slice(applied).map((e) => e.tag);
}

/** `force`: back up even with no pending migration (e.g. before a one-time content sync), labelled with this name. */
export async function backupBeforeMigrating(sql: postgres.Sql, opts: { force?: string } = {}) {
  const pending = opts.force ? [opts.force] : await pendingMigrations(sql);
  if (!pending.length) {
    console.log("db:backup: no pending migrations, no backup needed");
    return null;
  }
  const bucket = process.env.S3_BUCKET?.trim();
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();
  if (!bucket || !accessKeyId || !secretAccessKey) throw new Error(`db:backup: ${pending.length} migration(s) pending (${pending.join(", ")}) but S3 storage is not configured, so no backup can be taken. Not migrating.`);

  const tables = (await sql<{ name: string }[]>`select table_name as name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`).map((r) => r.name);
  const dump: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  for (const t of tables) {
    const rows = await sql.unsafe(`select * from "public"."${t.replace(/"/g, '""')}"`);
    dump[t] = rows as unknown[];
    counts[t] = rows.length;
  }
  const journal = (await sql`select to_regclass('drizzle.__drizzle_migrations') is not null as exists`)[0].exists ? await sql`select * from drizzle.__drizzle_migrations order by id` : [];
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const key = `backups/db/${stamp}-before-${pending[0]}.json.gz`;
  const body = gzipSync(Buffer.from(JSON.stringify({ takenAt: new Date().toISOString(), pending, counts, migrations: journal, tables: dump })));
  const client = new S3Client({ region: process.env.S3_REGION?.trim() || "auto", endpoint: process.env.S3_ENDPOINT?.trim() || undefined, credentials: { accessKeyId, secretAccessKey }, forcePathStyle: !!process.env.S3_ENDPOINT });
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: "application/gzip" }));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  console.log(`db:backup: ${tables.length} tables, ${total} rows, ${(body.length / 1024).toFixed(0)} KB -> ${key}`);
  return key;
}
