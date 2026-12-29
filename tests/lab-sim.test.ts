import { describe, expect, it } from "vitest";
import { APPARATUS, REACTIONS, SPECIES, balanceCheck, createSim, entropyOfReaction, heatOfReaction, limitsOf, parseFormula, type Sim } from "@/lib/lab-sim";
import { aq, gas, lab, run, solid, value } from "./helpers/lab";

// Every number here can be checked by hand; the working is in the comments. Constants: R = 8.314 J/(mol K)
// = 0.082057 L atm/(mol K), F = 96485 C/mol. Data: CRC Handbook of Chemistry and Physics, 97th ed.

const FINE = { dp: 5 };
const pH = (contents: unknown[], more = {}) => {
  const s = createSim(lab([["b", "beaker", contents, more], ["m", "ph_meter", [], { target: "b", config: FINE }]], { ambient: { tempC: 25 } }));
  return value(s, "m");
};
const amount = (s: Sim, id: string, sp: string) => s.vessel(id)!.species.find((x) => x.sp === sp)?.mol ?? 0;

describe("library data", () => {
  it("has enough substances, each with a formula that matches its mass and charge", () => {
    expect(Object.keys(SPECIES).length).toBeGreaterThanOrEqual(120);
    for (const [id, s] of Object.entries(SPECIES)) {
      const f = parseFormula(s.formula);
      expect(id).toMatch(/^[a-zA-Z][\w-]{0,39}$/);
      expect(s.id).toBe(id);
      expect(f, id).not.toBeNull();
      expect(f!.charge, id).toBe(s.charge);
      expect(Math.abs(f!.molarMass - s.molarMass), id).toBeLessThan(0.02);
    }
  });
  it("balances every reaction for atoms and charge", () => {
    for (const r of Object.values(REACTIONS)) expect(balanceCheck(r, SPECIES).balanced, r.id).toBe(true);
  });
  it("agrees with itself on heats and equilibrium constants", () => {
    for (const r of Object.values(REACTIONS)) {
      const h = heatOfReaction(r, SPECIES), s = entropyOfReaction(r, SPECIES);
      if (h !== null && r.dH !== undefined) expect(Math.abs(h - r.dH), r.id).toBeLessThan(Math.max(3, Math.abs(h) * 0.1));
      if (h !== null && s !== null && r.K) expect(Math.abs(-(h * 1000 - 298.15 * s) / (8.314 * 298.15) - Math.log(r.K)), r.id).toBeLessThan(2.4);
    }
  });
  it("gives known heats: burning methane and making water", () => {
    expect(heatOfReaction(REACTIONS.burn_CH4, SPECIES)).toBeCloseTo(-890.5, 0); // CRC: −890.8 kJ/mol
    expect(heatOfReaction(REACTIONS.neutralization, SPECIES)).toBeCloseTo(-55.8, 0);
  });
  it("reads formulas with brackets, dots and charges", () => {
    expect(parseFormula("Al2(SO4)3")!.molarMass).toBeCloseTo(342.15, 1);
    expect(parseFormula("CuSO4·5H2O")!.elements).toEqual({ Cu: 1, S: 1, O: 9, H: 10 });
    expect(parseFormula("MnO4^-")!.charge).toBe(-1);
    expect(parseFormula("Xx2")).toBeNull();
  });
  it("lists a default inside every setting's own range", () => {
    for (const a of Object.values(APPARATUS)) for (const c of a.config) {
      if (c.type === "number") { expect(c.default as number, `${a.id}.${c.key}`).toBeGreaterThanOrEqual(c.min!); expect(c.default as number).toBeLessThanOrEqual(c.max!); }
      if (c.type === "choice") expect(c.options!.map((o) => o.value), `${a.id}.${c.key}`).toContain(c.default);
    }
  });
});

