import type { Issue, LabSpec, Portion } from "../lab-studio/spec";
import { APPARATUS } from "./apparatus";
import type { SpeciesInfo } from "./types";

// Dangerous combinations. "Certain" means they start together or a step pours one into the other; "possible" means a
// student could do it with what is on the bench.

type Item = { p: Portion; s: SpeciesInfo };
const any = (l: Item[], f: (i: Item) => boolean) => l.some(f);
const is = (...ids: string[]) => (i: Item) => ids.includes(i.p.sp);
const M = (i: Item) => (i.p.phase === "aq" ? (i.p.M ?? 0) : Infinity);

const STRONG = ["HCl", "HBr", "HI", "HNO3", "HClO4", "H2SO4"];
const acid = (i: Item) => (STRONG.includes(i.p.sp) && M(i) > 0.005) || (i.s.category === "Acids" && !["CO2_aq", "HCN", "HClO", "H3BO3", "H2S_aq"].includes(i.p.sp)) || is("NaHSO4", "H_p", "HCl_g")(i);
const bleach = is("NaClO", "ClO_m", "HClO");
const ammonia = is("NH3", "NH3_g", "NH4Cl", "NH4NO3", "NH4SCN", "NH4_p");
const alkali = is("Li", "Na", "K");
const water = (i: Item) => i.p.phase === "aq" || is("H2O", "H2O_s")(i);
const fuel = (i: Item) => i.s.category === "Organic liquids" || is("C", "S", "C12H22O11", "C6H12O6", "C10H8", "paraffin", "Mg", "Al")(i);
const dryOxidizer = (i: Item) => i.p.phase === "s" && i.s.hazards.includes("oxidizer");
const conc = (id: string, over: number) => (i: Item) => i.p.sp === id && (i.p.phase !== "aq" || (i.p.M ?? 0) > over);

type Rule = { code: string; when: (l: Item[]) => boolean; say: string };
const RULES: Rule[] = [
  { code: "bleach-acid", when: (l) => any(l, bleach) && any(l, acid), say: "Bleach and acid make chlorine, a poisonous gas. Take one of them out." },
  { code: "bleach-ammonia", when: (l) => any(l, bleach) && any(l, ammonia), say: "Bleach and ammonia make poisonous chloramine gases. Take one of them out." },
  { code: "bleach-acetone", when: (l) => any(l, bleach) && any(l, is("CH3COCH3", "C2H5OH", "C3H7OH")), say: "Bleach and acetone or alcohol make chloroform and other toxic chemicals. Take one of them out." },
  { code: "cyanide-acid", when: (l) => any(l, is("NaCN", "CN_m")) && any(l, acid), say: "Cyanide and acid make hydrogen cyanide, a deadly gas. Remove the cyanide." },
  { code: "sulfide-acid", when: (l) => any(l, is("Na2S", "HS_m")) && any(l, acid), say: "Sulfide and acid make hydrogen sulfide, a deadly gas. Take one of them out." },
  { code: "sulfite-acid", when: (l) => any(l, is("Na2SO3", "HSO3_m", "SO3_2m")) && any(l, acid), say: "Sulfite and acid release sulfur dioxide, a toxic gas. Use a fume hood and say so in the safety notes." },
  { code: "peroxide-organic", when: (l) => any(l, (i) => i.p.sp === "H2O2") && any(l, (i) => i.s.category === "Organic liquids"), say: "Hydrogen peroxide and acetone or other organic liquids can form explosives. Take one of them out." },
  { code: "nitric-organic", when: (l) => any(l, conc("HNO3", 2)) && any(l, fuel), say: "Strong nitric acid and fuels or alcohols can explode. Take one of them out." },
  { code: "nitric-metal", when: (l) => any(l, conc("HNO3", 3)) && any(l, is("Cu", "Ag", "Zn", "Fe")), say: "Strong nitric acid and metals release brown nitrogen dioxide, a toxic gas. Use dilute hydrochloric acid instead." },
  { code: "chlorate-acid", when: (l) => any(l, is("KClO3", "ClO3_m")) && any(l, (i) => acid(i) && M(i) > 1), say: "Chlorates and strong acid make explosive chlorine dioxide. Take one of them out." },
  { code: "permanganate-acid", when: (l) => any(l, (i) => i.p.sp === "KMnO4" && i.p.phase === "s") && any(l, conc("H2SO4", 6)), say: "Solid permanganate and strong sulfuric acid can explode. Use a dilute solution." },
  { code: "permanganate-hcl", when: (l) => any(l, is("KMnO4", "MnO4_m", "MnO2")) && any(l, conc("HCl", 1)), say: "Permanganate or manganese dioxide and strong hydrochloric acid make chlorine, a poisonous gas. Use sulfuric acid instead." },
  { code: "alkali-water", when: (l) => any(l, alkali) && any(l, water), say: "Alkali metals explode or catch fire in water. This is a trained teacher demonstration, never a student step." },
  { code: "oxidizer-fuel", when: (l) => any(l, dryOxidizer) && any(l, (i) => fuel(i) && i.p.phase !== "aq"), say: "A dry oxidizer and a fuel can burn violently or explode. Keep them apart." },
  { code: "peroxide-strong", when: (l) => any(l, conc("H2O2", 3)) && any(l, is("MnO2", "KI", "I_m")), say: "Hydrogen peroxide above about 3 mol/L (10%) breaks down violently with a catalyst. Use 3% (0.9 mol/L)." },
  { code: "acid-carbonate-strong", when: (l) => any(l, (i) => STRONG.includes(i.p.sp) && M(i) > 6) && any(l, (i) => i.s.category === "Bases" || is("Na2CO3", "NaHCO3", "CaCO3")(i)), say: "Acid this strong boils and spits when it meets a base or carbonate. Use 1 mol/L or less." },
];

