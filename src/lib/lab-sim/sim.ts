import type { Issue, LabObject, LabSpec, ParamDef, Portion, Reading } from "../lab-studio/spec";
import { APPARATUS, configDefault, isCollector, isVessel } from "./apparatus";
import { drawColor, liquidColor } from "./color";
import { missingReactions } from "./missing";
import { boilWater, ionicStrength, liquidL, lnK, nernst, pWater, protonHeat, ros2, speciate } from "./physics";
import { buildSystem, F, K, R, R_LATM, T0, type Rx } from "./system";
import type { ApparatusInfo, Sim, SimSnapshot, VesselState } from "./types";

/** Above these, a reading would no longer be trustworthy, so the instrument says so instead. */
export const LIMITS = {
  /** mol/L ionic strength for pH */ pH: 1.0001,
  /** mol/L ionic strength for conductivity */ conductivity: 0.1001,
  /** atm for the ideal gas law */ gas: 20,
  absorbance: 3,
} as const;

const TAU_MIX = 1; // s for a reaction without a rate law to go to completion
const TAU_LEAVE = 1.5; // s for gas to leave an open container
const TAU_MELT = 12; // s for ice to exchange heat with the liquid

type Vessel = {
  id: string;
  kind: string;
  n: Float64Array;
  T: number;
  sealed: boolean;
  /** Moles of room air shut in when it was closed: not counted as contents */
  air: number;
  /** Mass of that air, g */
  airG: number;
  evolved: Float64Array;
  given: number;
  h: number; // last [H+]
  bubble: number;
  boiling: boolean;
  hold: number | null;
  cap: number | null; // mL, when changed while running
  /** Slots of solids that were put in as solids; anything else solid was formed here */
  placed: boolean[];
  /** Something happened that the model can't follow; readings that depend on it stop */
  stopT: string | null;
  unknownJ: number;
  missing: string | null;
  missingKey: string;
  quiet: boolean;
};

const g3 = (v: number) => (v !== 0 && (Math.abs(v) < 0.001 || Math.abs(v) >= 1e5) ? v.toExponential(2) : String(Number(v.toPrecision(3))));
const fail = (reason: string): Reading => ({ ok: false, reason });

