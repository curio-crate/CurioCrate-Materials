import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// /demo must stay under the 170 KB JavaScript budget (PLAN.md §6). The full case (its tasks, pages, forms, Curie)
// lives behind luminol/full.ts, which only the full lab imports. These files are on the demo's path and must not
// import it, statically, themselves.
const DEMO_PATH = ["src/app/(site)/demo/DemoLab.tsx", "src/components/labs/luminol/Experience.tsx", "src/components/labs/luminol/Stage.tsx", "src/components/labs/luminol/case.ts"];
const FULL_ONLY = /from\s+"(\.\/|@\/components\/labs\/luminol\/)(full|case-tasks|Forms|Pages|sound)"|^import\s+"(\.\/|@\/components\/labs\/luminol\/)(full|case-tasks)"|@\/components\/curie\/CurieChat"/m;

describe("the demo's weight", () => {
  it("doesn't statically import the full case", () => {
    for (const f of DEMO_PATH) {
      const code = readFileSync(f, "utf8").replace(/import\s+type\s[\s\S]*?;/g, ""); // type-only imports ship no code
      expect(code, f).not.toMatch(FULL_ONLY);
    }
  });
  it("the full lab does load it up front", () => {
    expect(readFileSync("src/app/(site)/labs/[slug]/LabRunner.tsx", "utf8")).toMatch(/import "@\/components\/labs\/luminol\/full"/);
  });
});
