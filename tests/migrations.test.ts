import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import path from "node:path";
import { describe, expect, it } from "vitest";

const folder = path.join(process.cwd(), "drizzle");

describe("database migrations", () => {
  it("re-run cleanly over a database that already has their tables but no journal entry for them", async () => {
    // What production looked like: preview deploys had created the workspace tables from earlier drafts, so the
    // journal didn't list 0009-0012 and the next deploy tried to create "assets" again and failed.
    const client = new PGlite();
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: folder });
    const before = await client.query<{ n: number }>(`select count(*)::int as n from drizzle.__drizzle_migrations`);
    await client.exec(`delete from drizzle.__drizzle_migrations where created_at >= 1794899157068`);
    await expect(migrate(db, { migrationsFolder: folder })).resolves.not.toThrow();
    const after = await client.query<{ n: number }>(`select count(*)::int as n from drizzle.__drizzle_migrations`);
    expect(after.rows[0].n).toBe(before.rows[0].n);
    const assets = await client.query(`select 1 from information_schema.tables where table_name = 'assets'`);
    expect(assets.rows.length).toBe(1);
    await client.close();
  });

  it("re-running doesn't reset kit stages that were changed since", async () => {
    const client = new PGlite();
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: folder });
    await client.exec(`insert into kits (slug, name, short_name, code, grade_band, grade_min, grade_max, tagline, description, status, stage) values ('t', 'T', 'T', 'TST', 'x', 1, 2, 't', 'd', 'available', 'design')`);
    await client.exec(`delete from drizzle.__drizzle_migrations where created_at >= 1794899157068`);
    await migrate(db, { migrationsFolder: folder });
    const r = await client.query<{ stage: string }>(`select stage from kits where slug = 't'`);
    expect(r.rows[0].stage).toBe("design");
    await client.close();
  });
});