export function hazardCheck(spec: LabSpec, lookup: Record<string, SpeciesInfo>): Issue[] {
  const out: Issue[] = [], seen = new Set<string>();
  const items = (id: string): Item[] => { const o = spec.objects.find((x) => x.id === id); return (o?.contents ?? []).flatMap((p) => (lookup[p.sp] ? [{ p, s: lookup[p.sp] }] : [])).concat(o?.kind === "ice_cube" && !o.contents.length ? [{ p: { sp: "H2O_s", phase: "s", qty: 10, unit: "g" }, s: lookup.H2O_s }] : []); };
  const push = (i: Issue) => { if (!seen.has(i.code)) { seen.add(i.code); out.push(i); } };
  // what ends up where when the steps are followed
  const sure = new Map(spec.objects.map((o) => [o.id, items(o.id)]));
  for (const s of spec.steps) if (s.done.when === "transferred") {
    const { from, to } = s.done, a = sure.get(from), b = sure.get(to);
    if (!a || !b) continue;
    if (any(a, water) && any(b, conc("H2SO4", 6)) && !any(a, conc("H2SO4", 1))) push({ level: "error", area: "hazard", code: "water-into-acid", message: "This pours water into strong sulfuric acid, which can boil and spray. Pour the acid into the water instead.", where: { step: s.id } });
    sure.set(to, b.concat(a));
    const under = spec.objects.find((o) => o.id === to && o.kind === "filter_funnel")?.target;
    if (under && sure.has(under)) sure.set(under, sure.get(under)!.concat(a));
  }
  for (const o of spec.objects) for (const r of RULES) if (r.when(sure.get(o.id) ?? [])) push({ level: "error", area: "hazard", code: r.code, message: `${o.label}: ${r.say}`, where: { object: o.id } });
  // what a student could pour together
  const loose = spec.objects.filter((o) => o.contents.length && !o.hidden && APPARATUS[o.kind]), all = loose.flatMap((o) => (o.movable || o.kind === "burette" ? items(o.id) : [])), still = loose.filter((o) => !o.movable);
  for (const r of RULES) if (r.when(all) || still.some((o) => r.when(all.concat(items(o.id))))) push({ level: "warning", area: "hazard", code: r.code, message: `A student could mix these: ${r.say.charAt(0).toLowerCase()}${r.say.slice(1)}` });

  for (const o of spec.objects) {
    const here = items(o.id);
    for (const i of here) {
      if (is("NaCN", "CN_m", "HCN")(i)) push({ level: "error", area: "hazard", code: "cyanide", message: `${o.label}: cyanides are deadly and never used in schools. Choose another chemical.`, where: { object: o.id } });
      if (is("HF", "F_m", "NaF")(i) && i.p.sp === "HF") push({ level: "error", area: "hazard", code: "hydrofluoric", message: `${o.label}: hydrofluoric acid is never used in schools. Choose another acid.`, where: { object: o.id } });
      if (STRONG.includes(i.p.sp) && i.p.phase === "aq" && (i.p.M ?? 0) > 3) push({ level: "warning", area: "hazard", code: "strong-acid", message: `${o.label}: ${i.s.name.toLowerCase()} at ${i.p.M} mol/L causes severe burns. Use 1 mol/L or less for students, and add acid to water, never water to acid.`, where: { object: o.id } });
      if (is("NaOH", "KOH")(i) && i.p.phase === "aq" && (i.p.M ?? 0) > 2) push({ level: "warning", area: "hazard", code: "strong-base", message: `${o.label}: ${i.s.name.toLowerCase()} at ${i.p.M} mol/L can blind. Use 1 mol/L or less for students.`, where: { object: o.id } });
      if (i.s.hazards.includes("health") && i.s.hazards.includes("toxic")) push({ level: "info", area: "hazard", code: `health-${i.p.sp}`, message: `${o.label}: ${i.s.name.toLowerCase()} is toxic and can harm health over time. Fine in a simulation; many schools do not allow it on a real bench.`, where: { object: o.id } });
    }
    const flame = o.kind === "burner" || o.kind === "spirit_burner";
    if (flame) for (const v of spec.objects) {
      const f = items(v.id).find((i) => i.s.hazards.includes("flammable") && i.p.phase !== "aq" && (i.s.phase === "l" || i.s.phase === "g"));
      if (v === o || !f) continue;
      if (o.target === v.id) push({ level: "error", area: "hazard", code: "flame-on-fuel", message: `${v.label} holds ${f.s.name.toLowerCase()}, which burns, and it is over a flame. Use a water bath or hot plate instead.`, where: { object: v.id } });
      else if (Math.abs(v.x - o.x) < 260) push({ level: "warning", area: "hazard", code: "fuel-near-flame", message: `${v.label} holds ${f.s.name.toLowerCase()}, which burns, and stands near a flame. Move them apart.`, where: { object: v.id } });
    }
  }
  return out;
}
