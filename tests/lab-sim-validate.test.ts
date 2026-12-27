import { describe, expect, it } from "vitest";
import { validateLab } from "@/lib/lab-sim";
import { labSpec } from "@/lib/lab-studio/spec";
import { aq, gas, lab, solid } from "./helpers/lab";

type Args = Parameters<typeof lab>;
const codes = (o: Args[0], extra: Args[1] = {}, level?: string) => validateLab(lab(o, extra)).filter((i) => !level || i.level === level).map((i) => i.code);
const pour = (from: string, to: string, atLeast = 1) => ({ id: "s1", say: "Pour", done: { when: "transferred", from, to, atLeast } });

describe("dangerous combinations", () => {
  const pairs: [string, unknown, unknown][] = [
    ["bleach-acid", aq("NaClO", 50, 0.5), aq("HCl", 50, 0.5)],
    ["bleach-ammonia", aq("NaClO", 50, 0.5), aq("NH3", 50, 0.5)],
    ["cyanide-acid", aq("NaCN", 50, 0.1), aq("HCl", 50, 0.5)],
    ["sulfide-acid", aq("Na2S", 50, 0.1), aq("HCl", 50, 0.5)],
    ["peroxide-organic", aq("H2O2", 50, 0.9), { sp: "CH3COCH3", phase: "l", qty: 20, unit: "mL" }],
    ["alkali-water", solid("Na", 1), aq("H2O", 100)],
    ["oxidizer-fuel", solid("KMnO4", 5), solid("S", 5)],
  ];
  it.each(pairs)("%s: error together, error when a step mixes them, warning when only on the bench", (code, a, b) => {
    expect(codes([["b", "beaker", [a, b]]], {}, "error")).toContain(code);
    expect(codes([["a", "beaker", [a]], ["b", "beaker", [b]]], { steps: [pour("a", "b")] }, "error")).toContain(code);
    expect(codes([["a", "beaker", [a]], ["b", "beaker", [b]]], {}, "warning")).toContain(code);
  });
  it("water into strong acid, but not acid into water", () => {
    const o: Args[0] = [["w", "beaker", [aq("H2O", 50)]], ["a", "beaker", [aq("H2SO4", 50, 12)]]];
    expect(codes(o, { steps: [pour("w", "a")] }, "error")).toContain("water-into-acid");
    expect(codes(o, { steps: [pour("a", "w")] })).not.toContain("water-into-acid");
  });
  it("fuel over or near a flame", () => {
    const fuel = { sp: "C2H5OH", phase: "l", qty: 50, unit: "mL" };
    expect(codes([["b", "beaker", [fuel]], ["f", "burner", [], { target: "b" }]], {}, "error")).toContain("flame-on-fuel");
    expect(codes([["b", "beaker", [fuel]], ["f", "burner"]], {}, "warning")).toContain("fuel-near-flame");
  });
  it("a closed container that makes gas or is heated", () => {
    expect(codes([["f", "flask", [aq("HCl", 50, 1), solid("CaCO3", 2)], { sealed: true }]], { libraryReactions: ["carbonate_acid"] }, "error")).toContain("overpressure");
    expect(codes([["f", "flask", [aq("H2O", 50)], { sealed: true }], ["h", "burner", [], { target: "f", config: { on: true, power: 300 } }]], { steps: [{ id: "a", say: "Wait", done: { when: "time", atLeast: 600 } }] }, "error")).toContain("overpressure");
    expect(codes([["f", "flask", [aq("HCl", 50, 1), solid("CaCO3", 0.1)]]], { libraryReactions: ["carbonate_acid"] })).not.toContain("overpressure");
  });
  it("toxic gas products", () => expect(codes([["b", "beaker", [aq("NaClO", 50, 0.5), aq("NaCl", 50, 0.5), aq("HCl", 50, 0.5)]]], { libraryReactions: ["bleach_acid"] })).toEqual(expect.arrayContaining(["makes-Cl2", "toxic-gas-Cl2"])));
  it("leaves salt water alone", () => expect(validateLab(lab([["a", "beaker", [aq("NaCl", 50, 0.5)]], ["b", "beaker", [aq("H2O", 50)]]])).filter((i) => i.area === "hazard")).toEqual([]));
});

