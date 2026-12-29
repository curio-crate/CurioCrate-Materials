import type { CustomSpecies, LabSpec, Phase, ReactionDef } from "../lab-studio/spec";
import { ATOMIC, parseFormula, type Parsed } from "./formula";
import { REACTIONS } from "./reactions";
import { ACIDS, SPECIES } from "./species";
import type { ReactionInfo, SpeciesInfo } from "./types";

// Turns a lab's chemicals and reactions into one indexed system: every substance in every state gets a slot in a number
// array, every reaction a list of [slot, coefficient]. Pure bookkeeping; the physics is in physics.ts and sim.ts.

export const R = 8.314462; // J/(mol K)
export const R_LATM = 0.08205737; // L atm/(mol K)
export const F = 96485.33;
export const T0 = 298.15;
export const K = (c: number) => c + 273.15;

export function customInfo(c: CustomSpecies): SpeciesInfo {
  const f = parseFormula(c.formula);
  return {
    id: c.id, name: c.name, formula: c.formula, phase: c.phase, molarMass: f?.molarMass ?? 0, charge: f?.charge ?? 0, color: c.color, dHf: c.dHf, S: c.S, cp: c.cp, density: c.density,
    pKa: c.pKa?.length ? c.pKa : undefined, hazards: c.hazards ?? [], category: "Custom", source: c.source, ...(c.color && c.phase === "aq" && { tint: 0.05 }),
  };
}

export const speciesOf = (spec: Pick<LabSpec, "species">): Record<string, SpeciesInfo> => ({ ...SPECIES, ...Object.fromEntries(spec.species.map((c) => [c.id, customInfo(c)])) });

export const reactionsOf = (spec: Pick<LabSpec, "libraryReactions" | "reactions">): ReactionInfo[] => [
  ...[...new Set(spec.libraryReactions)].flatMap((id) => (REACTIONS[id] ? [REACTIONS[id]] : [])),
  ...spec.reactions.map((r) => ({ ...r, category: "Custom", teaches: [], ignite: isCombustion(r) })),
];

/** A fuel burning in oxygen: it needs a flame to start. */
export const isCombustion = (r: ReactionDef) => r.reactants.some((t) => t.sp === "O2") && r.products.some((t) => ["CO2", "H2O", "H2O_g", "MgO", "Fe2O3", "SO2", "Al2O3"].includes(t.sp)) && r.type === "complete";

/** Charge and atoms on each side. */
export function balanceCheck(reaction: Pick<ReactionDef, "reactants" | "products">, lookup: Record<string, SpeciesInfo>): { balanced: boolean; elements: Record<string, { left: number; right: number }>; charge: { left: number; right: number } } {
  const elements: Record<string, { left: number; right: number }> = {}, charge = { left: 0, right: 0 };
  let known = true;
  for (const [side, terms] of [["left", reaction.reactants], ["right", reaction.products]] as const)
    for (const t of terms) {
      const f = lookup[t.sp] && parseFormula(lookup[t.sp].formula);
      if (!f) { known = false; continue; }
      charge[side] += f.charge * t.n;
      for (const [el, n] of Object.entries(f.elements)) (elements[el] ??= { left: 0, right: 0 })[side] += n * t.n;
    }
  const same = (e: { left: number; right: number }) => Math.abs(e.left - e.right) < 1e-6;
  return { balanced: known && same(charge) && Object.values(elements).every(same), elements, charge };
}