describe("pH", () => {
  it("strong acid and base", () => {
    expect(pH([aq("HCl", 100, 0.1)])).toBeCloseTo(1, 3); // −log 0.1
    expect(pH([aq("NaOH", 100, 0.01)])).toBeCloseTo(12, 1); // pOH 2
    expect(pH([aq("H2O", 100)])).toBeCloseTo(7, 1);
    expect(pH([aq("HCl", 100, 1e-8)])).toBeCloseTo(6.98, 1); // water's own ions matter here
  });
  it("weak acid and weak base", () => {
    // 0.1 mol/L acetic acid, Ka 1.75e-5: x² / (0.1 − x) = Ka → x = 1.31e-3 → 2.88
    expect(pH([aq("CH3COOH", 100, 0.1)])).toBeCloseTo(2.88, 2);
    // 0.1 mol/L ammonia, pKa(NH4+) 9.25: Kb = 1.76e-5 → pOH 2.88 → 11.12
    expect(pH([aq("NH3", 100, 0.1)])).toBeCloseTo(11.12, 1);
  });
  it("buffer follows Henderson-Hasselbalch", () => {
    // 0.10 mol/L acid and 0.20 mol/L salt: 4.756 + log 2 = 5.06
    expect(pH([aq("CH3COOH", 50, 0.2), aq("CH3COONa", 50, 0.4)])).toBeCloseTo(4.756 + Math.log10(2), 1);
  });
  it("polyprotic acid", () => {
    // 0.1 mol/L H3PO4, Ka1 7.1e-3: x² / (0.1 − x) → x = 0.0233 → 1.63
    expect(pH([aq("H3PO4", 100, 0.1)])).toBeCloseTo(1.63, 1);
    // NaHCO3 sits near (pKa1 + pKa2)/2 = (6.35 + 10.33)/2 = 8.34
    expect(pH([aq("NaHCO3", 100, 0.1)])).toBeCloseTo(8.34, 1);
  });
  it("pure water is less than 7 when hot, because Kw grows", () => {
    expect(pH([aq("H2O", 100)], { tempC: 60 })).toBeCloseTo(6.51, 1); // CRC pKw(60 °C) = 13.02
  });
  it("titration curve of 25 mL 0.1 M acetic acid with 0.1 M NaOH", () => {
    const s = createSim(lab([["f", "flask", [aq("CH3COOH", 25, 0.1)]], ["n", "burette", [aq("NaOH", 50, 0.1)], { target: "f" }], ["m", "ph_meter", [], { target: "f", config: FINE }]], { ambient: { tempC: 25 } }));
    const at = (ml: number) => { const given = 50 - s.vessel("n")!.volumeMl; if (ml > given) s.transfer("n", "f", ml - given); return value(s, "m"); };
    expect(at(0)).toBeCloseTo(2.88, 2);
    expect(at(12.5)).toBeCloseTo(4.76, 1); // half way: pH = pKa
    // equivalence: 0.05 mol/L acetate, Kb 5.71e-10 → [OH−] 5.35e-6 → 8.73
    expect(at(25)).toBeCloseTo(8.73, 1);
    // 5 mL extra base in 55 mL: 9.09e-3 mol/L OH− → 11.96
    expect(at(30)).toBeCloseTo(11.96, 1);
  });
});

