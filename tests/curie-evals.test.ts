import { beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { programs } from "@/db/schema";
import { createClass } from "@/lib/classes";
import { addSchoolToProgram } from "@/lib/pilot";
import { CASES, runCase } from "../evals/curie/run";
import { freshDb } from "./helpers/db";
import { makeTeacher } from "./helpers/factory";

vi.mock("server-only", () => ({}));

// The Curie eval set (evals/curie/cases.json) against the local stand-in: tool choice, action cards, refusals.
// Run it against the live model before each release: npx tsx --conditions=react-server scripts/curie-evals.mts
describe("Curie evals (local stand-in)", () => {
  let me: Parameters<typeof runCase>[0];
  beforeAll(async () => {
    await freshDb();
    const d = await db();
    const t = await makeTeacher();
    const [p] = await d.select().from(programs);
    await addSchoolToProgram({ adminId: null, email: "staff@curiocrate.test" }, p.id, t.orgId!);
    const ids = [];
    for (const n of ["Period 1", "Period 2", "Period 3", "Period 4"]) ids.push((await createClass(t.id, t.orgId!, n)).id);
    me = { teacherId: t.id, orgId: t.orgId!, name: t.name, isAdmin: true, currentClassId: ids[0] };
  });

  it("has at least 30 cases, refusals included", () => {
    expect(CASES.length).toBeGreaterThanOrEqual(30);
    expect(CASES.filter((c) => c.refuse).length).toBeGreaterThanOrEqual(5);
  });

  for (const c of CASES)
    it(c.id, async () => {
      const r = await runCase(me, c, { forceLocal: true });
      expect(r.fails, `${c.message}\n→ ${r.text}`).toEqual([]);
    });
});
