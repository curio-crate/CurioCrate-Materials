import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createSim, validateLab } from "@/lib/lab-sim";
import { parseSpec, type LabSpec } from "@/lib/lab-studio/spec";
import { loadTemplate, TEMPLATES } from "@/lib/lab-studio/template-source";
import { bundle, OUT } from "../scripts/labs/build-engine.mjs";

const spec = async (id: string): Promise<LabSpec> => {
  const p = parseSpec(await loadTemplate(id));
  if (!p.ok) throw new Error(p.problems.join("; "));
  return p.spec;
};
const num = (r: { ok: boolean; value?: number; reason?: string }) => {
  if (!r.ok) throw new Error(r.reason);
  return r.value!;
};

describe("starting points", () => {
  it("every template opens and passes the checks that block submitting", async () => {
    expect(TEMPLATES).toHaveLength(21);
    for (const t of TEMPLATES) expect([t.id, validateLab(await spec(t.id)).filter((i) => i.level === "error")]).toEqual([t.id, []]);
  });
});

describe("chemistry checked by hand", () => {
  it("25 mL of 0.100 M HCl: pH 1.00 at the start, near 7 at 25 mL of base, basic after it", async () => {
    const sim = createSim(await spec("titration"));
    expect(num(sim.read("meter"))).toBeCloseTo(1, 1);
    sim.transfer("burette", "flask", 20);
    expect(num(sim.read("meter"))).toBeCloseTo(-Math.log10(0.0005 / 0.045), 1); // 0.5 mmol acid left in 45 mL
    sim.transfer("burette", "flask", 5);
    expect(Math.abs(num(sim.read("meter")) - 7)).toBeLessThan(0.3);
    sim.transfer("burette", "flask", 5);
    expect(num(sim.read("meter"))).toBeCloseTo(14.1 + Math.log10(0.0005 / 0.055), 1); // pKw is 14.1 at the 22 °C of this lab
    expect(num(sim.read("added"))).toBeCloseTo(30, 1);
  });
  it("50 mL of 1 M acid and base warm by about 6.5 °C (0.050 mol x 56 kJ/mol)", async () => {
    const sim = createSim(await spec("calorimetry"));
    const before = num(sim.read("therm"));
    sim.transfer("base", "cup", 50);
    for (let i = 0; i < 20; i++) sim.step(0.1);
    const rise = num(sim.read("therm")) - before;
    expect(rise).toBeGreaterThan(5.8);
    expect(rise).toBeLessThan(7);
  });
});

it("sim.js in the frame is built from the current simulation", async () => {
  expect(readFileSync(OUT, "utf8")).toBe(await bundle());
});
