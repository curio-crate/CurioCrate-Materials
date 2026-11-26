import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

const sent: unknown[] = [];
vi.mock("@aws-sdk/client-s3", () => ({
  PutObjectCommand: class {
    constructor(public input: unknown) {}
  },
  S3Client: class {
    async send(cmd: { input: unknown }) {
      sent.push(cmd.input);
    }
  },
}));

function sqlFor(pg: PGlite) {
  const run = async (text: string, params: unknown[] = []) => {
    // Like production's drizzle-configured postgres-js: arrays, objects and dates can't be sent as-is.
    if (params.some((v) => v !== null && typeof v === "object")) throw new TypeError("raw object/array/date parameter");
    const r = await pg.query(text, params);
    return Object.assign(r.rows, { count: r.affectedRows ?? r.rows.length });
  };
  const sql = ((strings: TemplateStringsArray, ...vals: unknown[]) => run(strings.reduce((a, s, i) => a + `$${i}` + s), vals)) as unknown as import("postgres").Sql;
  Object.assign(sql, { unsafe: run, json: (v: unknown) => JSON.stringify(v) });
  return sql;
}

describe("one-time content sync", () => {
  it("updates existing Luminol lessons once, after a backup, and leaves ids alone", async () => {
    Object.assign(process.env, { S3_BUCKET: "b", S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s" });
    const pg = new PGlite();
    await migrate(drizzle(pg), { migrationsFolder: path.join(process.cwd(), "drizzle") });
    const [{ id: kitId }] = (await pg.query<{ id: string }>(`insert into kits (slug, name, short_name, code, grade_band, grade_min, grade_max, tagline, description, status) values ('luminol', 'L', 'L', 'LMN', 'x', 6, 8, 't', 'd', 'available') returning id`)).rows;
    const [{ id }] = (await pg.query<{ id: string }>(`insert into content_items (kit_id, slug, type, title, summary, required_tier, body) values ($1, 'luminol-a3-find-your-limit', 'instructions', 'A.3 Find your limit', 'old', 'kit_owner', '[]') returning id`, [kitId])).rows;
    const { runContentSyncs } = await import("../scripts/content-sync.mjs");
    await runContentSyncs(sqlFor(pg));
    const after = (await pg.query<{ id: string; title: string; required_tier: string }>(`select id, title, required_tier from content_items where slug = 'luminol-a3-find-your-limit'`)).rows[0];
    expect(after).toEqual({ id, title: "A.3 Screen the six wells", required_tier: "kit_owner" });
    expect(sent).toHaveLength(1);
    await pg.query(`update content_items set title = 'edited in Studio' where id = $1`, [id]);
    await runContentSyncs(sqlFor(pg));
    expect((await pg.query<{ title: string }>(`select title from content_items where id = $1`, [id])).rows[0].title).toBe("edited in Studio");
    expect(sent).toHaveLength(1);
  });
});
