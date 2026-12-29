import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { ensureSeeded } from "@/db/seed";
import type { DB } from "@/db";

const sent: { Body: Buffer }[] = [];
vi.mock("@aws-sdk/client-s3", () => ({
  PutObjectCommand: class {
    constructor(public input: { Body: Buffer }) {}
  },
  S3Client: class {
    async send(cmd: { input: { Body: Buffer } }) {
      sent.push(cmd.input);
    }
  },
}));

function sqlFor(pg: PGlite) {
  const run = async (text: string, params: unknown[] = []) => {
    const r = await pg.query(text, params);
    return r.rows;
  };
  const sql = ((s: TemplateStringsArray, ...v: unknown[]) => run(s.reduce((a, x, i) => a + `$${i}` + x), v)) as unknown as import("postgres").Sql;
  Object.assign(sql, { unsafe: run });
  return sql;
}

describe("backup and restore (tested once, as the brief asks)", () => {
  it("restores a full backup into an empty database, row for row, and refuses a non-empty one", async () => {
    Object.assign(process.env, { S3_BUCKET: "b", S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s" });
    const folder = path.join(process.cwd(), "drizzle");
    const source = new PGlite();
    await migrate(drizzle(source), { migrationsFolder: folder });
    await ensureSeeded(drizzle(source) as unknown as DB);
    await source.query(`insert into organizations (name, join_code) values ('Restore Middle School', 'RESTOR')`);
    const { backupBeforeMigrating } = await import("../scripts/db-backup.mjs");
    await backupBeforeMigrating(sqlFor(source), { force: "restore-test" });
    const dump = JSON.parse(gunzipSync(sent[0].Body).toString());
    const target = new PGlite();
    await migrate(drizzle(target), { migrationsFolder: folder });
    const { restoreInto } = await import("../scripts/db-restore.mjs");
    await restoreInto(sqlFor(target), dump);
    for (const [t, c] of Object.entries(dump.counts as Record<string, number>)) {
      const [{ n: got }] = (await target.query<{ n: number }>(`select count(*)::int as n from "${t}"`)).rows;
      expect([t, got >= c]).toEqual([t, true]);
    }
    for (const t of ["kits", "content_items", "entities", "programs", "skus", "organizations"]) {
      const [{ n: got }] = (await target.query<{ n: number }>(`select count(*)::int as n from "${t}"`)).rows;
      expect([t, got]).toEqual([t, dump.counts[t]]);
    }
    await expect(restoreInto(sqlFor(target), dump)).rejects.toThrow(/not empty/);
  });
});
