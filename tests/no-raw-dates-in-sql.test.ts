import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The live site talks to Postgres through postgres-js, where drizzle turns off date serialization, so a JS Date
// passed straight into a sql`` template crashes the page ("argument must be of type string ... Received an instance
// of Date"). The local and test database (PGlite) accepts it, so only this scan catches it. Use gte()/lt()/etc. with
// the column, which converts the date, or pass date.toISOString().
const DATE_NAME = /\$\{[^}]*\b(since|until|cutoff|before|after|new Date\([^)]*\))\s*\}/;

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p) : /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe("sql templates", () => {
  it("never interpolate a raw Date", () => {
    const bad: string[] = [];
    for (const f of files(path.join(process.cwd(), "src"))) {
      const src = fs.readFileSync(f, "utf8");
      for (const m of src.matchAll(/sql`[^`]*`/g)) if (DATE_NAME.test(m[0])) bad.push(`${path.relative(process.cwd(), f)}: ${m[0].slice(0, 120)}`);
    }
    expect(bad).toEqual([]);
  });
});