/** kJ per mole of reaction from heats of formation, or null if a value is missing. */
export function heatOfReaction(r: Pick<ReactionDef, "reactants" | "products">, lookup: Record<string, SpeciesInfo>): number | null {
  let h = 0;
  for (const [sign, terms] of [[-1, r.reactants], [1, r.products]] as const)
    for (const t of terms) {
      const v = lookup[t.sp]?.dHf;
      if (v === undefined) return null;
      h += sign * t.n * v;
    }
  return h;
}
/** J/K per mole of reaction, or null. */
export function entropyOfReaction(r: Pick<ReactionDef, "reactants" | "products">, lookup: Record<string, SpeciesInfo>): number | null {
  let s = 0;
  for (const [sign, terms] of [[-1, r.reactants], [1, r.products]] as const)
    for (const t of terms) {
      const v = lookup[t.sp]?.S;
      if (v === undefined) return null;
      s += sign * t.n * v;
    }
  return s;
}

// ---------- Slots ----------

export type Fam = { m: number[]; pKa: number[]; dHa: (number | undefined)[]; wc: number[] };
export type Rx = {
  id: string;
  label: string;
  type: "complete" | "equilibrium" | "kinetic";
  /** Net change per mole of reaction, by slot */
  nu: [number, number][];
  /** As written and expanded, before cancelling */
  left: [number, number][];
  right: [number, number][];
  dH: number | null;
  /** J/(mol K) change in heat capacity, for gas reactions only */
  dCp: number;
  K?: number;
  /** K at a temperature, when it isn't van 't Hoff from 25 °C */
  Kat?: (tempC: number) => number;
  k?: number;
  Ea?: number;
  orders: [number, number][];
  cat?: { i: number; factor: number; grams: boolean };
  ignite: boolean;
  /** The pH model or Henry's law already does it */
  builtin: boolean;
  /** seconds to settle: forward and backward. 0 is at once */
  tau: [number, number];
  source: "library" | "custom" | "built-in";
  henry?: boolean;
  aqueous: boolean;
};

export type System = {
  key: string[];
  index: Map<string, number>;
  info: SpeciesInfo[];
  phase: Phase[];
  M: number[];
  z: number[];
  /** J/(mol K); 0 for dissolved substances */
  Cp: number[];
  parsed: (Parsed | null)[];
  fams: Fam[];
  famOf: number[];
  H: number;
  OH: number;
  W: number;
  ICE: number;
  gases: number[];
  solids: number[];
  liquids: number[];
  aq: number[];
  rx: Rx[];
  lookup: Record<string, SpeciesInfo>;
  expand: (sp: string, phase: Phase) => { i: number; n: number }[];
};

const base = (key: string) => key.split(/[@~]/)[0];

type Term = { key: string; n: number };

/** What a chemical becomes in a given state: NaCl in water is Na_p and Cl_m. */
function expandWith(lookup: Record<string, SpeciesInfo>) {
  const cations = Object.values(SPECIES).filter((s) => s.charge > 0 && s.category === "Ions" && !s.id.includes("OH")), anions = Object.values(SPECIES).filter((s) => s.charge < 0 && s.category === "Ions");
  const cache = new Map<string, Term[]>();
  const go = (sp: string, phase: Phase): Term[] => {
    const id = `${sp}|${phase}`, hit = cache.get(id);
    if (hit) return hit;
    const s = lookup[sp];
    let out: Term[];
    if (!s) out = [];
    else if (phase === "aq" && s.ions) out = s.ions.map((t) => ({ key: t.sp, n: t.n }));
    else if (s.phase === phase) out = [{ key: sp, n: 1 }];
    else if (s.as?.[phase]) out = s.as[phase] === sp ? [{ key: sp, n: 1 }] : go(s.as[phase]!, phase);
    else if (phase === "aq" && s.category === "Custom" && s.charge === 0) out = splitSalt(s) ?? [{ key: `${sp}@aq`, n: 1 }];
    else out = [{ key: `${sp}@${phase}`, n: 1 }];
    cache.set(id, out);
    return out;
  };
  /** A custom salt such as CuBr2 dissolves into library ions when its atoms match exactly one pair. */
  function splitSalt(s: SpeciesInfo): Term[] | null {
    const f = parseFormula(s.formula);
    if (!f) return null;
    for (const c of cations) for (const a of anions) {
      const lcm = (x: number, y: number) => { let n = x; while (n % y) n += x; return n; };
      const q = lcm(c.charge, -a.charge), nc = q / c.charge, na = q / -a.charge, pc = parseFormula(c.formula)!, pa = parseFormula(a.formula)!;
      if (!Object.keys(pc.elements).every((el) => f.elements[el])) continue;
      const sum: Record<string, number> = {};
      for (const [el, n] of Object.entries(pc.elements)) sum[el] = (sum[el] ?? 0) + n * nc;
      for (const [el, n] of Object.entries(pa.elements)) sum[el] = (sum[el] ?? 0) + n * na;
      const keys = Object.keys(sum);
      if (keys.length === Object.keys(f.elements).length && keys.every((el) => sum[el] === f.elements[el])) return [{ key: c.id, n: nc }, { key: a.id, n: na }];
    }
    return null;
  }
  return go;
}

