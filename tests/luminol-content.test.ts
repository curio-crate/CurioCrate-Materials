import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The Luminol kit is the 6-well screen with a copper control (Field Manual, Case LMN-2026). Nothing anywhere may still
// describe the old dilution experiment or the old museum (brief §5.2).
const OLD = /dilution|1 in 1,000|detection limit|limit of detection|Vial [1-6]|Cerritos|gem gallery|waste container|waste beaker|Find your limit|how faint can a glow/i;
const ROOTS = ["src/content", "src/db", "src/components", "src/app", "src/lib", "scripts"];

function files(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p) : /\.(tsx?|mts|mjs|json|css)$/.test(e.name) ? [p] : [];
  });
}

describe("Luminol content", () => {
  it("never describes the old dilution lab", () => {
    const hits: string[] = [];
    // The chemistry labs' own code (chem-01 to 18) is copied as it is, and one of them really is about dilution.
    for (const f of ROOTS.flatMap((r) => files(path.join(process.cwd(), r))).filter((p) => !/templates[\\/]chem-\d+\.json$/.test(p)))
      fs.readFileSync(f, "utf8")
        .split("\n")
        .forEach((line, i) => OLD.test(line) && hits.push(`${path.relative(process.cwd(), f)}:${i + 1}: ${line.trim().slice(0, 100)}`));
    expect(hits).toEqual([]);
  });
});