export function createSim(spec: LabSpec): Sim {
  const sys = buildSystem(spec), N = sys.key.length, { H, OH, W, ICE } = sys;
  const N2 = sys.index.get("N2")!, O2 = sys.index.get("O2")!;
  const objs = new Map<string, LabObject>(spec.objects.map((o) => [o.id, o]));
  const params = new Map<string, ParamDef>(spec.params.map((p) => [p.id, p]));

  // ---------- state ----------
  let time = 0, rx: Rx[] = [], ambient = { tempC: 22, pressureAtm: 1 };
  let vessels = new Map<string, Vessel>(), configs = new Map<string, Record<string, string | number | boolean>>(), targets = new Map<string, string | null>();
  let values = new Map<string, number>(), room = new Float64Array(N), found = new Map<string, Issue>(), overrides = new Map<string, Partial<Portion>>();
  let current = new Map<string, number>(); // A through each power supply in the last step

  const app = (id: string): ApparatusInfo | undefined => APPARATUS[objs.get(id)?.kind ?? ""];
  const cfg = (id: string, key: string) => configs.get(id)?.[key] ?? configDefault(objs.get(id)?.kind ?? "", key);
  const cnum = (id: string, key: string, or = 0) => { const v = cfg(id, key); return typeof v === "number" ? v : typeof v === "string" && v !== "" && Number.isFinite(Number(v)) ? Number(v) : or; };
  const say = (i: Issue) => { const k = i.code + JSON.stringify(i.where ?? {}); if (!found.has(k)) found.set(k, i); };
  const label = (id: string) => objs.get(id)?.label || app(id)?.name || id;
  const capL = (v: Vessel) => (v.cap ?? (cnum(v.id, "capacity", app(v.id)?.capacityMl ?? 100) || 1)) / 1000;
  const moles = (n: ArrayLike<number>, list: number[]) => list.reduce((s, i) => s + n[i], 0);
  const collectorOf = (id: string) => { for (const [k, t] of targets) if (t === id && isCollector(objs.get(k)?.kind ?? "")) return k; return null; };
  const attachedTo = (id: string, kind: string) => { const out: string[] = []; for (const [k, t] of targets) if (t === id && objs.get(k)?.kind === kind) out.push(k); return out; };
  const isGasOnly = (v: Vessel) => v.kind === "gas_syringe" || v.kind === "balloon" || v.kind === "gas_tube" || v.kind === "rigid_vessel";

  // ---------- gas ----------
  type Gas = { closed: boolean; P: number; headL: number; collL: number; coll: string | null; /** atm per mol, for partial pressures */ per: number };
  function gasOf(v: Vessel, n: ArrayLike<number> = v.n): Gas {
    const liq = liquidL(sys, n), head = Math.max(1e-5, capL(v) - liq), T = K(v.T), Pa = ambient.pressureAtm, tot = moles(n, sys.gases), wet = n[W] > 1e-6;
    const self = isCollector(v.kind), coll = self ? null : collectorOf(v.id);
    if (self) { // a syringe or balloon on its own
      const cap = capL(v), set = v.kind === "gas_syringe" && cfg(v.id, "plunger") === "set", Vl = set ? Math.max(1e-4, cnum(v.id, "volumeMl", 50) / 1000) : Math.min(cap, (tot * R_LATM * T) / Pa);
      const P = tot > 0 && Vl > 0 ? (tot * R_LATM * T) / Vl : Pa;
      return { closed: true, P, headL: Vl, collL: Vl, coll: null, per: tot > 0 ? P / tot : 0 };
    }
    if (!v.sealed && !coll) return { closed: false, P: Pa, headL: head, collL: 0, coll: null, per: tot > 0 ? Pa / tot : 0 };
    const pw = wet ? Math.min(pWater(v.T), 200) : 0;
    if (coll) {
      const Ta = K(ambient.tempC), pwa = wet || objs.get(coll)!.kind === "gas_tube" ? pWater(ambient.tempC) : 0, cap = cnum(coll, "capacity", app(coll)?.capacityMl ?? 100) / 1000;
      const dryHead = (Math.max(0.01, Pa - pw) * head) / (R_LATM * T), Vc = Math.max(0, ((tot - dryHead) * R_LATM * Ta) / Math.max(0.01, Pa - pwa));
      if (Vc <= cap) return { closed: true, P: Pa, headL: head, collL: Vc, coll, per: tot > 0 ? Math.max(0, Pa - pw) / tot : 0 };
      const P = tot / (head / (R_LATM * T) + cap / (R_LATM * Ta)) + pw;
      say({ level: "warning", area: "limit", code: "collector-full", message: `${label(coll)} is full, so the pressure is rising. Use a larger one or less reactant.`, where: { object: coll } });
      return { closed: true, P, headL: head, collL: cap, coll, per: tot > 0 ? (P - pw) / tot : 0 };
    }
    const per = (R_LATM * T) / head;
    return { closed: true, P: tot * per + pw, headL: head, collL: 0, coll: null, per };
  }
  /** Shuts room air in, or fills a bomb with oxygen. */
  function closeWithAir(v: Vessel) {
    if (moles(v.n, sys.gases) > 1e-12) return;
    const head = Math.max(0, capL(v) - liquidL(sys, v.n));
    if (v.kind === "bomb_calorimeter") { const o = (cnum(v.id, "o2Atm", 25) * head) / (R_LATM * K(v.T)); v.n[O2] += o; room[O2] -= o; v.air = o; v.airG = o * sys.M[O2]; return; }
    const p = Math.max(0, ambient.pressureAtm - (v.n[W] > 1e-6 ? pWater(v.T) : 0)), air = (p * head) / (R_LATM * K(v.T));
    v.n[N2] += air * 0.79; v.n[O2] += air * 0.21; room[N2] -= air * 0.79; room[O2] -= air * 0.21;
    v.air = air; v.airG = air * (0.79 * sys.M[N2] + 0.21 * sys.M[O2]);
  }
  const openUp = (v: Vessel) => { for (const i of sys.gases) { room[i] += v.n[i]; v.n[i] = 0; } v.air = 0; v.airG = 0; };

  // ---------- contents ----------
  function molesOf(p: Portion, tempC: number): { sp: number; waterMol: number } {
    const s = sys.lookup[p.sp];
    if (!s) return { sp: 0, waterMol: 0 };
    const waterMol = p.phase === "aq" && p.unit === "mL" ? (p.qty * sys.info[W].density!) / sys.M[W] : 0;
    if (p.sp === "H2O" && p.phase === "aq") return { sp: 0, waterMol: p.unit === "mL" ? waterMol : p.unit === "g" ? p.qty / sys.M[W] : p.unit === "mol" ? p.qty : p.qty / 1000 };
    if (p.unit === "mol") return { sp: p.qty, waterMol };
    if (p.unit === "mmol") return { sp: p.qty / 1000, waterMol };
    if (p.unit === "g") return { sp: s.molarMass > 0 ? p.qty / s.molarMass : 0, waterMol };
    if (p.phase === "aq") return { sp: ((p.M ?? 0) * p.qty) / 1000, waterMol };
    if (p.phase === "g") return { sp: (ambient.pressureAtm * p.qty) / 1000 / (R_LATM * K(tempC)), waterMol: 0 };
    return { sp: s.molarMass > 0 ? (p.qty * (s.density ?? 1)) / s.molarMass : 0, waterMol: 0 };
  }
  function fill(v: Vessel, o: LabObject) {
    v.n = new Float64Array(N); v.evolved = new Float64Array(N); v.placed = new Array(N).fill(false); v.given = 0; v.stopT = null; v.unknownJ = 0; v.missing = null; v.missingKey = ""; v.quiet = false; v.air = 0; v.airG = 0; v.h = 0;
    v.T = o.tempC ?? ambient.tempC;
    o.contents.forEach((p0, i) => {
      const p = { ...p0, ...overrides.get(`${o.id}.${i}`) }, m = molesOf(p, v.T);
      v.n[W] += m.waterMol;
      for (const t of sys.expand(p.sp, p.phase)) { v.n[t.i] += t.n * m.sp; if (sys.phase[t.i] === "s") v.placed[t.i] = true; }
    });
    const electrode = (metal: string, grams: number) => { const i = sys.index.get(metal); if (i !== undefined && metal !== "C") { v.n[i] += grams / sys.M[i]; v.placed[i] = true; } };
    if (o.kind === "half_cell") electrode(String(cfg(o.id, "electrode")), cnum(o.id, "electrodeG", 20));
    if (o.kind === "electrolysis_cell") { electrode(String(cfg(o.id, "cathode")), cnum(o.id, "electrodeG", 10)); electrode(String(cfg(o.id, "anode")), cnum(o.id, "electrodeG", 10)); }
    if (o.kind === "ice_cube" && o.tempC === undefined) v.T = 0;
    v.sealed = !!APPARATUS[o.kind]?.sealable && (o.sealed ?? (o.kind === "rigid_vessel" || o.kind === "bomb_calorimeter"));
    v.h = speciate(sys, v.n, v.T);
    if ((v.sealed || collectorOf(o.id)) && !isCollector(o.kind)) closeWithAir(v);
    if (o.tempC !== undefined && isGasOnly(v) && !objs.get(o.id)!.contents.some((c) => c.phase !== "g")) v.hold = o.tempC;
  }
  function build() {
    time = 0; found = new Map(); room = new Float64Array(N); overrides = new Map(); current = new Map(); vessels = new Map();
    ambient = { tempC: spec.ambient.tempC, pressureAtm: spec.ambient.pressureAtm };
    rx = sys.rx.filter((r) => !r.builtin).map((r) => ({ ...r }));
    configs = new Map(spec.objects.map((o) => [o.id, { ...o.config }]));
    targets = new Map(spec.objects.map((o) => [o.id, o.target && objs.has(o.target) ? o.target : null]));
    values = new Map();
    for (const p of spec.params) { const v = typeof p.value === "boolean" ? (p.value ? 1 : 0) : p.value; values.set(p.id, v); if (p.bind.to === "content") overrides.set(`${p.bind.id}.${p.bind.index}`, { ...overrides.get(`${p.bind.id}.${p.bind.index}`), [p.bind.field]: v }); if (p.bind.to === "ambient") ambient[p.bind.field] = v; if (p.bind.to === "config") { const c = configs.get(p.bind.id); if (c) c[p.bind.key] = typeOf(p.bind.id, p.bind.key, v); } }
    for (const o of spec.objects) if (isVessel(o.kind)) {
      const v = { id: o.id, kind: o.kind, bubble: 0, boiling: false, hold: null, cap: null } as unknown as Vessel;
      vessels.set(o.id, v); fill(v, o);
    }
    // gas already in a collector joins the flask it is on
    for (const [k, t] of targets) if (t && vessels.has(k) && isCollector(objs.get(k)!.kind)) { const a = vessels.get(k)!, b = vessels.get(t); if (b) for (const i of sys.gases) { b.n[i] += a.n[i]; a.n[i] = 0; } }
    for (const p of spec.params) if (p.bind.to === "object" || p.bind.to === "reaction") applyParam(p, values.get(p.id)!, true);
    for (const v of vessels.values()) checkMissing(v);
  }
  const typeOf = (id: string, key: string, v: number): number | boolean => (APPARATUS[objs.get(id)?.kind ?? ""]?.config.find((c) => c.key === key)?.type === "toggle" ? v !== 0 : v);

  // ---------- heat ----------
  function heatCap(v: Vessel): number {
    let c = app(v.id)?.heatCap ?? 0;
    if (v.kind === "foam_cup") c = cnum(v.id, "calC", 10);
    if (v.kind === "bomb_calorimeter") c = cnum(v.id, "waterG", 2000) * 4.184 + cnum(v.id, "calC", 1000);
    for (let i = 0; i < N; i++) c += v.n[i] * sys.Cp[i];
    return c;
  }
  const solute = (v: Vessel) => { const kg = (v.n[W] * sys.M[W]) / 1000; return kg > 1e-9 ? (moles(v.n, sys.aq)) / kg : 0; }; // mol dissolved per kg of water
  const meltPoint = (v: Vessel) => Math.max(-25, -1.86 * solute(v));
  /** Boiling point of what is in it, or null */
  function boilPoint(v: Vessel, P: number): { t: number; i: number } | null {
    let best: { t: number; i: number } | null = null;
    for (const i of sys.liquids) {
      if (v.n[i] < 1e-7) continue;
      const s = sys.info[i];
      let t: number | null = null;
      if (i === W) { const x = v.n[W] / (v.n[W] + moles(v.n, sys.aq)); t = boilWater(P / Math.max(0.2, x)); }
      else if (s.bp !== undefined && s.dHvap !== undefined) t = 1 / (1 / K(s.bp) - (R * Math.log(Math.max(1e-6, P))) / (s.dHvap * 1000)) - 273.15;
      if (t !== null && (!best || t < best.t)) best = { t, i };
    }
    return best;
  }
  /** Adds q joules, melting, freezing and boiling on the way. */
  function heat(v: Vessel, q: number) {
    if (v.hold !== null) return; // the thermostat takes it
    for (let guard = 0; guard < 12 && Math.abs(q) > 1e-12; guard++) {
      const C = heatCap(v);
      if (C < 1e-9) return;
      if (q > 0) {
        const bp = gasOf(v).closed ? null : boilPoint(v, ambient.pressureAtm);
        if (bp && v.T >= bp.t - 1e-6) {
          const s = sys.info[bp.i], dH = (s.dHvap ?? 40) * 1000, gone = Math.min(v.n[bp.i], q / dH);
          v.n[bp.i] -= gone; q -= gone * dH;
          const vapor = bp.i === W ? sys.index.get("H2O_g")! : bp.i;
          room[vapor] += gone; v.boiling = true;
          if (sys.liquids.some((i) => i !== bp.i && v.n[i] > 0.05 * (gone + v.n[bp.i]) && v.n[i] > 1e-6)) stopT(v, "Boiling a mixture of liquids isn't modeled, so its temperature isn't known.");
          if (v.n[bp.i] < 1e-9) { room[vapor] += v.n[bp.i]; v.n[bp.i] = 0; if (bp.i === W) dryOut(v); } else if (gone * dH < 1e-12) return;
          v.quiet = false;
          continue;
        }
        const room4 = bp ? (bp.t - v.T) * C : Infinity, use = Math.min(q, room4);
        v.T += use / C; q -= use;
      } else {
        const Tm = meltPoint(v), water = v.n[W] > 1e-9;
        if (water && v.T <= Tm + 1e-9) { const x = Math.min(v.n[W] * 0.5, -q / 6010); v.n[W] -= x; v.n[ICE] += x; q += x * 6010; v.quiet = false; if (v.n[W] < 1e-7) { v.n[ICE] += v.n[W]; v.n[W] = 0; } if (x < 1e-14) { v.T += q / C; return; } continue; }
        const use = water && v.T > Tm ? Math.max(q, (Tm - v.T) * C) : q;
        v.T += use / C; q -= use;
      }
    }
    if (v.T < -273.15) v.T = -273.15;
  }
  function melt(v: Vessel, h: number) {
    if (v.n[ICE] <= 0) return;
    const Tm = v.n[W] > 1e-9 ? meltPoint(v) : 0;
    if (v.T <= Tm + 1e-9) return;
    // melting at 0 °C, then warming the meltwater to T, less the warming the ice already had
    const L = 6010 + (sys.Cp[W] - sys.Cp[ICE]) * v.T, C = heatCap(v), q = C * (v.T - Tm) * (1 - Math.exp(-h / TAU_MELT)), x = Math.min(v.n[ICE], q / L);
    v.n[ICE] -= x; v.n[W] += x; v.T -= (x * L) / heatCap(v); v.quiet = false;
    if (v.n[ICE] < 1e-9) { v.n[W] += v.n[ICE]; v.n[ICE] = 0; }
  }
  const stopT = (v: Vessel, why: string) => { if (!v.stopT) { v.stopT = why; say({ level: "warning", area: "limit", code: "temperature-unknown", message: `${label(v.id)}: ${why}`, where: { object: v.id } }); } };
  /** Pairs leftover ions into solids when all the water has gone. */
  function dryOut(v: Vessel) {
    const OHm = v.n[OH], Hp = v.n[H], w = Math.min(OHm, Hp);
    v.n[OH] -= w; v.n[H] -= w; room[sys.index.get("H2O_g")!] += w;
    for (const r of rx) if (r.source === "built-in" && !r.henry && r.nu.length > 1) {
      const solid = r.nu.find(([i, c]) => c < 0 && sys.phase[i] === "s"), parts = r.nu.filter(([, c]) => c > 0);
      if (!solid) continue;
      const x = Math.min(...parts.filter(([i]) => i !== W).map(([i, c]) => v.n[i] / c));
      if (!(x > 1e-12)) continue;
      const wet = parts.find(([i]) => i === W);
      if (wet) continue; // a hydrate needs water that is no longer there
      for (const [i, c] of parts) v.n[i] -= c * x;
      v.n[solid[0]] += x;
    }
  }

  // ---------- chemistry ----------
  const has = (v: Vessel, i: number, eps: number) => { const f = sys.famOf[i]; return i === H || i === OH ? v.n[W] > 0 : f >= 0 ? moles(v.n, sys.fams[f].m) > eps : v.n[i] > eps; };
  const openAir = (v: Vessel, i: number) => (i === O2 || i === N2) && !gasOf(v).closed;
  /** How much of a slot a reaction can use up, counting acid held in weak acids and the rest of an acid family. */
  function available(v: Vessel, i: number): number {
    const n = v.n;
    if (i === H) { let a = n[H]; for (const f of sys.fams) for (let k = 0; k < f.m.length; k++) for (let j = k; j < f.pKa.length; j++) if (f.pKa[j] < 5.5) a += n[f.m[k]]; return a; }
    if (i === OH) { let a = n[OH]; for (const f of sys.fams) for (let k = 1; k < f.m.length; k++) for (let j = 0; j < k; j++) if (f.pKa[j] > 8.5) a += n[f.m[k]]; return a; }
    if (sys.famOf[i] >= 0) return moles(n, sys.fams[sys.famOf[i]].m);
    if (openAir(v, i)) return Infinity;
    return n[i];
  }
  /** Applies a reaction extent and books the heat; gas taken from open air is charged to the room. */
  function run(v: Vessel, r: Rx, x: number): number {
    if (!x) return 0;
    const open = !gasOf(v).closed;
    for (const [i, c] of r.nu) {
      if (open && c < 0 && x > 0 && (i === O2 || i === N2)) { room[i] += c * x; continue; }
      v.n[i] += c * x;
      if (sys.phase[i] === "g" && c * x > 0) { v.evolved[i] += c * x; v.bubble += c * x; }
    }
    if (r.dH === null) {
      v.unknownJ += Math.abs(x) * (r.source === "built-in" ? 60e3 : 500e3);
      if (v.unknownJ / Math.max(1, heatCap(v)) > 0.2) stopT(v, `The heat of "${r.label}" isn't known, so the temperature can't be worked out.`);
      return 0;
    }
    return -x * r.dH * 1000;
  }
  function settle(v: Vessel): number { // proton transfers after a change; returns heat released
    const before = protonHeat(sys, v.n);
    v.h = speciate(sys, v.n, v.T, v.h);
    return v.h ? -(protonHeat(sys, v.n) - before) * 1000 : 0;
  }
  function activity(i: number, n: ArrayLike<number>, V: number, g: Gas, open: { nu: Rx; henry: boolean } | null): number {
    const p = sys.phase[i];
    if (p === "s") return 1;
    if (p === "l") return i === W ? 1 : V > 0 ? n[i] / V : 0;
    if (p === "aq") return V > 0 ? n[i] / V : 0;
    if (!open) return n[i] * g.per;
    if (open.henry) return ambient.pressureAtm;
    if (i === O2) return 0.21 * ambient.pressureAtm;
    if (i === N2) return 0.79 * ambient.pressureAtm;
    const made = open.nu.nu.filter(([j, c]) => c > 0 && sys.phase[j] === "g"), all = made.reduce((s, [, c]) => s + c, 0), mine = made.find(([j]) => j === i);
    return mine ? (mine[1] / all) * ambient.pressureAtm : n[i] * g.per; // gas pushes out against the room
  }
  const trial = new Float64Array(N);
  /** Extent that brings one equilibrium to rest, with the pH moving along. */
  function extent(v: Vessel, r: Rx): number {
    const n = v.n, V = liquidL(sys, n), wet = n[W] > 1e-7;
    if (r.aqueous && !wet) return 0;
    const g0 = gasOf(v), openGas = !g0.closed && r.nu.some(([i]) => sys.phase[i] === "g") ? { nu: r, henry: !!r.henry } : null, anyGas = g0.closed && r.nu.some(([i]) => sys.phase[i] === "g");
    let lo = -Infinity, hi = Infinity;
    const tot = new Map<number, number>();
    for (const [i, c] of r.nu) {
      if (i === H || i === OH) continue;
      const f = sys.famOf[i], key = f >= 0 ? N + f : i;
      tot.set(key, (tot.get(key) ?? 0) + c);
    }
    for (const [key, c] of tot) {
      if (Math.abs(c) < 1e-12) continue;
      const have = key >= N ? moles(n, sys.fams[key - N].m) : openGas && !r.henry && (key === O2 || key === N2) ? Infinity : n[key];
      if (c < 0) hi = Math.min(hi, have / -c); else lo = Math.max(lo, -have / c);
    }
    if (r.henry && openGas) lo = Math.min(0, lo);
    if (!Number.isFinite(lo)) lo = -10; if (!Number.isFinite(hi)) hi = 10;
    if (hi - lo < 1e-15 || (openGas && !r.henry && r.nu.every(([i]) => sys.phase[i] === "g"))) return 0;
    const want = lnK(r, v.T), acid = r.nu.some(([i]) => i === H || i === OH || sys.famOf[i] >= 0);
    let guess = v.h;
    const off = (x: number) => {
      trial.set(n);
      for (const [i, c] of r.nu) trial[i] += c * x;
      if (acid && wet) { const h = speciate(sys, trial, v.T, guess); if (h) guess = h; }
      const g = anyGas ? gasOf(v, trial) : g0;
      let q = 0;
      for (const [i, c] of r.nu) if (sys.phase[i] !== "s" && i !== W) q += c * Math.log(Math.max(1e-280, activity(i, trial, V, g, openGas)));
      return Math.max(-400, Math.min(400, q - want));
    };
    const f0 = off(0);
    if (Math.abs(f0) < 1e-9) return 0;
    if (f0 > 0) { hi = 0; if (lo >= 0) return 0; } else { lo = 0; if (hi <= 0) return 0; }
    let a = lo, b = hi, fa = f0 > 0 ? off(lo) : f0, fb = f0 > 0 ? f0 : off(hi);
    if (fa >= 0) return a; if (fb <= 0) return b;
    // Bisection with regula falsi steps (Illinois); F rises with extent.
    for (let it = 0; it < 90 && b - a > 1e-15 * Math.max(1e-6, Math.abs(a) + Math.abs(b)); it++) {
      let x = it % 3 === 2 ? (a + b) / 2 : b - (fb * (b - a)) / (fb - fa);
      if (!(x > a && x < b)) x = (a + b) / 2;
      const fx = off(x);
      if (Math.abs(fx) < 1e-10) return x;
      if (fx < 0) { a = x; fa = fx; if (it % 3 !== 2) fb *= 0.5; } else { b = x; fb = fx; if (it % 3 !== 2) fa *= 0.5; }
    }
    return (a + b) / 2;
  }
  const lit = (v: Vessel) => cfg(v.id, "ignite") === true || v.T > 500 || attachedTo(v.id, "burner").some((b) => cfg(b, "on") === true);

  function rates(v: Vessel, list: Rx[], n: Float64Array): number[] {
    const V = liquidL(sys, n), g = gasOf(v, n), T = K(v.T);
    return list.map((r) => {
      const inGas = r.orders.length > 0 && r.orders.every(([i]) => sys.phase[i] === "g"), vol = inGas ? (g.closed ? g.headL + g.collL : 0) : V;
      if (vol <= 0) return 0;
      const conc = (i: number) => Math.max(0, n[i]) / vol;
      let k = (r.k ?? 0) * Math.exp(((-(r.Ea ?? 0) * 1000) / R) * (1 / T - 1 / T0));
      if (r.cat) k *= 1 + r.cat.factor * (r.cat.grams ? n[r.cat.i] * sys.M[r.cat.i] : conc(r.cat.i));
      for (const [i, o] of r.orders) if (sys.phase[i] !== "s" && i !== W) k *= Math.pow(o < 0 ? Math.max(1e-9, conc(i)) : conc(i), o);
      for (const [i, c] of r.nu) if (c < 0 && i !== W) { // a reactant the rate law leaves out still has to be there
        const inLaw = r.orders.some(([j, o]) => j === i && o > 0 && sys.phase[i] !== "s");
        if (!inLaw) { const a = i === H || i === OH ? conc(i) / (conc(i) + 1e-6) : Math.max(0, n[i]) / (Math.max(0, n[i]) + 1e-9); k *= a; }
      }
      if (r.K !== undefined) { let q = 0; for (const [i, c] of r.nu) if (sys.phase[i] !== "s" && i !== W) q += c * Math.log(Math.max(1e-280, sys.phase[i] === "g" ? n[i] * g.per : conc(i))); k *= 1 - Math.exp(Math.min(50, q - lnK(r, v.T))); }
      return k * vol;
    });
  }
  function kinetics(v: Vessel, h: number): number {
    const list = rx.filter((r) => r.type === "kinetic" && r.nu.every(([i, c]) => c > 0 || (r.K !== undefined ? true : has(v, i, 1e-12))));
    if (!list.length) return 0;
    let left = h, q = 0;
    const work = new Float64Array(N);
    for (let guard = 0; left > 1e-12 && guard < 400; guard++) {
      const now = rates(v, list, v.n);
      if (now.every((x) => Math.abs(x) < 1e-16)) break;
      const watts = Math.abs(now.reduce((s, x, j) => s + x * (list[j].dH ?? 0) * 1000, 0)), step = Math.min(left, watts > 0 ? Math.max(1e-3, (2 * heatCap(v)) / watts) : left);
      const lim = list.map((r) => { let m = Infinity; for (const [i, c] of r.nu) if (c < 0) { const a = i === H || i === OH ? available(v, i) + v.n[W] * 1e-9 : sys.famOf[i] >= 0 ? moles(v.n, sys.fams[sys.famOf[i]].m) : v.n[i]; m = Math.min(m, a / -c); } return Math.max(1e-12, Number.isFinite(m) ? m : 1e-6); });
      let guess = v.h;
      const f = (y: number[]) => {
        work.set(v.n);
        list.forEach((r, j) => { for (const [i, c] of r.nu) work[i] += c * y[j]; });
        const s = speciate(sys, work, v.T, guess); if (s) guess = s;
        return rates(v, list, work);
      };
      const y = ros2(f, list.map(() => 0), step, lim);
      // never use more than there is
      let scale = 1;
      const use = new Map<number, number>();
      list.forEach((r, j) => { for (const [i, c] of r.nu) if (i !== H && i !== OH && i !== W) { const key = sys.famOf[i] >= 0 ? N + sys.famOf[i] : i; use.set(key, (use.get(key) ?? 0) + c * y[j]); } });
      for (const [key, d] of use) if (d < 0) { const a = key >= N ? moles(v.n, sys.fams[key - N].m) : v.n[key]; if (a + d < 0) scale = Math.min(scale, a / -d); }
      let qs = 0;
      list.forEach((r, j) => { qs += run(v, r, y[j] * scale); });
      qs += settle(v);
      heat(v, qs); q += qs; left -= step;
    }
    return q;
  }

  function react(v: Vessel, h: number) {
    v.bubble = 0;
    let q = 0, moved = 0;
    kinetics(v, h);
    // Reactions without a rate law run until something is used up
    for (const r of rx) if (r.type === "complete") {
      if (r.ignite && !lit(v)) continue;
      if (r.aqueous && r.nu.some(([i, c]) => c < 0 && sys.phase[i] === "aq") && v.n[W] <= 0) continue;
      let max = Infinity;
      for (const [i, c] of r.nu) if (c < 0) max = Math.min(max, available(v, i) / -c);
      if (!(max > 1e-13) || !Number.isFinite(max)) continue;
      const x = max * Math.exp(-h / TAU_MIX) < 1e-8 ? max : max * (1 - Math.exp(-h / TAU_MIX));
      const dq = run(v, r, x) + settle(v);
      moved += x; q += dq;
    }
    // Equilibria. Slow ones (dissolving, gas exchange) move part of the way; fast ones settle fully.
    const eq = rx.filter((r) => r.type === "equilibrium" && (r.nu.every(([i, c]) => c > 0 || has(v, i, 1e-14)) || r.nu.every(([i, c]) => c < 0 || has(v, i, 1e-14))));
    const stir = attachedTo(v.id, "stirrer").some((s) => cfg(s, "on") === true) ? 4 : 1;
    const slow = (r: Rx, x: number) => { const t = r.tau[x > 0 ? 0 : 1] / stir; return t > 0 ? 1 - Math.exp(-h / t) : 1; };
    for (let sweep = 0; sweep < 60; sweep++) {
      let big = 0;
      for (const r of eq) {
        if (sweep && r.tau[0] + r.tau[1] > 0 && r.tau[1] > 0) continue;
        const x0 = extent(v, r), x = x0 * (sweep ? (r.tau[x0 > 0 ? 0 : 1] ? 0 : 1) : slow(r, x0));
        if (Math.abs(x) < 1e-15) continue;
        q += run(v, r, x) + settle(v);
        big = Math.max(big, Math.abs(x)); moved += Math.abs(x);
      }
      if (big < 1e-12) break;
    }
    heat(v, q);
    return moved;
  }

  // ---------- electricity ----------
  type Half = { E: number; run: (e: number) => number; name: string }; // run(moles of electrons) returns electrons actually used
  function electrolyse(h: number) {
    for (const [ps, t] of targets) {
      if (objs.get(ps)?.kind !== "power_supply") continue;
      current.set(ps, 0);
      const v = t ? vessels.get(t) : undefined;
      if (!v || v.kind !== "electrolysis_cell" || cfg(ps, "on") !== true || v.n[W] < 1e-6) continue;
      const V = liquidL(sys, v.n), c = (i: number) => v.n[i] / V, pH = -Math.log10(Math.max(1e-16, c(H)));
      const change = (list: [number, number][], per: number) => (e: number) => { const x = e / per; let m = x; for (const [i, k] of list) if (k < 0 && i !== H && i !== OH && i !== W) m = Math.min(m, (sys.famOf[i] >= 0 ? moles(v.n, sys.fams[sys.famOf[i]].m) : v.n[i]) / -k); for (const [i, k] of list) { v.n[i] += k * m; if (sys.phase[i] === "g" && k > 0) { v.evolved[i] += k * m; v.bubble += k * m; } } return m * per; };
      const at = (id: string) => sys.index.get(id);
      const cath: Half[] = [{ E: -0.0592 * pH - 0.5, name: "hydrogen", run: change([[W, -2], [OH, 2], [at("H2")!, 1]], 2) }];
      const an: Half[] = [{ E: 1.229 - 0.0592 * pH + 0.6, name: "oxygen", run: change([[W, -2], [H, 4], [O2, 1]], 4) }];
      for (const s of sys.info) if (s.electrode && at(s.id) !== undefined && at(s.electrode.ion) !== undefined) {
        const ion = at(s.electrode.ion)!, total = sys.famOf[ion] >= 0 ? moles(v.n, sys.fams[sys.famOf[ion]].m) : v.n[ion];
        if (total / V > 1e-7) cath.push({ E: nernst(s.electrode.E0, s.electrode.n, total / V, v.T), name: s.name, run: change([[ion, -1], [at(s.id)!, 1]], s.electrode.n) });
        if (s.id === cfg(v.id, "anode") && v.n[at(s.id)!] > 1e-9) an.push({ E: nernst(s.electrode.E0, s.electrode.n, Math.max(1e-6, total / V), v.T), name: s.name, run: change([[at(s.id)!, -1], [ion, 1]], s.electrode.n) });
      }
      const Cl = at("Cl_m"), I = at("I_m");
      if (Cl !== undefined && c(Cl) > 1e-6) an.push({ E: 1.358 - 0.0257 * Math.log(c(Cl)), name: "chlorine", run: change([[Cl, -2], [at("Cl2")!, 1]], 2) });
      if (I !== undefined && c(I) > 1e-6) an.push({ E: 0.5355 - 0.0257 * Math.log(c(I)), name: "iodine", run: change([[I, -2], [at("I2_aq")!, 1]], 2) });
      cath.sort((a, b) => b.E - a.E); an.sort((a, b) => a.E - b.E);
      const need = an[0].E - cath[0].E, volts = cnum(ps, "volts", 9), amps = cnum(ps, "amps", 1);
      if (volts <= need) { say({ level: "info", area: "invalid", code: "volts-low", message: `${label(ps)}: ${volts} V is too little to drive this cell. It needs more than about ${need.toFixed(1)} V.`, where: { object: ps } }); continue; }
      const e = (amps * h) / F, used = Math.min(cath[0].run(e), an[0].run(e));
      if (used < e * 0.999) say({ level: "info", area: "limit", code: "electrode-spent", message: `${label(v.id)}: one electrode reaction ran out of material during a step.`, where: { object: v.id } });
      current.set(ps, amps);
      heat(v, settle(v)); v.quiet = false;
    }
  }

  // ---------- one small step ----------
  function tick(h: number) {
    for (const v of vessels.values()) {
      v.boiling = false;
      // heat in and out
      const cover = v.kind === "foam_cup" ? cnum(v.id, "leak", 0.02) * (cfg(v.id, "lid") === false ? 6 : 1) : (app(v.id)?.loss ?? 0.3);
      let G = cover, pull = cover * ambient.tempC, P = 0;
      for (const [k, t] of targets) if (t === v.id && cfg(k, "on") === true) {
        const kind = objs.get(k)!.kind;
        if (kind === "hot_plate") { const g = cnum(k, "G", 1.5), Tp = Math.max(cnum(k, "tempC", 200), v.T); G += g; pull += g * Tp; }
        else if (kind === "water_bath" || kind === "ice_bath") { const g = cnum(k, "G", 5); G += g; pull += g * (kind === "ice_bath" ? 0 : cnum(k, "tempC", 40)); }
        else if (kind === "burner") P += cnum(k, "power", 150);
        else if (kind === "spirit_burner") P += burnFuel(k, h);
      }
      const C = heatCap(v);
      if (v.hold !== null) v.T = v.hold;
      else if (C > 0.01) {
        const Teq = (pull + P) / G, dT = (Teq - v.T) * (1 - Math.exp((-G * h) / C));
        if (Math.abs(dT) > 1e-9) { const was = v.T; heat(v, dT * C); if (Math.abs(v.T - was) > 1e-4) v.quiet = false; }
      } else if (moles(v.n, sys.gases) > 0 || C > 0) v.T = ambient.tempC;
      melt(v, h);
    }
    electrolyse(h);
    for (const v of vessels.values()) {
      if (!v.quiet) { const T1 = v.T, moved = react(v, h); v.quiet = moved < 1e-12 && Math.abs(v.T - T1) < 1e-6 && v.bubble < 1e-13 && !rx.some((r) => r.type === "kinetic" && r.nu.every(([i, c]) => c > 0 || has(v, i, 1e-12))); }
      else v.bubble = 0;
      const g = gasOf(v), rate = (v.bubble * 24000) / h; // mL of gas per second
      v.bubble = Math.min(1, rate / (0.4 + 0.02 * liquidL(sys, v.n) * 1000));
      if (!g.closed) {
        const f = 1 - Math.exp(-h / TAU_LEAVE);
        for (const i of sys.gases) if (v.n[i] > 0) { const x = v.n[i] < 1e-10 ? v.n[i] : v.n[i] * f; v.n[i] -= x; room[i] += x; toxic(v, i); }
      } else pressureCheck(v, g);
      checkMissing(v);
    }
    time += h;
  }
  function burnFuel(k: string, h: number): number {
    const b = vessels.get(k), r = rx.find((q) => q.ignite && b && q.nu.some(([i, c]) => c < 0 && sys.phase[i] === "l" && b.n[i] > 0));
    if (!b) return 0;
    if (!r || r.dH === null) { say({ level: "warning", area: "limit", code: "no-fuel-reaction", message: `${label(k)}: turn on the burning reaction for its fuel, or it gives no heat.`, where: { object: k } }); return 0; }
    const [fuel, c] = r.nu.find(([i, q]) => q < 0 && sys.phase[i] === "l")!, x = Math.min(b.n[fuel] / -c, ((cnum(k, "rate", 0.5) / 60) * h) / sys.M[fuel] / -c);
    for (const [i, q] of r.nu) if (i === fuel) b.n[i] += q * x; else room[i] += q * x;
    return ((-x * r.dH * 1000) / h) * (cnum(k, "efficiency", 40) / 100);
  }
  const TOXIC: Record<string, string> = { Cl2: "chlorine", H2S: "hydrogen sulfide", SO2: "sulfur dioxide", NO2: "nitrogen dioxide", CO: "carbon monoxide", NH3_g: "ammonia" };
  function toxic(v: Vessel, i: number) {
    const name = TOXIC[sys.key[i]];
    if (name && v.evolved[i] > 1e-5) say({ level: "warning", area: "hazard", code: `toxic-gas-${sys.key[i]}`, message: `${label(v.id)} is releasing ${name}, a toxic gas. In a real lab this needs a fume hood.`, where: { object: v.id } });
  }
  function pressureCheck(v: Vessel, g: Gas) {
    const id = g.coll ?? v.id, max = Math.min(app(v.id)?.maxAtm ?? 1.5, g.coll ? (app(g.coll)?.maxAtm ?? 99) : 99);
    if (g.P > max + 0.02 && g.P > ambient.pressureAtm * 1.02) say({ level: "warning", area: "hazard", code: "overpressure", message: `${label(v.id)} passed ${g3(max)} atm. In a real lab it could burst or shoot its stopper.`, where: { object: v.id } });
    if (g.P > LIMITS.gas) say({ level: "warning", area: "limit", code: "gas-not-ideal", message: `${label(id)} is above ${LIMITS.gas} atm, where real gases stop following the ideal gas law.`, where: { object: id } });
  }
  function checkMissing(v: Vessel) {
    const key = sys.key.reduce((s, _, i) => (v.n[i] > 1e-9 ? s + i + "," : s), "") + (v.n[W] > 0 ? Math.round(-3 * Math.log10(Math.max(1e-15, v.h || 1e-15))) : "");
    if (key === v.missingKey) return;
    v.missingKey = key;
    const m = missingReactions(sys, v.n, v.T)[0];
    v.missing = m?.message ?? null;
    if (m) say({ level: "warning", area: "limit", code: `missing-reaction-${m.id}`, message: `${label(v.id)}: ${m.message}`, where: { object: v.id } });
  }

  // ---------- reading instruments ----------
  function read(id: string): Reading {
    const o = objs.get(id), a = o && APPARATUS[o.kind];
    if (!o || !a?.measures) return fail("This isn't an instrument.");
    const dp = Math.max(0, Math.round(cnum(id, "dp", a.measures.dp))), ok = (value: number, unit = a.measures!.unit): Reading => { const t = value.toFixed(dp); return { ok: true, value, unit, text: Number(t) === 0 ? t.replace("-", "") : t.replace("-", "−") }; };
    if (o.kind === "stopwatch") return ok(time);
    const t = targets.get(id), v = t ? vessels.get(t) : undefined;
    if (!t) return fail(`Put ${o.kind === "balance" ? "something on the balance" : `the ${a.name.toLowerCase()} in something`} first.`);
    const no = (why: string, code: string): Reading => { say({ level: "warning", area: "limit", code, message: `${label(id)}: ${why}`, where: { object: id } }); return fail(why); };
    if (o.kind === "power_supply") return v ? ok(current.get(id) ?? 0) : fail("Connect it to an electrolysis cell.");
    if (!v) return fail(`${label(t)} has no contents to measure.`);
    const V = liquidL(sys, v.n), wet = v.n[W] > 1e-6 && V > 1e-6;
    const organic = sys.liquids.reduce((s, i) => (i === W ? s : s + (v.n[i] * sys.M[i]) / (sys.info[i].density ?? 1) / 1000), 0);
    const dryReason = V > 1e-6 ? "Only water solutions are modeled for this reading." : "There is no liquid in it.";
    switch (o.kind) {
      case "balance": {
        const inside = contentsG(v), coll = collectorOf(v.id);
        return ok(inside + (cfg(id, "mode") === "total" ? (app(t)?.tare ?? 0) + (coll ? (app(coll)?.tare ?? 0) : 0) : 0));
      }
      case "thermometer": return v.stopT ? no(v.stopT, "temperature-unknown") : v.missing ? no(v.missing, "missing-reaction") : ok(v.T);
      case "ph_meter": {
        if (!wet) return no(dryReason, "ph-no-water");
        if (organic / V > 0.1) return no("pH is only modeled in water, and this mix is more than 10% other liquids.", "ph-organic");
        if (v.missing) return no(v.missing, "missing-reaction");
        const I = ionicStrength(sys, v.n, V);
        if (I > LIMITS.pH) return no(`Too concentrated: pH is modeled up to an ionic strength of 1 mol/L, and this is ${g3(I)}. Dilute it.`, "ph-strong");
        if (v.T < 0 || v.T > 100) return no("pH is modeled between 0 and 100 °C.", "ph-temperature");
        return ok(-Math.log10(v.h));
      }
      case "conductivity_meter": {
        if (!wet) return no(dryReason, "cond-no-water");
        if (v.missing) return no(v.missing, "missing-reaction");
        const I = ionicStrength(sys, v.n, V);
        if (I > LIMITS.conductivity) return no(`Too concentrated: conductivity is modeled up to 0.1 mol/L of ions, and this is ${g3(I)}. Dilute it.`, "cond-strong");
        let k = 0;
        for (const i of sys.aq) { const c = v.n[i] / V; if (!sys.z[i] || c < 1e-9) continue; const l = sys.info[i].lambda; if (l === undefined) { if (c > 1e-5) return no(`There is no conductivity data for ${sys.info[i].name}.`, "cond-no-data"); continue; } k += l * c; }
        return ok(k);
      }
      case "pressure_gauge": {
        const g = gasOf(v), u = String(cfg(id, "unit") ?? "atm"), f = u === "kPa" ? 101.325 : u === "mmHg" ? 760 : 1;
        if (v.missing) return no(v.missing, "missing-reaction");
        if (g.closed && v.stopT) return no(v.stopT, "temperature-unknown");
        if (g.P > LIMITS.gas) return no(`Above ${LIMITS.gas} atm real gases stop following the ideal gas law, so this isn't modeled.`, "gas-not-ideal");
        const cold = sys.gases.find((i) => v.n[i] * g.per > 0.05 && sys.info[i].bp !== undefined && v.T < sys.info[i].bp! && g.closed);
        if (cold !== undefined) return no(`${sys.info[cold].name} would turn to liquid at this temperature, which isn't modeled.`, "gas-condenses");
        return ok(g.P * f, u);
      }
      case "gas_readout": {
        if (v.missing) return no(v.missing, "missing-reaction");
        const which = String(cfg(id, "gas") ?? "all"), g = gasOf(v);
        if (which !== "all") { const i = sys.index.get(which); return ok(i === undefined ? 0 : (v.evolved[i] * R_LATM * K(ambient.tempC) * 1000) / ambient.pressureAtm); }
        if (isCollector(v.kind)) { const on = targets.get(v.id); return ok((on && vessels.has(on) ? gasOf(vessels.get(on)!).collL : g.headL) * 1000); }
        if (g.coll) return ok(g.collL * 1000);
        return g.closed ? ok(g.headL * 1000) : fail("The gas escapes into the room. Attach a gas syringe or balloon to catch it.");
      }
      case "volume_readout": return ok(cfg(id, "shows") === "out" ? v.given : V * 1000);
      case "colorimeter": {
        if (!wet) return no(dryReason, "color-no-water");
        if (v.missing) return no(v.missing, "missing-reaction");
        const nm = cnum(id, "nm", 447), path = cnum(id, "path", 1), own = String(cfg(id, "epsilonOf") ?? ""), eps = cnum(id, "epsilon", 0);
        if (sys.solids.some((i) => i !== ICE && !v.placed[i] && v.n[i] * sys.M[i] > 1e-4)) return no("The sample is cloudy. Filter it first: scattered light isn't modeled.", "color-cloudy");
        let A = 0;
        for (const i of sys.aq) {
          const c = v.n[i] / V, s = sys.info[i];
          if (c < 1e-10) continue;
          if (own && s.id === own && eps > 0) { A += eps * c * path; continue; }
          const at = s.eps?.find(([w]) => Math.abs(w - nm) <= 8);
          if (at) A += at[1] * c * path;
          else if (s.indicator || s.id === "starch" || (s.color && c / (s.tint ?? 0.05) > 0.002)) return no(`There is no absorption data for ${s.name} at ${nm} nm.${s.eps ? ` Set the meter to ${s.eps.filter(([, e]) => e > 0).map(([w]) => w).join(" or ")} nm.` : ""}`, "color-no-data");
        }
        if (A > LIMITS.absorbance) return no("Too dark to read: absorbance is above 3. Dilute the sample.", "color-dark");
        return cfg(id, "shows") === "T" ? ok(100 * Math.pow(10, -A), "%") : ok(A);
      }
      case "voltmeter": {
        const other = String(cfg(id, "black") ?? ""), u = vessels.get(other);
        if (!u || v.kind !== "half_cell" || u.kind !== "half_cell") return fail("Connect the red lead to one half-cell and the black lead to another.");
        const bridge = [...targets].some(([k, x]) => objs.get(k)?.kind === "salt_bridge" && ((x === t && cfg(k, "other") === other) || (x === other && cfg(k, "other") === t)));
        if (!bridge) return fail("There is no salt bridge, so the circuit is open.");
        const E: number[] = [];
        for (const c of [v, u]) {
          if (c.missing) return no(c.missing, "missing-reaction");
          const m = sys.lookup[String(cfg(c.id, "electrode"))], el = m?.electrode, vol = liquidL(sys, c.n);
          if (!el) return no(`There is no electrode data for ${m?.name ?? "this metal"}.`, "cell-no-data");
          const ion = sys.index.get(el.ion)!, conc = vol > 0 ? (sys.famOf[ion] >= 0 ? moles(c.n, sys.fams[sys.famOf[ion]].m) : c.n[ion]) / vol : 0;
          if (conc < 1e-7) return no(`${label(c.id)} has no ${sys.info[ion].name.toLowerCase()} in it, so its voltage isn't defined.`, "cell-no-ion");
          if (ionicStrength(sys, c.n, vol) > 6) return no(`${label(c.id)} is too concentrated for the Nernst equation used here.`, "cell-strong");
          E.push(nernst(el.E0, el.n, conc, c.T));
        }
        if (Math.abs(v.T - 25) > 25 || Math.abs(u.T - 25) > 25) return no("Standard potentials are for 25 °C. This cell is too far from that.", "cell-temperature");
        return ok(E[0] - E[1]);
      }
    }
    return fail("This instrument isn't modeled.");
  }
  function contentsG(v: Vessel): number { let g = -v.airG; for (let i = 0; i < N; i++) g += v.n[i] * sys.M[i]; if (v.kind === "half_cell" || v.kind === "electrolysis_cell") return g; return Math.abs(g) < 1e-12 ? 0 : g; }

  function vessel(id: string): VesselState | null {
    const v = vessels.get(id), o = objs.get(id);
    if (!v || !o) return null;
    const V = liquidL(sys, v.n), on = isCollector(v.kind) ? targets.get(id) : null, host = on ? vessels.get(on) : undefined, g = gasOf(host ?? v);
    const col = liquidColor(sys, v.n, V, v.h);
    const metals = v.kind === "half_cell" ? [String(cfg(id, "electrode"))] : v.kind === "electrolysis_cell" ? [String(cfg(id, "cathode")), String(cfg(id, "anode"))] : [];
    const solids = sys.solids.filter((i) => v.n[i] * sys.M[i] > 1e-6).map((i) => ({ sp: sys.key[i], g: v.n[i] * sys.M[i], color: drawColor(sys.info[i]), formed: !v.placed[i], electrode: metals.includes(sys.key[i]) }));
    const formed = solids.filter((s) => s.formed && !s.electrode).sort((a, b) => b.g - a.g)[0], fine = solids.filter((s) => s.formed && !s.electrode && s.sp !== "H2O_s").reduce((s, x) => s + x.g, 0);
    const evolvedMl: Record<string, number> = {};
    for (const i of sys.gases) if (v.evolved[i] > 1e-9) evolvedMl[sys.key[i]] = (v.evolved[i] * R_LATM * K(ambient.tempC) * 1000) / ambient.pressureAtm;
    let tinted: { c: string; w: number } | null = null;
    for (const i of sys.gases) { const c = sys.info[i].color; if (c && v.n[i] > 1e-6 && (!tinted || v.n[i] > tinted.w)) tinted = { c, w: v.n[i] }; }
    const pHNow: Reading = v.n[W] > 1e-6 && V > 1e-6 ? (v.missing ? fail(v.missing) : ionicStrength(sys, v.n, V) > LIMITS.pH ? fail("Too concentrated for the pH model.") : { ok: true, value: -Math.log10(v.h), unit: "", text: (-Math.log10(v.h)).toFixed(2) }) : fail("There is no water in it.");
    return {
      volumeMl: V * 1000, tempC: v.T, pressureAtm: g.P, pH: pHNow, massG: contentsG(v),
      species: sys.key.map((_, i) => i).filter((i) => v.n[i] > 1e-12).map((i) => ({ sp: sys.key[i], phase: sys.phase[i], mol: v.n[i], ...((sys.phase[i] === "aq" || sys.phase[i] === "l") && V > 0 && { conc: v.n[i] / V }), ...(sys.phase[i] === "g" && g.closed && g.headL + g.collL > 0 && { conc: v.n[i] / (g.headL + g.collL) }) })),
      color: col.hex, opacity: col.opacity, gasMl: isCollector(v.kind) ? (host ? g.collL : g.headL) * 1000 : g.closed ? (g.coll ? g.collL : g.headL) * 1000 : 0,
      bubbling: v.boiling ? 1 : v.bubble, precipitate: formed ? { sp: formed.sp, g: formed.g, color: formed.color } : null, capacityMl: capL(v) * 1000,
      cloud: V > 0 ? Math.min(1, fine / (V * 1000) / 0.004) : 0, boiling: v.boiling, closed: g.closed, gasColor: tinted?.c ?? null, solids: solids.map(({ sp, g: m, color }) => ({ sp, g: m, color })), evolvedMl,
    };
  }

  // ---------- what a student can do ----------
  function transfer(fromId: string, toId: string, amount: number): { ok: boolean; moved: number; reason?: string } {
    const a = vessels.get(fromId), b = vessels.get(toId), no = (reason: string) => ({ ok: false, moved: 0, reason });
    if (!a || !b) return no("Those two can't share contents.");
    if (a === b || !(amount > 0)) return no("Nothing to move.");
    const ga = gasOf(a);
    if (a.sealed) return no(`Open ${label(fromId)} first.`);
    if (b.sealed) return no(`Open ${label(toId)} first.`);
    const volA = liquidL(sys, a.n) * 1000, volB = liquidL(sys, b.n) * 1000, gasOnly = isCollector(a.kind);
    let f: number, moved: number, list: number[];
    if (gasOnly) {
      const mL = ga.headL * 1000;
      if (moles(a.n, sys.gases) < 1e-9) return no(`${label(fromId)} is empty.`);
      moved = Math.min(amount, mL); f = mL > 0 ? moved / mL : 0; list = sys.gases;
      if (cfg(fromId, "plunger") === "set") configs.get(fromId)!.volumeMl = Math.max(1, mL - moved);
    } else if (volA > 1e-6) {
      const room4 = capL(b) * 1000 - volB;
      if (isCollector(b.kind)) return no(`${label(toId)} holds gas, not liquid.`);
      if (room4 < 1e-6) return no(`${label(toId)} is full.`);
      moved = Math.min(amount, volA, room4); f = moved / volA; if (volA - moved < 1e-6) f = 1;
      list = [...sys.liquids, ...sys.aq, ...sys.solids.filter((i) => !a.placed[i] || b.kind === "filter_funnel")];
    } else {
      const metal = new Set([a.kind === "half_cell" ? sys.index.get(String(cfg(fromId, "electrode"))) : -1]);
      list = sys.solids.filter((i) => !metal.has(i));
      const g = list.reduce((s, i) => s + a.n[i] * sys.M[i], 0);
      if (g < 1e-6) return no(`${label(fromId)} is empty.`);
      if (isCollector(b.kind)) return no(`${label(toId)} holds gas, not solids.`);
      moved = Math.min(amount, g); f = moved / g; if (g - moved < 1e-6) f = 1;
    }
    // energy travels with the matter
    const Ca = heatCap(a), Cb = heatCap(b), empty = Cb - (app(toId)?.heatCap ?? 0) < 1e-9 && Cb < 1;
    let Cm = 0;
    const wasIceT = a.T;
    for (const i of list) {
      const x = a.n[i] * f;
      if (!x) continue;
      a.n[i] = f === 1 ? 0 : a.n[i] - x; b.n[i] += x; Cm += x * sys.Cp[i];
      if (sys.phase[i] === "s") b.placed[i] = b.placed[i] || a.placed[i] || b.kind === "filter_funnel";
    }
    if (Cm > 0) b.T = empty ? wasIceT : (Cb * b.T + Cm * wasIceT) / (Cb + Cm);
    if (a.stopT && Ca) stopT(b, a.stopT);
    a.given += moved; a.quiet = b.quiet = false;
    if (b.hold !== null) b.T = b.hold;
    const q = settle(b); heat(b, q);
    // a filter passes the liquid on at once
    if (b.kind === "filter_funnel") { const t = targets.get(toId), c = t ? vessels.get(t) : undefined; if (c) { const vol = liquidL(sys, b.n) * 1000, room5 = Math.max(0, capL(c) * 1000 - liquidL(sys, c.n) * 1000), k = vol > 0 ? Math.min(1, room5 / vol) : 0, C1 = heatCap(c); let C2 = 0; for (const i of [...sys.liquids, ...sys.aq]) { const x = b.n[i] * k; b.n[i] -= x; c.n[i] += x; C2 += x * sys.Cp[i]; } if (C2 > 0) c.T = (C1 * c.T + C2 * b.T) / (C1 + C2); c.quiet = false; heat(c, settle(c)); checkMissing(c); } }
    checkMissing(a); checkMissing(b);
    return { ok: true, moved };
  }
  function attach(objectId: string, targetId: string | null): { ok: boolean; reason?: string } {
    const o = objs.get(objectId);
    if (!o) return { ok: false, reason: "That object isn't here." };
    if (targetId !== null && !objs.has(targetId)) return { ok: false, reason: "That object isn't here." };
    const was = targets.get(objectId) ?? null;
    if (was === targetId) return { ok: true };
    if (isCollector(o.kind)) {
      const c = vessels.get(objectId)!;
      if (was && vessels.has(was)) { // takes its gas with it
        const v = vessels.get(was)!, g = gasOf(v), share = v.n && g.collL > 0 ? (g.collL / K(ambient.tempC)) / (g.collL / K(ambient.tempC) + g.headL / K(v.T)) : 0;
        for (const i of sys.gases) { const x = v.n[i] * share; v.n[i] -= x; c.n[i] += x; }
        targets.set(objectId, null);
        c.T = ambient.tempC;
        if (!v.sealed) openUp(v);
        v.quiet = false;
      }
      if (targetId) {
        const v = vessels.get(targetId);
        if (!v || !["s", "l", "aq"].some((p) => app(targetId)?.holds?.includes(p as "s")) || isCollector(v.kind)) return { ok: false, reason: `${label(objectId)} doesn't fit on that.` };
        if (collectorOf(targetId)) return { ok: false, reason: `${label(targetId)} already has something on it.` };
        targets.set(objectId, targetId);
        v.sealed = false;
        closeWithAir(v);
        for (const i of sys.gases) { v.n[i] += c.n[i]; c.n[i] = 0; }
        v.quiet = false;
      }
      return { ok: true };
    }
    targets.set(objectId, targetId);
    if (targetId) { const v = vessels.get(targetId); if (v) v.quiet = false; }
    return { ok: true };
  }
  function seal(objectId: string, on: boolean): { ok: boolean; reason?: string } {
    const v = vessels.get(objectId);
    if (!v || !APPARATUS[v.kind]?.sealable) return { ok: false, reason: "That can't be closed." };
    if (v.sealed === on) return { ok: true };
    v.sealed = on; v.quiet = false;
    if (on) closeWithAir(v); else if (!collectorOf(objectId)) openUp(v);
    return { ok: true };
  }
  function applyParam(p: ParamDef, value: number, first = false) {
    const b = p.bind;
    if (b.to === "ambient") ambient[b.field] = value;
    else if (b.to === "config") { const c = configs.get(b.id); if (c) c[b.key] = typeOf(b.id, b.key, value); const t = targets.get(b.id), v = vessels.get(b.id) ?? (t ? vessels.get(t) : undefined); if (v) v.quiet = false; }
    else if (b.to === "reaction") { const r = rx.find((x) => x.id === b.id); if (r) r[b.field] = value; }
    else if (b.to === "content") { const key = `${b.id}.${b.index}`; overrides.set(key, { ...overrides.get(key), [b.field]: value }); const v = vessels.get(b.id), o = objs.get(b.id); if (!first && v && o) { for (let i = 0; i < N; i++) room[i] += v.n[i]; fill(v, o); checkMissing(v); } }
    else if (b.to === "object") {
      const v = vessels.get(b.id), kind = objs.get(b.id)?.kind ?? "";
      if (b.field === "sealed") seal(b.id, value !== 0);
      else if (b.field === "tempC") { if (!v) { const c = configs.get(b.id); if (c) c.tempC = value; } else { v.T = value; v.quiet = false; if (isGasOnly(v)) v.hold = value; } }
      else if (v) {
        if (kind === "gas_syringe") Object.assign(configs.get(b.id)!, { plunger: "set", volumeMl: value });
        else if (kind === "rigid_vessel") { const L = liquidL(sys, v.n) * 1000; v.cap = Math.max(value, L + 1); }
        else { const L = liquidL(sys, v.n) * 1000; if (L > 0) { const k = value / L; for (const i of [...sys.liquids, ...sys.aq]) { room[i] += v.n[i] * (1 - k); v.n[i] *= k; } } }
        v.quiet = false;
      }
    }
    for (const v of vessels.values()) v.quiet = false;
  }

  build();
  return {
    get time() { return time; },
    step(dt) {
      if (!(dt > 0) || !Number.isFinite(dt)) return;
      const parts = Math.min(40, Math.max(1, Math.ceil(dt / 0.5)));
      for (let i = 0; i < parts; i++) tick(dt / parts);
    },
    transfer, attach, seal, read, vessel,
    setParam(id, value) { const p = params.get(id); if (!p) return; const v = typeof value === "boolean" ? (value ? 1 : 0) : value; if (!Number.isFinite(v)) return; values.set(id, v); applyParam(p, v); },
    param: (id) => values.get(id) ?? NaN,
    setConfig(objectId, key, value) { const c = configs.get(objectId); if (!c) return; c[key] = value; for (const v of vessels.values()) v.quiet = false; },
    config: (objectId, key) => cfg(objectId, key),
    target: (objectId) => targets.get(objectId) ?? null,
    issues: () => [...found.values()],
    totals() {
      const elements: Record<string, number> = {};
      let charge = 0;
      for (const list of [room, ...[...vessels.values()].map((v) => v.n)]) for (let i = 0; i < N; i++) if (list[i]) { charge += list[i] * sys.z[i]; for (const [el, k] of Object.entries(sys.parsed[i]?.elements ?? {})) elements[el] = (elements[el] ?? 0) + k * list[i]; }
      return { elements, charge };
    },
    reset: build,
    snapshot(): SimSnapshot {
      return { json: JSON.stringify({ time, ambient, rx: rx.map((r) => [r.k, r.K, r.Ea, r.dH]), vessels: [...vessels].map(([k, v]) => [k, { ...v, n: [...v.n], evolved: [...v.evolved] }]), configs: [...configs], targets: [...targets], values: [...values], room: [...room], found: [...found], overrides: [...overrides], current: [...current] }) };
    },
    restore(s) {
      const d = JSON.parse(s.json);
      time = d.time; ambient = d.ambient; rx.forEach((r, i) => { const [k, k2, ea, dh] = d.rx[i]; r.k = k ?? undefined; r.K = k2 ?? undefined; r.Ea = ea ?? undefined; r.dH = dh; });
      vessels = new Map(d.vessels.map(([k, v]: [string, Vessel]) => [k, { ...v, n: Float64Array.from(v.n), evolved: Float64Array.from(v.evolved) }]));
      configs = new Map(d.configs); targets = new Map(d.targets); values = new Map(d.values); room = Float64Array.from(d.room); found = new Map(d.found); overrides = new Map(d.overrides); current = new Map(d.current);
    },
  };
}