describe("solids, gases and limiting reactants", () => {
  it("precipitates silver chloride down to its Ksp", () => {
    // 50 mL 0.1 M AgNO3 + 50 mL 0.2 M NaCl: 5 mmol AgCl = 0.717 g; left over Cl− 0.05 M, Ag+ = 1.77e-10/0.05 = 3.5e-9
    const s = createSim(lab([["a", "beaker", [aq("AgNO3", 50, 0.1)]], ["b", "beaker", [aq("NaCl", 50, 0.2)]]], { libraryReactions: ["ppt_AgCl"], ambient: { tempC: 25 } }));
    s.transfer("a", "b", 50); run(s, 30);
    const v = s.vessel("b")!;
    expect(v.precipitate!.sp).toBe("AgCl");
    expect(v.precipitate!.g).toBeCloseTo(0.7166, 2);
    const ag = v.species.find((x) => x.sp === "Ag_p")!.conc!, cl = v.species.find((x) => x.sp === "Cl_m")!.conc!;
    // Forming 5 mmol of AgCl warms it by about 0.7 °C, and ΔH = 65.5 kJ/mol makes Ksp 6% larger at that temperature
    const warm = Math.exp((65500 / 8.314) * (1 / 298.15 - 1 / (v.tempC + 273.15)));
    expect((ag * cl) / (1.77e-10 * warm)).toBeCloseTo(1, 2);
  });
  it("dissolves a solid only up to its Ksp", () => {
    // CaF2, Ksp 3.45e-11: s = (Ksp/4)^(1/3) = 2.05e-4 mol/L (F− takes up almost no H+ at this pH)
    const s = createSim(lab([["b", "beaker", [aq("H2O", 200), solid("CaF2", 1)]]], { libraryReactions: ["ppt_CaF2"], ambient: { tempC: 25 } }));
    run(s, 120);
    expect(s.vessel("b")!.species.find((x) => x.sp === "Ca_2p")!.conc! / 2.05e-4).toBeCloseTo(1, 1);
  });
  it("makes gas from the limiting reactant and collects it", () => {
    // 0.0608 g Mg (2.50 mmol) in excess acid → 2.50 mmol H2. At 22 °C, 1 atm: nRT/P = 60.5 mL dry; wet flask gas pushes
    // out a little more because water vapor (0.026 atm) shares the pressure: 60.5 / (1 − 0.026) = 62.2 mL.
    const s = createSim(lab([["f", "flask", [aq("HCl", 50, 0.5)]], ["mg", "weigh_boat", [solid("Mg", 0.0608)]], ["g", "gas_syringe", [], { target: "f" }], ["r", "gas_readout", [], { target: "g" }], ["h", "gas_readout", [], { target: "f", config: { gas: "H2" } }]], { libraryReactions: ["Mg_acid"] }));
    expect(s.transfer("mg", "f", 1).ok).toBe(true);
    run(s, 60);
    expect(amount(s, "f", "Mg")).toBeLessThan(1e-9);
    expect(value(s, "h")).toBeCloseTo(60.6, 0);
    expect(value(s, "r")).toBeGreaterThan(64); // still warm from the reaction, so the air in the flask has expanded too
    run(s, 9000, 20);
    expect(value(s, "r")).toBeCloseTo(62.2, 0);
  });
  it("stops when the acid runs out instead", () => {
    // 0.243 g Mg (10 mmol) with 10 mmol HCl → 5 mmol H2 and 5 mmol Mg left
    const s = createSim(lab([["f", "flask", [aq("HCl", 20, 0.5), solid("Mg", 0.24305)]]], { libraryReactions: ["Mg_acid"] }));
    run(s, 60);
    expect(amount(s, "f", "Mg")).toBeCloseTo(0.005, 4);
  });
  it("heats gas in a sealed rigid container by the ideal gas law", () => {
    // 0.0400 mol in 1.000 L: 0.96 atm at 293.15 K ... P = nRT/V = 0.04 × 0.082057 × 373.15 = 1.2248 atm at 100 °C
    const s = createSim(lab([["v", "rigid_vessel", [gas("N2", 0.04)], { tempC: 20 }], ["p", "pressure_gauge", [], { target: "v", config: FINE }]], { params: [{ id: "t", label: "T", kind: "slider", min: 0, max: 200, value: 20, bind: { to: "object", id: "v", field: "tempC" } }] }));
    expect(value(s, "p")).toBeCloseTo(0.04 * 0.082057 * 293.15, 3);
    s.setParam("t", 100); run(s, 2);
    expect(value(s, "p")).toBeCloseTo(1.2248, 3);
  });
  it("follows Boyle's law in a syringe held at a set volume", () => {
    const s = createSim(lab([["y", "gas_syringe", [gas("N2", 50, "mL")]], ["p", "pressure_gauge", [], { target: "y", config: FINE }]], { params: [{ id: "v", label: "V", kind: "slider", min: 10, max: 100, value: 50, bind: { to: "object", id: "y", field: "volumeMl" } }] }));
    expect(value(s, "p")).toBeCloseTo(1, 3);
    s.setParam("v", 25); run(s, 1);
    expect(value(s, "p")).toBeCloseTo(2, 3);
  });
});

