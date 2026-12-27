import { liquidL } from "./physics";
import { REACTIONS } from "./reactions";
import { K, R, T0, heatOfReaction, type System } from "./system";
import type { ReactionInfo } from "./types";
import { prettyFormula } from "./formula";

// Finds chemistry that should happen in a container but that this lab has not switched on. Readings that depend on it
// then say "not modeled" instead of giving a number for the wrong mixture.

export type Missing = { id: string; message: string; reaction?: ReactionInfo };

const LIB = Object.values(REACTIONS).filter((r) => !["Acid-base", "Dissolving", "Combustion"].includes(r.category) && !["haber", "contact_SO3", "bake_CaCO3", "bake_NaHCO3", "hydrate_CuSO4", "iodine_dissolving"].includes(r.id));
/** Reactions that do the same job: having one is enough. */
const signature = (nu: [number, number][]) => { const s = nu.filter(([, c]) => c).sort((a, b) => a[0] - b[0]), k = s.length ? Math.abs(s[0][1]) : 1; return s.map(([i, c]) => `${i}:${(c / k).toFixed(3)}`).join(); };
const flip = (nu: [number, number][]) => nu.map(([i, c]) => [i, -c] as [number, number]);

const memo = new WeakMap<System, { r: ReactionInfo; left: [number, number][]; right: [number, number][] }[]>();
function candidates(s: System) {
  let list = memo.get(s);
  if (list) return list;
  const on = new Set(s.rx.flatMap((r) => [signature(r.nu), signature(flip(r.nu))])), ids = new Set(s.rx.map((r) => r.id));
  const uses = (ks: number[]) => s.rx.some((r) => r.source !== "built-in" && ks.every((i) => r.nu.some(([j, c]) => j === i && c < 0)));
  list = LIB.flatMap((r) => {
    if (ids.has(r.id)) return [];
    const at = (ts: { sp: string; n: number }[]) => ts.map((t) => [s.index.get(t.sp) ?? -1, t.n] as [number, number]);
    const left = at(r.reactants), right = at(r.products), solid = r.category === "Precipitation";
    // products may be unknown to this lab, which is exactly why the reaction is missing
    const need = solid ? right : left;
    if (need.some(([i]) => i < 0)) return [];
    const nu = [...left.map(([i, n]) => [i, -n] as [number, number]), ...right];
    if (nu.every(([i]) => i >= 0) && (on.has(signature(nu)) || on.has(signature(flip(nu))))) return [];
    if (!solid && uses(need.map(([i]) => i).filter((i) => i !== s.H && i !== s.OH && i !== s.W))) return [];
    if (r.category === "Gas-forming" && !["carbonate_acid", "bleach_acid"].includes(r.id)) return [];
    return [{ r, left, right }];
  });
  memo.set(s, list);
  return list;
}

const names = (s: System, list: [number, number][]) => list.filter(([i]) => i !== s.W).map(([i]) => prettyFormula(s.info[i].formula)).join(" + ");

export function missingReactions(s: System, n: ArrayLike<number>, tempC: number): Missing[] {
  const V = liquidL(s, n), out: Missing[] = [], wet = n[s.W] > 1e-6 && V > 0;
  const c = (i: number) => (s.phase[i] === "aq" ? (V > 0 ? n[i] / V : 0) : 1), tell = (r: ReactionInfo, list: [number, number][]) => out.push({ id: r.id, reaction: r, message: `This model has no reaction for ${names(s, list)}. Turn on "${r.label}".` });
  for (const { r, left, right } of candidates(s)) {
    if (r.category === "Precipitation") {
      if (!wet || right.some(([i]) => c(i) < 1e-12)) continue;
      const q = right.reduce((a, [i, k]) => a + k * Math.log(c(i)), 0), dH = r.dH ?? heatOfReaction(r, s.lookup) ?? 0, lk = Math.log(r.K!) + ((dH * 1000) / R) * (1 / T0 - 1 / K(tempC));
      if (q > lk + Math.log(100)) tell(r, right);
    } else if (r.type === "equilibrium") {
      if (left.some(([i]) => n[i] < 1e-7)) continue;
      if (left.every(([i]) => s.phase[i] === "g")) { tell(r, left); continue; }
      if (!wet) continue;
      const made = Math.exp(left.reduce((a, [i, k]) => a + k * Math.log(c(i)), Math.log(r.K!))), least = Math.min(...left.map(([i]) => (s.phase[i] === "aq" ? c(i) : Infinity)));
      if (made > 0.03 * least) tell(r, left);
    } else if (left.every(([i]) => (i === s.H || i === s.OH ? wet && c(i) > 1e-3 : n[i] > 1e-6)) && (wet || left.every(([i]) => s.phase[i] !== "aq"))) tell(r, left);
  }
  // Activity series, for pairs the library does not list
  if (wet) for (const m of s.solids) {
    const el = s.info[m].electrode;
    if (!el || n[m] < 1e-6 || out.length) continue;
    const covered = (i: number) => s.rx.some((r) => r.source !== "built-in" && r.nu.some(([j, k]) => j === m && k < 0) && r.nu.some(([j, k]) => j === i && k < 0));
    if (el.E0 < -0.2 && c(s.H) > 1e-3 && !covered(s.H) && !["Pb", "Sn", "Ni", "Co", "Cd"].includes(s.info[m].id)) out.push({ id: `${s.info[m].id}-acid`, message: `This model has no reaction for ${s.info[m].name.toLowerCase()} + acid. Turn one on, or take the metal out.` });
    for (const o of Object.values(s.lookup)) {
      const i = o.electrode ? s.index.get(o.electrode.ion) : undefined;
      if (i === undefined || o.id === s.info[m].id || n[i] < 1e-6 || c(i) < 1e-4 || o.electrode!.E0 < el.E0 + 0.1 || covered(i)) continue;
      out.push({ id: `${s.info[m].id}-${o.id}`, message: `This model has no reaction for ${s.info[m].name.toLowerCase()} + ${prettyFormula(s.info[i].formula)}. Turn one on, or take the metal out.` });
      break;
    }
  }
  return out;
}
