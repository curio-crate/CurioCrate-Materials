import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";

const sent: { Key: string; Body: Buffer }[] = [];
vi.mock("@aws-sdk/client-s3", () => ({
  PutObjectCommand: class {
    constructor(public input: { Key: string; Body: Buffer }) {}
  },
  S3Client: class {
    async send(cmd: { input: { Key: string; Body: Buffer } }) {
      sent.push(cmd.input);
    }
  },
}));

/** The bit of postgres-js the backup uses (tagged template + unsafe), on top of PGlite. */
function sqlFor(pg: PGlite) {
  const run = async (text: string, params: unknown[] = []) => {
    // Like production's drizzle-configured postgres-js: arrays, objects and dates can't be sent as-is.
    if (params.some((v) => v !== null && typeof v === "object")) throw new TypeError("raw object/array/date parameter");
    return (await pg.query(text, params)).rows;
  };
  const sql = ((strings: TemplateStringsArray, ...vals: unknown[]) => run(strings.reduce((a, s, i) => a + `$${i}` + s), vals)) as unknown as import("postgres").Sql;
  (sql as unknown as { unsafe: typeof run }).unsafe = run;
  return sql;
}

const env = { S3_BUCKET: "b", S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s" };
afterEach(() => {
  for (const k of Object.keys(env)) delete process.env[k];
  sent.length = 0;
});

describe("backup before migrating", () => {
  it("does nothing when every migration is applied", async () => {
    const pg = new PGlite();
    await migrate(drizzle(pg), { migrationsFolder: path.join(process.cwd(), "drizzle") });
    const { backupBeforeMigrating } = await import("../scripts/db-backup.mjs");
    expect(await backupBeforeMigrating(sqlFor(pg))).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it("exports every table when a migration is pending, and refuses without storage", async () => {
    const pg = new PGlite();
    await migrate(drizzle(pg), { migrationsFolder: path.join(process.cwd(), "drizzle") });
    await pg.exec(`delete from drizzle.__drizzle_migrations where id = (select max(id) from drizzle.__drizzle_migrations)`);
    await pg.exec(`insert into kits (slug, name, short_name, code, grade_band, grade_min, grade_max, tagline, description, status) values ('bk', 'B', 'B', 'BKP', 'x', 1, 2, 't', 'd', 'available')`);
    const { backupBeforeMigrating } = await import("../scripts/db-backup.mjs");
    await expect(backupBeforeMigrating(sqlFor(pg))).rejects.toThrow(/not configured/);
    Object.assign(process.env, env);
    const key = await backupBeforeMigrating(sqlFor(pg));
    expect(key).toMatch(/^backups\/db\/.+\.json\.gz$/);
    const dump = JSON.parse(gunzipSync(sent[0].Body).toString());
    expect(dump.counts.kits).toBeGreaterThan(0);
    expect(dump.tables.kits.some((k: { slug: string }) => k.slug === "bk")).toBe(true);
    expect(Object.keys(dump.tables).length).toBeGreaterThan(60);
  });
});