describe("heat", () => {
  it("coffee-cup neutralization", () => {
    // 50 mL each of 1.0 M HCl and NaOH: 0.050 mol × 55.8 kJ = 2790 J. 99.7 g water × 4.18 + cup 10 = 427 J/°C → 6.5 °C
    const s = createSim(lab([["c", "foam_cup", [aq("HCl", 50, 1)], { config: { leak: 0 } }], ["b", "beaker", [aq("NaOH", 50, 1)]], ["t", "thermometer", [], { target: "c", config: FINE }]]));
    s.transfer("b", "c", 50); run(s, 5);
    expect(value(s, "t") - 22).toBeCloseTo(6.5, 1);
  });
  it("mixes hot and cold water", () => {
    // 100 g at 60 and 100 g at 20 in a cup of 10 J/K at 20 °C: (417×60 + 427×20) / 844 = 39.8 °C
    const s = createSim(lab([["c", "foam_cup", [aq("H2O", 100)], { tempC: 20, config: { leak: 0 } }], ["b", "beaker", [aq("H2O", 100)], { tempC: 60 }], ["t", "thermometer", [], { target: "c", config: FINE }]]));
    s.transfer("b", "c", 100);
    expect(value(s, "t")).toBeCloseTo(39.8, 1);
  });
  it("melts ice at 0 °C before the water warms", () => {
    // 50 g ice into 200 g water at 22 °C: cooling to 0 °C gives 199.4×4.18×22 + cup 220 = 18.6 kJ;
    // melting takes 16.7 kJ; the other 1.88 kJ warms 249 g of water and the cup (1053 J/°C) to 1.8 °C
    const s = createSim(lab([["c", "foam_cup", [aq("H2O", 200)], { config: { leak: 0, capacity: 400 } }], ["i", "ice_cube", [solid("H2O_s", 50)]], ["t", "thermometer", [], { target: "c", config: FINE }]]));
    s.transfer("i", "c", 50); run(s, 400);
    expect(value(s, "t")).toBeCloseTo(1.8, 1);
  });
  it("boils at 100 °C and never passes it while water is left", () => {
    const s = createSim(lab([["b", "beaker", [aq("H2O", 50)]], ["f", "burner", [], { target: "b", config: { on: true, power: 300 } }], ["t", "thermometer", [], { target: "b", config: FINE }]]));
    run(s, 300, 1);
    expect(value(s, "t")).toBeCloseTo(100, 0);
    expect(s.vessel("b")!.boiling).toBe(true);
    expect(s.vessel("b")!.volumeMl).toBeLessThan(45);
  });
  it("cools a hot cup by Newton's law", () => {
    // ΔT falls as exp(−Gt/C): beaker 0.35 W/K, C = 80 + 99.7×4.18 = 497 J/K → τ = 1420 s
    const s = createSim(lab([["b", "beaker", [aq("H2O", 100)], { tempC: 62 }], ["t", "thermometer", [], { target: "b", config: FINE }]]));
    run(s, 1420, 10);
    expect(value(s, "t") - 22).toBeCloseTo(40 / Math.E, 0);
  });
  it("burns a sample in a bomb calorimeter", () => {
    // 1.000 g benzoic acid (122.12 g/mol, −3228 kJ/mol from heats of formation) → 26.4 kJ into 2000 g × 4.184 + 1000 = 9368 J/K → 2.82 °C
    const s = createSim(lab([["c", "bomb_calorimeter", [solid("C6H5COOH", 1)], { sealed: true, config: { ignite: true } }], ["t", "thermometer", [], { target: "c", config: FINE }]], { libraryReactions: ["burn_benzoic"] }));
    run(s, 30);
    expect(value(s, "t") - 22).toBeCloseTo(2.8, 1);
  });
  it("makes a cold pack cold", () => {
    // 20 g NH4NO3 (0.250 mol × +25.7 kJ = 6.4 kJ) in 100 g water: about −13 to −15 °C
    const s = createSim(lab([["c", "foam_cup", [aq("H2O", 100)], { config: { leak: 0 } }], ["n", "weigh_boat", [solid("NH4NO3", 20)]], ["t", "thermometer", [], { target: "c", config: FINE }]]));
    s.transfer("n", "c", 20); run(s, 60);
    expect(22 - value(s, "t")).toBeGreaterThan(12);
    expect(22 - value(s, "t")).toBeLessThan(16);
  });
});