describe("impossible conditions", () => {
  const cases: [string, Args[0], Args[1]?][] = [
    ["over-capacity", [["b", "small_beaker", [aq("H2O", 200)]]]],
    ["above-boiling", [["b", "beaker", [aq("H2O", 50)], { tempC: 130 }]]],
    ["below-freezing", [["b", "beaker", [aq("H2O", 50)], { tempC: -30 }]]],
    ["below-absolute-zero", [["b", "beaker"]], { params: [{ id: "t", label: "T", kind: "slider", min: -400, max: 20, value: 10, bind: { to: "ambient", field: "tempC" } }] }],
    ["impossible-phase", [["b", "beaker", [{ sp: "NaCl", phase: "l", qty: 5, unit: "g" }]]]],
    ["over-solubility", [["b", "beaker", [aq("NaCl", 50, 9)]]]],
    ["over-solubility", [["b", "beaker", [aq("AgCl", 50, 0.1)]]]],
    ["gas-escapes", [["b", "flask", [gas("O2", 0.01)]]]],
    ["wrong-phase", [["b", "powder_jar", [aq("HCl", 50, 1)]]]],
    ["missing-target", [["t", "thermometer", [], { target: "nope" }]]],
    ["bad-target", [["s", "stopwatch"], ["t", "thermometer", [], { target: "s" }]]],
    ["unknown-kind", [["b", "cauldron"]]],
    ["unknown-species", [["b", "beaker", [aq("Unobtainium", 5, 1)]]]],
    ["duplicate-id", [["b", "beaker"], ["b", "beaker"]]],
    ["setting-range", [["b", "beaker", [], { config: { pour: 9999 } }]]],
    ["unknown-reaction", [["b", "beaker"]], { libraryReactions: ["nope"] }],
    ["dangling-param", [["b", "beaker"]], { params: [{ id: "p", label: "P", kind: "slider", min: 0, max: 1, value: 0, bind: { to: "content", id: "b", index: 3, field: "M" } }] }],
    ["missing-instrument", [["b", "beaker"]], { displays: [{ id: "d", kind: "graph", title: "G", x: { q: "time" }, y: [{ of: { q: "instrument", id: "b" }, label: "y" }] }] }],
    ["missing-half-cell", [["a", "half_cell"], ["v", "voltmeter", [], { target: "a" }]]],
    ["unreachable-step", [["a", "beaker", [aq("H2O", 10)]], ["b", "beaker"]], { steps: [pour("a", "b", 50)] }],
    ["unreachable-step", [["b", "beaker"]], { params: [{ id: "p", label: "P", kind: "slider", min: 0, max: 10, value: 0, bind: { to: "clock" } }], steps: [{ id: "s1", say: "x", done: { when: "param", id: "p", op: ">", value: 20 } }] }],
    ["unreachable-step", [["b", "beaker"]], { steps: [{ id: "s1", say: "x", done: { when: "rows", id: "none", atLeast: 1 } }] }],
    ["dangling-question", [["b", "beaker"]], { steps: [{ id: "s1", say: "x", done: { when: "answered", id: "none" } }] }],
  ];
  it.each(cases)("%s", (code, objects, extra) => expect(codes(objects, extra, "error")).toContain(code));
});

describe("science that contradicts itself", () => {
  const rx = (r: object) => ({ reactions: [{ id: "r", label: "Mine", type: "complete", ...r }] });
  const t = (s: string) => s.split(" + ").map((x) => { const [n, sp] = x.split(" "); return { n: Number(n), sp }; });
  it("unbalanced atoms and charge", () => {
    const bad = validateLab(lab([["b", "beaker"]], rx({ reactants: t("1 Mg + 1 H_p"), products: t("1 Mg_2p + 1 H2") }))).find((i) => i.code === "unbalanced")!;
    expect(bad).toMatchObject({ level: "error", where: { reaction: "r" } });
    expect(bad.message).toMatch(/H \(1 left, 2 right\)/);
    expect(codes([["b", "beaker"]], rx({ reactants: t("1 Zn + 1 Ag_p"), products: t("1 Zn_2p + 1 Ag") }), "error")).toContain("unbalanced");
  });
  it("ΔH and K that don't fit the data", () => {
    const burn = { reactants: t("1 CH4 + 2 O2"), products: t("1 CO2 + 2 H2O") };
    expect(codes([["b", "beaker"]], rx({ ...burn, dH: 890 }), "error")).toContain("dH-mismatch");
    expect(codes([["b", "beaker"]], rx({ ...burn, dH: -890 }))).not.toContain("dH-mismatch");
    expect(codes([["b", "beaker"]], rx({ type: "equilibrium", K: 1e6, reactants: t("1 AgCl"), products: t("1 Ag_p + 1 Cl_m") }))).toContain("K-mismatch");
  });
  it("missing K or k, and wrong units", () => {
    const r = { reactants: t("2 NO2"), products: t("1 N2O4") };
    expect(codes([["b", "beaker"]], rx({ ...r, type: "equilibrium" }), "error")).toContain("no-K");
    expect(codes([["b", "beaker"]], rx({ ...r, type: "kinetic" }), "error")).toContain("no-k");
    expect(codes([["b", "beaker"]], rx({ ...r, type: "kinetic", k: 1, Ea: 50000 }), "error")).toContain("ea-units");
    expect(codes([["b", "beaker"]], { species: [{ id: "X", name: "X", formula: "NaCl", phase: "s", cp: 50 }] }, "error")).toContain("cp-units");
  });
});

describe("teaching gaps", () => {
  it("goals, standards, safety and questions", () => {
    const q = (options: object[]) => ({ id: "q", kind: "choice", ask: "Why?", options });
    expect(codes([["b", "beaker", [aq("HCl", 50, 0.5)]]])).toEqual(expect.arrayContaining(["no-goals", "no-standards", "no-safety", "no-steps"]));
    expect(codes([["b", "beaker"]], { questions: [q([{ text: "a", ok: false }, { text: "b", ok: false }])] }, "error")).toContain("no-right-answer");
    expect(codes([["b", "beaker"]], { questions: [q([{ text: "a", ok: true }, { text: "b", ok: true }])] }, "error")).toContain("many-right-answers");
  });
  it("code labs say that their chemistry isn't checked", () => {
    const spec = labSpec.parse({ v: 1, mode: "code", title: "Code", code: "Pondera.lab({})" });
    expect(validateLab(spec).map((i) => i.code)).toContain("code-mode");
    expect(validateLab({ ...spec, code: "" }).some((i) => i.level === "error")).toBe(true);
  });
});

it("writes messages in plain US English without dashes or exclamation marks", () => {
  const specs = [lab([["b", "flask", [aq("NaClO", 300, 0.5), aq("HCl", 50, 14), solid("Na", 2)], { sealed: true, tempC: 150 }], ["t", "thermometer"]], { libraryReactions: ["bleach_acid"], params: [{ id: "p", label: "P", kind: "choice", value: 0, bind: { to: "reaction", id: "q", field: "K" } }] })];
  for (const s of specs) for (const i of validateLab(s)) expect(i.message).not.toMatch(/—|!|modelled|colour|undefined|NaN/);
});
