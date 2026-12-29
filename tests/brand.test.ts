import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contentBySlug } from "@/content/lessons";
import { POSITIVE_WELLS, WELL_SPOTS } from "@/components/labs/luminol/case";

// Renaming the product is one change: src/config/brand.ts (or the BRAND_* env vars). Nothing else may type the name.
const ALLOWED = [/CurioCrateAdmin/, /CuriocrateStudioLinkPreview/];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|mts)$/.test(f) ? [p] : [];
  });
}
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");

describe("brand", () => {
  it("is named only in src/config/brand.ts", () => {
    const hits = files("src")
      .filter((p) => !p.endsWith(join("config", "brand.ts")))
      .flatMap((p) =>
        stripComments(readFileSync(p, "utf8"))
          .split("\n")
          .filter((l) => /Curio[cC]rate(?![a-z.])/.test(l) && !ALLOWED.some((a) => a.test(l)))
          .map((l) => `${p}: ${l.trim().slice(0, 100)}`),
      );
    expect(hits).toEqual([]);
  });
});

describe("the unit's screen (answer key)", () => {
  it("matches the lab: same six spots from p. 19, wells 1-3 glow", () => {
    const key = contentBySlug("luminol-unit-screen")!;
    const table = key.body!.find((b) => b.type === "table") as { rows: string[][] };
    expect(table.rows.map((r) => r[1])).toEqual(WELL_SPOTS.map((w) => w.place));
    expect(table.rows.filter((r) => r[2] === "Glowed").map((r) => Number(r[0]))).toEqual(POSITIVE_WELLS);
  });
});