describe("speed", () => {
  const species = [{ id: "A", name: "A", formula: "C6H12O6", phase: "aq" }, { id: "B", name: "B", formula: "C6H12O6", phase: "aq" }];
  const conc = (s: Sim, sp: string) => s.vessel("b")!.species.find((x) => x.sp === sp)?.conc ?? 0;
  const make = (order: number, k: number, extra = {}, M = 0.1) => createSim(lab([["b", "beaker", [aq("A", 100, M)], extra]], { species, ambient: { tempC: 25 }, reactions: [{ id: "r", label: "A to B", reactants: [{ sp: "A", n: 1 }], products: [{ sp: "B", n: 1 }], type: "kinetic", k, Ea: 50, dH: 0, orders: [{ sp: "A", order }] }] }));
  it("first order: halves every ln 2 / k", () => {
    const s = make(1, Math.LN2 / 20); run(s, 40);
    expect(conc(s, "A")).toBeCloseTo(0.025, 4);
  });
  it("second order: 1/[A] grows by kt", () => {
    const s = make(2, 0.5); run(s, 60); // 1/[A] = 10 + 0.5×60 = 40
    expect(1 / conc(s, "A")).toBeCloseTo(40, 0);
  });
  it("gives the same answer with big and small steps", () => {
    const a = make(1, 0.05), b = make(1, 0.05); run(a, 20, 0.05); run(b, 20, 10);
    expect(conc(a, "A") / conc(b, "A")).toBeCloseTo(1, 2);
  });
  it("Arrhenius: 50 kJ/mol speeds up 1.92 times from 25 to 35 °C", () => {
    // exp(50000/8.314 × (1/298.15 − 1/308.15)) = 1.924
    const rate = (t: number) => { const s = make(1, 1e-3, { tempC: t }); const c0 = conc(s, "A"); s.step(1); return -Math.log(conc(s, "A") / c0); };
    expect(rate(35) / rate(25)).toBeCloseTo(1.924, 1);
  });
  it("stays stable when the rate constant is huge", () => {
    const s = make(2, 1e9); run(s, 10, 1);
    expect(conc(s, "A")).toBeGreaterThanOrEqual(0);
    expect(conc(s, "B")).toBeCloseTo(0.1, 3);
  });
});