const gramsPer100 = (sol: number | [number, number][], tempC: number) => {
  if (typeof sol === "number") return sol;
  if (tempC <= sol[0][0]) return sol[0][1];
  for (let i = 1; i < sol.length; i++) if (tempC <= sol[i][0]) return sol[i - 1][1] + ((sol[i][1] - sol[i - 1][1]) * (tempC - sol[i - 1][0])) / (sol[i][0] - sol[i - 1][0]);
  return sol[sol.length - 1][1];
};
const bareIons = (s: SpeciesInfo) => JSON.stringify((s.ions ?? []).filter((t) => t.sp !== "H2O").sort((a, b) => a.sp.localeCompare(b.sp)));
const SALTS = Object.values(SPECIES).filter((s) => s.ions && s.sol !== undefined && s.phase === "s");
/** Solubility in g of this solid per 100 g of water; a hydrate uses the salt without water. */
export function solubility(s: SpeciesInfo, tempC: number): number | null {
  if (s.sol !== undefined) return gramsPer100(s.sol, tempC);
  if (!s.ions) return null;
  const like = SALTS.find((x) => bareIons(x) === bareIons(s));
  return like ? (gramsPer100(like.sol!, tempC) * s.molarMass) / like.molarMass : null;
}

export function buildSystem(spec: LabSpec): System {
  const lookup = speciesOf(spec), expandKeys = expandWith(lookup);
  const index = new Map<string, number>(), key: string[] = [];
  const virtual = new Map<string, SpeciesInfo>();
  const put = (k: string) => {
    let i = index.get(k);
    if (i === undefined) { i = key.length; index.set(k, i); key.push(k); }
    return i;
  };
  const infoOf = (k: string): SpeciesInfo => virtual.get(k) ?? lookup[base(k)];
  const H = put("H_p"), OH = put("OH_m"), W = put("H2O"), ICE = put("H2O_s");
  put("H2O_g"); put("N2"); put("O2");

  for (const o of spec.objects) {
    for (const p of o.contents) for (const t of expandKeys(p.sp, p.phase)) put(t.key);
    for (const p of o.contents) if (lookup[p.sp]?.phase === "s") for (const t of expandKeys(p.sp, "aq")) put(t.key);
    if (o.kind === "half_cell") { const m = lookup[String(o.config.electrode ?? "Zn")]; if (m) { put(m.id); if (m.electrode) put(m.electrode.ion); } }
    if (o.kind === "electrolysis_cell") for (const e of [o.config.cathode, o.config.anode]) { const m = lookup[String(e ?? "C")]; if (m) { put(m.id); if (m.electrode) put(m.electrode.ion); } }
  }
  if (spec.objects.some((o) => o.kind === "power_supply")) {
    put("H2");
    for (const m of Object.values(SPECIES)) if (m.electrode && index.has(m.electrode.ion)) put(m.id);
    if (index.has("Cl_m")) put("Cl2");
    if (index.has("I_m")) put("I2_aq");
  }

  // Reactions, first as keys
  type Raw = { def: ReactionInfo; left: Term[]; right: Term[]; source: Rx["source"]; builtinSolid?: string; Kat?: (t: number) => number; dH?: number | null; tau?: [number, number]; henry?: boolean };
  const raws: Raw[] = [];
  for (const def of reactionsOf(spec)) {
    const custom = def.category === "Custom", phases = [...def.reactants, ...def.products].map((t) => lookup[t.sp]?.phase);
    const wet = custom && (phases.includes("aq") || def.reactants.some((t) => t.sp === "H2O") || (def.reactants.length > 1 && def.reactants.every((t) => lookup[t.sp]?.phase === "s" && (lookup[t.sp].ions || lookup[t.sp].sol !== undefined))));
    const terms = (ts: ReactionDef["reactants"]): Term[] =>
      ts.flatMap((t) => {
        const s = lookup[t.sp];
        if (!s) return [];
        const dissolves = s.phase === "aq" || (wet && s.phase === "s" && (s.sol !== undefined || !!s.ions) && !REACTIONS[`ppt_${s.id}`]);
        return expandKeys(t.sp, dissolves ? "aq" : s.phase).map((e) => ({ key: e.key, n: e.n * t.n }));
      });
    const left = terms(def.reactants), right = terms(def.products);
    [...left, ...right].forEach((t) => put(t.key));
    for (const o of def.orders ?? []) for (const t of expandKeys(o.sp, lookup[o.sp]?.phase === "s" && !lookup[o.sp]?.ions ? "s" : (lookup[o.sp]?.phase ?? "aq"))) put(t.key);
    if (def.catalyst) for (const t of expandKeys(def.catalyst.sp, lookup[def.catalyst.sp]?.phase ?? "aq")) put(t.key);
    raws.push({ def, left, right, source: custom ? "custom" : "library" });
  }

  // Acid families, closed until nothing new appears
  const famRaw: { m: string[]; pKa: number[]; dHa: (number | undefined)[]; wc: number[] }[] = [];
  const customAcids = new Set<string>();
  const closeFamilies = () => {
    for (const a of ACIDS) if (a.members.some((m) => index.has(m)) && !famRaw.some((f) => f.m[0] === a.members[0])) { a.members.forEach(put); famRaw.push({ m: a.members, pKa: a.pKa, dHa: a.dHa, wc: a.water ?? a.members.map(() => 0) }); }
    for (const k of [...key]) {
      const s = infoOf(k);
      if (s?.category !== "Custom" || !s.pKa || k.includes("~") || customAcids.has(k)) continue;
      if (!(k.endsWith("@aq") || (s.phase === "aq" && k === s.id))) continue;
      customAcids.add(k);
      const m = [k], f = parseFormula(s.formula);
      s.pKa.forEach((_, i) => {
        const id = `${k}~${i + 1}`;
        const el = { ...(f?.elements ?? {}) };
        el.H = (el.H ?? 0) - i - 1;
        virtual.set(id, { ...s, id, name: `${s.name} (after losing ${i + 1} H⁺)`, phase: "aq", charge: s.charge - i - 1, molarMass: s.molarMass - ATOMIC.H * (i + 1), dHf: undefined, S: undefined, pKa: undefined, formula: formulaFrom(el, s.charge - i - 1) });
        put(id);
        m.push(id);
      });
      famRaw.push({ m, pKa: s.pKa, dHa: s.pKa.map(() => undefined), wc: m.map(() => 0) });
    }
  };
  closeFamilies();
  // Gases that dissolve
  for (const s of Object.values(lookup)) if (s.henry && (index.has(s.id) || index.has(s.henry.aq))) {
    put(s.id); put(s.henry.aq);
    const h = s.henry;
    raws.push({ def: { id: `henry_${s.id}`, label: `${s.name} leaving or entering water`, reactants: [{ sp: s.id, n: 1 }], products: [{ sp: h.aq, n: 1 }], type: "equilibrium", category: "built-in", teaches: [] }, left: [{ key: s.id, n: 1 }], right: [{ key: h.aq, n: 1 }], source: "built-in", Kat: (t) => h.kH * Math.exp(h.tK * (1 / K(t) - 1 / T0)), tau: [3, 2], henry: true });
  }
  closeFamilies();
  // Soluble solids: those on the bench, and salts whose ions are all here (they crystallize when there is too much)
  const have = new Set(index.keys());
  const salts = SALTS.concat(Object.values(SPECIES).filter((s) => s.phase === "s" && s.ions && s.sol === undefined && solubility(s, 25) !== null));
  const crystals = salts.filter((s) => s.ions!.every((t) => have.has(t.sp)) && s.ions!.every((t) => t.n > 0));
  const hydrated = new Set(crystals.filter((s) => s.id.includes("_")).map(bareIons));
  const solids = new Set<string>([...index.keys()].filter((k) => !k.includes("@") && lookup[k]?.phase === "s"));
  for (const s of crystals) if (!(hydrated.has(bareIons(s)) && !s.id.includes("_"))) solids.add(s.id);
  for (const id of solids) {
    const s = lookup[id], sat = solubility(s, 25), slight = REACTIONS[`ppt_${id}`];
    if (id === "H2O_s" || (sat === null && !(slight && s.ions))) continue;
    if (raws.some((r) => r.source !== "built-in" && r.left.length === 1 && r.left[0].key === id && r.def.type !== "complete" && !r.right.some((t) => lookup[base(t.key)]?.phase === "g"))) continue;
    const right = expandKeys(id, "aq").filter((t) => t.key !== id);
    if (!right.length) continue;
    put(id); right.forEach((t) => put(t.key));
    const solute = right.filter((t) => t.key !== "H2O");
    const Kat = sat === null ? undefined : (t: number) => { const c = (solubility(s, t)! / s.molarMass) * 0.997 * 10; return solute.reduce((q, x) => q * Math.pow(x.n * c, x.n), 1); };
    const known = right.every((t) => infoOf(t.key)?.dHf !== undefined) && s.dHf !== undefined;
    raws.push({
      def: { id: `dissolve:${id}`, label: `${s.name} dissolving`, reactants: [{ sp: id, n: 1 }], products: [], type: "equilibrium", category: "built-in", teaches: [], ...(slight && { K: slight.K }) },
      left: [{ key: id, n: 1 }], right, source: "built-in", Kat, dH: s.dHsol ?? (known ? right.reduce((h, t) => h + t.n * infoOf(t.key).dHf!, 0) - s.dHf! : null), tau: [6, 2],
    });
  }
  closeFamilies();

  // Freeze the slots
  const info = key.map(infoOf), n = key.length;
  const phase = key.map((k, i) => (k.includes("@") ? (k.split("@")[1].split("~")[0] as Phase) : info[i].phase));
  const M = info.map((s) => s.molarMass), z = info.map((s) => s.charge);
  const famOf = new Array<number>(n).fill(-1);
  const fams: Fam[] = famRaw.map((f, j) => { const m = f.m.map((k) => index.get(k)!); m.forEach((i) => (famOf[i] = j)); return { m, pKa: f.pKa, dHa: f.dHa, wc: f.wc }; });
  const of = (p: Phase) => key.map((_, i) => i).filter((i) => phase[i] === p);

  const rx = raws.map((r): Rx => {
    const net = new Map<number, number>(), slots = (ts: Term[]): [number, number][] => ts.map((t) => [index.get(t.key)!, t.n]);
    const left = slots(r.left), right = slots(r.right);
    for (const [i, c] of left) net.set(i, (net.get(i) ?? 0) - c);
    for (const [i, c] of right) net.set(i, (net.get(i) ?? 0) + c);
    const nu = [...net].filter(([, c]) => Math.abs(c) > 1e-12);
    const gasOnly = nu.every(([i]) => phase[i] !== "aq");
    const dCp = gasOnly && nu.every(([i]) => info[i].cp !== undefined) ? nu.reduce((s, [i, c]) => s + c * info[i].cp! * M[i], 0) : 0;
    const orders: [number, number][] = r.def.type !== "kinetic" ? [] : r.def.orders?.length
      ? r.def.orders.flatMap((o) => { const s = lookup[o.sp]; const keys = expandKeys(o.sp, s?.phase ?? "aq"); const main = keys.find((t) => t.key === "H_p" || t.key === "OH_m") ?? keys[0]; return main ? [[index.get(main.key)!, o.order] as [number, number]] : []; })
      : left.filter(([i]) => nu.some(([j, c]) => j === i && c < 0)).map(([i, c]) => [i, c]);
    const catKey = r.def.catalyst && expandKeys(r.def.catalyst.sp, lookup[r.def.catalyst.sp]?.phase ?? "aq")[0]?.key;
    // Only proton transfer (and the gas that follows it) is left: the pH model and Henry's law do this already.
    const comp = new Map<string, number>();
    for (const [i, c] of nu) {
      if (i === H || i === OH || i === W) continue;
      const h = info[i].henry, j = h ? index.get(h.aq) : undefined, f = famOf[i] >= 0 ? famOf[i] : j !== undefined ? famOf[j] : -1;
      comp.set(f >= 0 ? `f${f}` : `s${i}`, (comp.get(f >= 0 ? `f${f}` : `s${i}`) ?? 0) + c);
    }
    const loneSoluble = r.source === "library" && r.def.category === "Dissolving" && r.left.length === 1;
    const builtin = r.source !== "built-in" && ([...comp.values()].every((c) => Math.abs(c) < 1e-9) || loneSoluble);
    return {
      id: r.def.id, label: r.def.label || r.def.id, type: r.def.type === "equilibrium" && r.def.k ? "kinetic" : r.def.type, nu, left, right,
      dH: r.dH !== undefined ? r.dH : (r.def.dH ?? heatOfReaction(r.def, lookup)), dCp, K: r.def.K, Kat: r.Kat, k: r.def.k, Ea: r.def.Ea, orders,
      cat: r.def.catalyst && catKey ? { i: index.get(catKey)!, factor: r.def.catalyst.factor, grams: lookup[r.def.catalyst.sp]?.phase === "s" } : undefined,
      ignite: !!r.def.ignite, builtin, tau: r.tau ?? (nu.some(([i]) => phase[i] === "s") ? (nu.some(([i]) => phase[i] === "g") ? [5, 5] : [6, 0]) : gasOnly ? [0.5, 0.5] : [0, 0]), source: r.source, henry: r.henry, aqueous: nu.some(([i]) => phase[i] === "aq"),
    };
  });

  const expand = (sp: string, ph: Phase) => expandKeys(sp, ph).map((t) => ({ i: index.get(t.key) ?? -1, n: t.n })).filter((t) => t.i >= 0);
  return {
    key, index, info, phase, M, z, Cp: info.map((s, i) => (phase[i] === "aq" || s.cp === undefined ? 0 : s.cp * s.molarMass)), parsed: info.map((s) => parseFormula(s.formula)), fams, famOf, H, OH, W, ICE,
    gases: of("g"), solids: of("s"), liquids: of("l"), aq: of("aq"), rx, lookup, expand,
  };
}

function formulaFrom(el: Record<string, number>, charge: number) {
  const body = Object.entries(el).filter(([, n]) => n > 0).map(([e, n]) => e + (n === 1 ? "" : n)).join("");
  return charge ? `${body}^${Math.abs(charge) === 1 ? "" : Math.abs(charge)}${charge > 0 ? "+" : "-"}` : body;
}