describe("equilibrium", () => {
  const sp = (s: Sim, id: string) => s.vessel("b")!.species.find((x) => x.sp === id)?.conc ?? 0;
  it("iron thiocyanate meets its K and shifts back when more iron is added", () => {
    const s = createSim(lab([["b", "beaker", [aq("FeNO33", 50, 0.002), aq("KSCN", 50, 0.002), aq("HNO3", 10, 1)]], ["d", "dropper_bottle", [aq("FeNO33", 10, 0.2)]]], { libraryReactions: ["FeSCN"], ambient: { tempC: 25 } }));
    run(s, 2);
    const Q = () => sp(s, "FeSCN_2p") / (sp(s, "Fe_3p") * sp(s, "SCN_m")), was = sp(s, "FeSCN_2p");
    expect(Q()).toBeCloseTo(138, 0);
    s.transfer("d", "b", 2); run(s, 2);
    expect(Q()).toBeCloseTo(138, 0);
    expect(sp(s, "FeSCN_2p")).toBeGreaterThan(was * 1.5);
  });
  it("brown NO2 fades when cooled, following van 't Hoff", () => {
    const s = createSim(lab([["b", "rigid_vessel", [gas("NO2", 0.04)], { tempC: 25 }]], { libraryReactions: ["NO2_N2O4"], params: [{ id: "t", label: "T", kind: "slider", min: 0, max: 100, value: 25, bind: { to: "object", id: "b", field: "tempC" } }] }));
    run(s, 20);
    const q = () => { const RT = 0.082057 * (s.vessel("b")!.tempC + 273.15); return sp(s, "N2O4") * RT / (sp(s, "NO2") * RT) ** 2; };
    expect(q()).toBeCloseTo(6.8, 1);
    s.setParam("t", 0); run(s, 20);
    // ΔH −57.2 kJ/mol: K(0 °C) = 6.8 × exp(57200/8.314 × (1/273.15 − 1/298.15)) = 56
    expect(q()).toBeGreaterThan(50); expect(q()).toBeLessThan(62);
  });
  it("lets fizz out of an opened bottle (Henry's law)", () => {
    // 0.03 mol/L CO2 at 25 °C: kH = 0.034 mol/(L atm). Above 1 atm of CO2 it leaves
    const s = createSim(lab([["b", "bottle", [aq("CO2_aq", 200, 0.1)]]], { ambient: { tempC: 25 } }));
    run(s, 120);
    expect(sp(s, "CO2_aq")).toBeLessThan(0.036); expect(sp(s, "CO2_aq")).toBeGreaterThan(0.03);
  });
});

describe("electrochemistry", () => {
  const cell = (zn: number, cu: number, bridge = true) => createSim(lab([["a", "half_cell", [aq("CuSO4", 100, cu)], { config: { electrode: "Cu" } }], ["z", "half_cell", [aq("ZnSO4", 100, zn)], { config: { electrode: "Zn" } }], ["v", "voltmeter", [], { target: "a", config: { black: "z", dp: 4 } }], ...(bridge ? [["s", "salt_bridge", [], { target: "a", config: { other: "z" } }] as [string, string, unknown[], object]] : [])] as Parameters<typeof lab>[0], { ambient: { tempC: 25 } }));
  it("Daniell cell and the Nernst equation", () => {
    expect(value(cell(1, 1), "v")).toBeCloseTo(0.342 + 0.762, 2); // CRC: Cu 0.3419, Zn −0.7618 → 1.104 V
    // Cu2+ 0.01 M, Zn2+ 1 M: 1.104 − 0.0296 × log(100) = 1.045 V
    expect(value(cell(1, 0.01), "v")).toBeCloseTo(1.045, 2);
  });
  it("reads nothing without a salt bridge", () => expect(cell(1, 1, false).read("v").ok).toBe(false));
  it("plates copper by Faraday's law", () => {
    // 1.00 A for 965 s = 0.0100 mol e− → 0.00500 mol Cu = 0.3177 g
    const s = createSim(lab([["c", "electrolysis_cell", [aq("CuSO4", 200, 0.5)], { config: { cathode: "Cu", anode: "Cu" } }], ["p", "power_supply", [], { target: "c", config: { on: true, amps: 1 } }]]));
    const was = amount(s, "c", "Cu_2p");
    run(s, 965, 5);
    expect(amount(s, "c", "Cu_2p")).toBeCloseTo(was, 6); // the anode dissolves as fast as the cathode grows
    expect(value(s, "p")).toBe(1);
    const t = createSim(lab([["c", "electrolysis_cell", [aq("CuSO4", 200, 0.5)], { config: { cathode: "Cu", anode: "C" } }], ["p", "power_supply", [], { target: "c", config: { on: true, amps: 1 } }]]));
    const cu = amount(t, "c", "Cu"); run(t, 965, 5);
    expect((amount(t, "c", "Cu") - cu) * 63.546).toBeCloseTo(0.3177, 3);
  });
  it("splits water two to one", () => {
    const s = createSim(lab([["c", "electrolysis_cell", [aq("Na2SO4", 200, 0.5)]], ["p", "power_supply", [], { target: "c", config: { on: true, amps: 2 } }]]));
    run(s, 300, 1);
    const e = s.vessel("c")!.evolvedMl;
    expect(e.H2 / e.O2).toBeCloseTo(2, 3);
  });
});

describe("honesty: no number when the model can't give one", () => {
  const reads = (s: Sim, id: string) => { const r = s.read(id); return r.ok ? r.text : r.reason; };
  const meter = (contents: unknown[], kind = "ph_meter", extra = {}, more = {}) => createSim(lab([["b", "beaker", contents], ["m", kind, [], { target: "b", config: more }]], extra));
  it("refuses pH in strong solutions and without water", () => {
    expect(reads(meter([aq("HCl", 50, 6)]), "m")).toMatch(/Too concentrated/);
    const dry = meter([{ sp: "C2H5OH", phase: "l", qty: 50, unit: "mL" }]);
    expect(dry.read("m").ok).toBe(false);
    expect(dry.issues().some((i) => i.area === "limit")).toBe(true);
  });
  it("names the reaction that is missing", () => {
    const s = createSim(lab([["b", "beaker", [aq("AgNO3", 50, 0.1), aq("NaCl", 50, 0.1)]], ["t", "thermometer", [], { target: "b" }]]));
    expect(reads(s, "t")).toMatch(/This model has no reaction for Ag⁺ \+ Cl⁻/);
    expect(s.issues().some((i) => i.area === "limit" && /AgCl|chloride/i.test(i.message))).toBe(true);
    expect(reads(meter([aq("HCl", 50, 0.5), solid("Zn", 1)]), "m")).toMatch(/no reaction for/);
    expect(meter([aq("NaCl", 50, 0.1), aq("KNO3", 50, 0.1)]).read("m").ok).toBe(true);
  });
  it("refuses temperature when a heat of reaction is unknown", () => {
    const species = [{ id: "A", name: "A", formula: "C6H12O6", phase: "aq" }, { id: "B", name: "B", formula: "C6H12O6", phase: "aq" }];
    const s = meter([aq("A", 50, 1)], "thermometer", { species, reactions: [{ id: "r", label: "A to B", reactants: [{ sp: "A", n: 1 }], products: [{ sp: "B", n: 1 }], type: "complete" }] });
    run(s, 10);
    expect(reads(s, "m")).toMatch(/isn't known/);
  });
  it("refuses absorbance without data, and gases above 20 atm", () => {
    expect(meter([aq("CuSO4", 50, 0.1)], "colorimeter", {}, { nm: 500 }).read("m").ok).toBe(false);
    const p = createSim(lab([["v", "rigid_vessel", [gas("N2", 2)]], ["g", "pressure_gauge", [], { target: "v" }]]));
    expect(reads(p, "g")).toMatch(/Above 20 atm/);
  });
  it("tells students its limits in plain words", () => {
    const l = limitsOf(lab([["b", "beaker", [aq("HCl", 50, 0.1)]], ["p", "pressure_gauge"]]));
    expect(l.length).toBeGreaterThan(2);
    expect(l.join(" ")).not.toMatch(/—|!/);
  });
});

describe("conservation under random use", () => {
  // Deterministic random numbers, so a failure can be repeated
  const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  it("keeps every atom and all charge through pours, reactions, heating, sealing and collecting", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const r = rng(seed * 7919), s = createSim(lab([
        ["a", "beaker", [aq("HCl", 80, 0.5)]], ["b", "beaker", [aq("Na2CO3", 80, 0.2)]], ["c", "flask", [aq("CH3COOH", 60, 0.3), solid("CaCO3", 2)]], ["d", "beaker", [aq("AgNO3", 40, 0.1)]],
        ["e", "beaker", [aq("CuSO4", 60, 0.2)]], ["z", "weigh_boat", [solid("Zn", 3)]], ["n", "beaker", [aq("NH3", 60, 0.5)]], ["f", "filter_funnel", [], { target: "b" }], ["g", "gas_syringe"], ["h", "hot_plate", [], { target: "c" }], ["p", "beaker", [aq("H2O2", 40, 0.5), aq("KI", 20, 0.1)]],
      ], { libraryReactions: ["carbonate_acid", "ppt_CaCO3", "ppt_AgCl", "Zn_acid", "Zn_Cu", "ppt_CuOH2", "CuNH3", "AgNH3", "ppt_CuCO3", "ppt_ZnOH2", "peroxide_iodide", "Zn_Ag", "ppt_AgI"] }));
      const t0 = s.totals(), pots = ["a", "b", "c", "d", "e", "z", "n", "f", "p"];
      for (let i = 0; i < 40; i++) {
        const k = r();
        if (k < 0.55) s.transfer(pots[Math.floor(r() * pots.length)], pots[Math.floor(r() * pots.length)], r() * 40);
        else if (k < 0.6) s.setConfig("h", "on", r() < 0.5);
        else if (k < 0.65) s.seal("c", r() < 0.5);
        else if (k < 0.7) s.attach("g", r() < 0.5 ? "c" : null);
        else s.step(r() * 5);
      }
      const t1 = s.totals();
      for (const el of Object.keys({ ...t0.elements, ...t1.elements })) expect(Math.abs((t1.elements[el] ?? 0) - (t0.elements[el] ?? 0)), `${el}, seed ${seed}`).toBeLessThan(1e-7);
      expect(Math.abs(t1.charge - t0.charge), `charge, seed ${seed}`).toBeLessThan(1e-7);
      for (const p of pots) for (const x of s.vessel(p)!.species) expect(x.mol, `${x.sp} in ${p}`).toBeGreaterThanOrEqual(0);
    }
  });
  it("keeps energy: an insulated cup gains exactly what the reaction gives", () => {
    // Zn + Cu2+: ΔH = −153.4 − 64.8 = −218 kJ/mol. 0.01 mol → 2180 J
    const s = createSim(lab([["c", "foam_cup", [aq("CuSO4", 100, 0.1), solid("Zn", 5)], { config: { leak: 0 } }], ["t", "thermometer", [], { target: "c", config: FINE }]], { libraryReactions: ["Zn_Cu"] }));
    run(s, 30);
    const C = 10 + 99.7 * 4.18 + 2;
    expect((value(s, "t") - 22) * C).toBeGreaterThan(2120);
    expect((value(s, "t") - 22) * C).toBeLessThan(2230);
  });
  it("is deterministic, resets, and restores a snapshot", () => {
    const spec = lab([["f", "flask", [aq("HCl", 50, 0.5), solid("CaCO3", 1)]], ["m", "ph_meter", [], { target: "f", config: FINE }]], { libraryReactions: ["carbonate_acid"] });
    const a = createSim(spec), b = createSim(spec); run(a, 10); run(b, 10);
    expect(a.read("m")).toEqual(b.read("m"));
    const snap = a.snapshot(), was = JSON.stringify(a.vessel("f")); run(a, 10); a.restore(snap);
    expect(JSON.stringify(a.vessel("f"))).toBe(was);
    a.reset(); expect(a.time).toBe(0); run(a, 10);
    expect(a.read("m")).toEqual(b.read("m"));
  });
});
