import type { Condition, Issue, LabSpec, Portion, Quantity } from "../lab-studio/spec";
import { APPARATUS, isInstrument, isVessel } from "./apparatus";
import { parseFormula } from "./formula";
import { hazardCheck } from "./hazards";
import { boilWater } from "./physics";
import { REACTIONS } from "./reactions";
import { createSim } from "./sim";
import { SPECIES } from "./species";
import { balanceCheck, entropyOfReaction, heatOfReaction, R, reactionsOf, solubility, speciesOf, T0 } from "./system";
import type { SpeciesInfo } from "./types";

// Every check a lab gets before a reviewer sees it. One plain sentence per problem: what is wrong and how to fix it.

export function validateLab(spec: LabSpec): Issue[] {
  const out: Issue[] = [];
  const add = (level: Issue["level"], area: Issue["area"], code: string, message: string, where?: Issue["where"]) => { out.push({ level, area, code, message, ...(where && { where }) }); };
  teaching(spec, add);
  if (spec.mode === "code") {
    if (!spec.code?.trim()) add("error", "invalid", "no-code", "This lab is in code mode but has no code. Add a call to Pondera.lab, or switch to visual mode.");
    else if (!/Pondera\s*\.\s*lab\s*\(/.test(spec.code)) add("error", "invalid", "no-lab-call", "The code never calls Pondera.lab, so nothing will show.");
    add("info", "limit", "code-mode", "Code labs run their own model. The checks here can't test their chemistry, so check the numbers yourself.");
    return out;
  }
  const lookup = speciesOf(spec);
  references(spec, lookup, add);
  species(spec, add);
  reactions(spec, lookup, add);
  contents(spec, lookup, add);
  steps(spec, add);
  out.push(...hazardCheck(spec, lookup));
  if (!out.some((i) => i.code === "unknown-kind" || i.code === "bad-formula")) dryRun(spec, out);
  // one entry per problem and place
  const seen = new Set<string>();
  return out.filter((i) => { const k = `${i.code}|${JSON.stringify(i.where ?? {})}|${i.message}`; return !seen.has(k) && !!seen.add(k); }).sort((a, b) => RANK[a.level] - RANK[b.level]);
}
const RANK = { error: 0, warning: 1, info: 2 };
type Add = (level: Issue["level"], area: Issue["area"], code: string, message: string, where?: Issue["where"]) => void;
const n = (v: number) => String(Number(v.toPrecision(3)));

// ---------- Teaching ----------
function teaching(spec: LabSpec, add: Add) {
  if (!spec.goals.length) add("warning", "teach", "no-goals", "There are no learning goals. Add one to three things students can do afterwards.");
  if (!spec.standards.length) add("warning", "teach", "no-standards", "No standards are linked. Add the NGSS or AP Chemistry ones this lab teaches.");
  if (!spec.summary.trim()) add("info", "teach", "no-summary", "There is no summary. Add one sentence teachers will see in the library.");
  const lookup = speciesOf(spec), risky = spec.objects.flatMap((o) => o.contents.map((c) => lookup[c.sp])).find((s) => s && s.hazards.some((h) => ["corrosive", "toxic", "flammable", "oxidizer", "explosive", "health"].includes(h)));
  const heat = spec.objects.some((o) => o.kind === "burner" || o.kind === "spirit_burner");
  if ((risky || heat) && !spec.safety.notices.length && !spec.steps.some((s) => s.safety)) add("error", "teach", "no-safety", `${risky ? `${risky.name} is hazardous` : "There is an open flame"}, but the lab has no safety notice. Add one.`);
  if ((risky || heat) && !spec.safety.ppe.length) add("warning", "teach", "no-ppe", "List the protective equipment students would wear, such as goggles.");
  if (spec.mode === "visual") {
    if (!spec.steps.length) add("warning", "teach", "no-steps", "There are no steps, so students won't know what to do. Add at least one.");
    if (!spec.questions.length) add("info", "teach", "no-questions", "There are no questions. One or two at the end help students explain what they saw.");
    if (!spec.takeaway.trim()) add("info", "teach", "no-takeaway", "There is no takeaway. Add the big idea in a sentence for the end of the lab.");
  }
  for (const q of spec.questions) {
    if (q.kind === "choice") {
      const right = q.options.filter((o) => o.ok).length;
      if (right === 0) add("error", "teach", "no-right-answer", `"${q.ask}" has no right answer. Mark one option as correct.`, { question: q.id });
      if (right > 1) add("error", "teach", "many-right-answers", `"${q.ask}" has ${right} right answers. Mark exactly one.`, { question: q.id });
      if (new Set(q.options.map((o) => o.text.trim().toLowerCase())).size < q.options.length) add("error", "teach", "same-options", `"${q.ask}" has two options with the same text. Change one.`, { question: q.id });
      if (q.options.some((o) => !o.ok && !o.why.trim())) add("info", "teach", "no-feedback", `"${q.ask}": say why each wrong option is wrong, so students learn from it.`, { question: q.id });
    } else if (typeof q.answer === "number" && q.answer === 0) add("info", "teach", "zero-answer", `"${q.ask}": a tolerance in percent does nothing when the answer is 0. Only exactly 0 will be right.`, { question: q.id });
  }
}

// ---------- Ids ----------
function references(spec: LabSpec, lookup: Record<string, SpeciesInfo>, add: Add) {
  const obj = new Map(spec.objects.map((o) => [o.id, o])), params = new Set(spec.params.map((p) => p.id)), steps = new Set(spec.steps.map((s) => s.id)), questions = new Set(spec.questions.map((q) => q.id));
  const dupes = (what: string, ids: string[], key: keyof NonNullable<Issue["where"]>) => { for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) add("error", "invalid", "duplicate-id", `Two ${what} share the id "${id}". Rename one.`, { [key]: id }); };
  dupes("objects", spec.objects.map((o) => o.id), "object"); dupes("controls", spec.params.map((p) => p.id), "param"); dupes("steps", spec.steps.map((s) => s.id), "step"); dupes("questions", spec.questions.map((q) => q.id), "question");
  dupes("graphs or tables", spec.displays.map((d) => d.id), "display"); dupes("substances", spec.species.map((s) => s.id), "species"); dupes("reactions", spec.reactions.map((r) => r.id), "reaction");
  for (const id of new Set(spec.annotations.map((a) => a.id).filter((x, i, l) => l.indexOf(x) !== i || obj.has(x)))) add("error", "invalid", "duplicate-id", `The note "${id}" shares its id with something else on the bench. Rename it.`);
  for (const s of spec.species) if (SPECIES[s.id]) add("warning", "invalid", "replaces-builtin", `"${s.id}" is also a built-in substance, and yours replaces it everywhere in this lab. Rename it if you didn't mean that.`, { species: s.id });
  for (const r of spec.reactions) if (REACTIONS[r.id]) add("error", "invalid", "duplicate-id", `Your reaction "${r.id}" has the same id as a built-in one. Rename it.`, { reaction: r.id });
  for (const id of spec.libraryReactions) if (!REACTIONS[id]) add("error", "invalid", "unknown-reaction", `The library has no reaction called "${id}". Remove it.`, { reaction: id });

  const quantity = (q: Quantity, where: Issue["where"], what: string) => {
    if (q.q === "instrument" && !(obj.has(q.id) && isInstrument(obj.get(q.id)!.kind))) add("error", "invalid", "missing-instrument", `${what} reads "${q.id}", which isn't an instrument on the bench. Pick another.`, where);
    if (q.q === "param" && !params.has(q.id)) add("error", "invalid", "missing-param", `${what} uses the control "${q.id}", which doesn't exist. Pick another.`, where);
  };
  for (const o of spec.objects) {
    const a = APPARATUS[o.kind], at = { object: o.id };
    if (!a) { add("error", "invalid", "unknown-kind", `${o.label}: there is no equipment called "${o.kind}". Replace it.`, at); continue; }
    if (o.target && !obj.has(o.target)) add("error", "invalid", "missing-target", `${o.label} is attached to "${o.target}", which isn't on the bench. Attach it to something else.`, at);
    else if (o.target === o.id) add("error", "invalid", "self-target", `${o.label} is attached to itself. Attach it to something else.`, at);
    else if (o.target && !isVessel(obj.get(o.target)!.kind) && a.needsTarget) add("error", "invalid", "bad-target", `${o.label} is attached to ${obj.get(o.target)!.label}, which holds nothing to measure or heat. Attach it to a container.`, at);
    else if (a.needsTarget && !o.target) add(o.movable ? "info" : "warning", "invalid", "no-target", `${o.label} isn't attached to anything${o.movable ? ", so the student has to place it" : " and students can't move it. Attach it to a container"}.`, at);
    for (const key of ["black", "other"]) { const v = o.config[key]; if ((o.kind === "voltmeter" && key === "black") || (o.kind === "salt_bridge" && key === "other")) if (typeof v !== "string" || obj.get(v)?.kind !== "half_cell") add("error", "invalid", "missing-half-cell", `${o.label} needs a second half-cell. Choose one in its settings.`, at); }
    for (const [key, v] of Object.entries(o.config)) {
      const f = a.config.find((c) => c.key === key);
      if (!f) add("info", "invalid", "unknown-setting", `${o.label}: the setting "${key}" does nothing.`, at);
      else if (f.type === "number" && (typeof v !== "number" || (f.min !== undefined && v < f.min) || (f.max !== undefined && v > f.max))) add("error", "invalid", "setting-range", `${o.label}: ${f.label.toLowerCase()} must be between ${f.min} and ${f.max}${f.unit ? ` ${f.unit}` : ""}.`, at);
      else if (f.type === "choice" && !f.options!.some((c) => c.value === v)) add("error", "invalid", "setting-choice", `${o.label}: choose one of the listed values for ${f.label.toLowerCase()}.`, at);
    }
    for (const c of o.contents) if (!lookup[c.sp]) add("error", "invalid", "unknown-species", `${o.label} contains "${c.sp}", which isn't a known substance. Replace it or add it under your own substances.`, at);
  }
  for (const r of spec.reactions) for (const t of [...r.reactants, ...r.products, ...(r.orders ?? []), ...(r.catalyst ? [r.catalyst] : [])]) if (!lookup[t.sp]) add("error", "invalid", "unknown-species", `"${r.label || r.id}" uses "${t.sp}", which isn't a known substance.`, { reaction: r.id });
  for (const p of spec.params) {
    const b = p.bind, at = { param: p.id };
    if (b.to === "object" || b.to === "config" || b.to === "content") {
      const o = obj.get(b.id);
      if (!o) add("error", "invalid", "dangling-param", `"${p.label}" changes "${b.id}", which isn't on the bench. Point it at something else.`, at);
      else if (b.to === "config" && APPARATUS[o.kind] && !APPARATUS[o.kind].config.some((c) => c.key === b.key)) add("error", "invalid", "dangling-param", `"${p.label}" changes a setting that ${o.label} doesn't have.`, at);
      else if (b.to === "content" && b.index >= o.contents.length) add("error", "invalid", "dangling-param", `"${p.label}" changes chemical number ${b.index + 1} in ${o.label}, but there are only ${o.contents.length}.`, at);
      else if (b.to === "object" && b.field === "sealed" && !APPARATUS[o.kind]?.sealable) add("error", "invalid", "cannot-seal", `"${p.label}" closes ${o.label}, which has no lid or stopper.`, at);
    }
    if (b.to === "reaction" && !spec.reactions.some((r) => r.id === b.id) && !spec.libraryReactions.includes(b.id)) add("error", "invalid", "dangling-param", `"${p.label}" changes a reaction that isn't switched on.`, at);
    if (p.kind === "slider" && (p.min === undefined || p.max === undefined || p.max <= p.min)) add("error", "invalid", "slider-range", `"${p.label}" needs a lowest and a highest value, with the highest larger.`, at);
    if (p.kind === "slider" && typeof p.value === "number" && ((p.min !== undefined && p.value < p.min) || (p.max !== undefined && p.value > p.max))) add("error", "invalid", "slider-start", `"${p.label}" starts outside its own range. Move its starting value inside.`, at);
    if (p.kind === "choice" && !(p.options && p.options.length > 1)) add("error", "invalid", "choice-options", `"${p.label}" needs at least two options.`, at);
    if (p.kind === "choice" && p.options?.length && !p.options.some((o) => o.value === p.value)) add("error", "invalid", "choice-start", `"${p.label}" starts on a value that isn't one of its options.`, at);
    if (p.from && !steps.has(p.from)) add("error", "invalid", "dangling-step", `"${p.label}" appears at a step that doesn't exist.`, at);
    if (b.to === "ambient" || (b.to === "object" && b.field === "tempC")) for (const v of [p.min, p.max, p.value]) if (typeof v === "number" && ("field" in b && b.field === "tempC") && v < -273.15) add("error", "invalid", "below-absolute-zero", `"${p.label}" can go below −273.15 °C, the coldest anything can be.`, at);
  }
  for (const d of spec.displays) {
    const at = { display: d.id }, name = `"${d.title || (d.kind === "graph" ? "Graph" : "Table")}"`;
    if (d.kind === "graph") { quantity(d.x, at, name); d.y.forEach((y) => quantity(y.of, at, name)); } else d.cols.forEach((c) => quantity(c.of, at, name));
  }
  for (const a of spec.annotations) {
    if ((a.from && !steps.has(a.from)) || (a.until && !steps.has(a.until))) add("error", "invalid", "dangling-step", `A note ("${(a.text || a.alt || a.kind).slice(0, 40)}") is timed to a step that doesn't exist.`);
    if (a.kind === "image" && !a.image) add("warning", "invalid", "no-image", "An image note has no picture. Add one or remove it.");
    if (a.kind === "image" && a.image && !a.alt?.trim()) add("warning", "teach", "no-alt", "A picture has no description. Add one for students who can't see it.");
  }
  for (const q of spec.questions) {
    if (q.step && !steps.has(q.step)) add("error", "invalid", "dangling-step", `"${q.ask}" belongs to a step that doesn't exist.`, { question: q.id });
    if (q.kind === "number" && typeof q.answer === "object" && !(obj.has(q.answer.instrument) && isInstrument(obj.get(q.answer.instrument)!.kind))) add("error", "invalid", "missing-instrument", `"${q.ask}" takes its answer from an instrument that isn't on the bench.`, { question: q.id });
  }
  for (const s of spec.steps) {
    const at = { step: s.id };
    if (s.point && "object" in s.point && (!obj.has(s.point.object) || (s.point.to && !obj.has(s.point.to)))) add("error", "invalid", "dangling-point", `Step "${s.say}" points at something that isn't on the bench.`, at);
    if (s.point && "param" in s.point && !params.has(s.point.param)) add("error", "invalid", "dangling-point", `Step "${s.say}" points at a control that doesn't exist.`, at);
    if (s.done.when === "answered" && !questions.has(s.done.id)) add("error", "invalid", "dangling-question", `Step "${s.say}" waits for a question that doesn't exist.`, at);
  }
}

// ---------- Substances ----------
function species(spec: LabSpec, add: Add) {
  for (const s of spec.species) {
    const at = { species: s.id }, f = parseFormula(s.formula);
    if (!f) { add("error", "invalid", "bad-formula", `${s.name}: the formula "${s.formula}" can't be read. Write it like CuSO4, Fe^3+ or MnO4^-.`, at); continue; }
    if (s.cp !== undefined && s.cp > 15) add("error", "science", "cp-units", `${s.name}: a heat capacity of ${n(s.cp)} J/(g °C) is impossible. Divide the value per mole by the molar mass, ${n(f.molarMass)} g/mol.`, at);
    if (s.density !== undefined && s.density > 23) add("error", "science", "density-units", `${s.name}: nothing is ${n(s.density)} g/mL. Use g/mL, not kg/m³ or g/L.`, at);
    if (s.dHf !== undefined && Math.abs(s.dHf) > 8000) add("error", "science", "dhf-units", `${s.name}: a heat of formation of ${n(s.dHf)} kJ/mol is too large. Check that it isn't in J/mol.`, at);
    if (s.S !== undefined && Math.abs(s.S) < 1 && s.S !== 0) add("warning", "science", "entropy-units", `${s.name}: an entropy of ${n(s.S)} J/(mol K) is very small. Check that it isn't in kJ.`, at);
    for (const p of s.pKa ?? []) if (p < -12 || p > 40) add("error", "science", "pka-range", `${s.name}: a pKa of ${n(p)} is out of range. Enter pKa, not Ka.`, at);
    if (s.pKa?.length && s.pKa.some((p, i) => i > 0 && p < s.pKa![i - 1])) add("error", "science", "pka-order", `${s.name}: list its pKa values from lowest to highest.`, at);
    if (s.pKa?.length && !f.elements.H) add("error", "science", "pka-no-h", `${s.name} has a pKa but no hydrogen to lose.`, at);
    if (s.phase !== "aq" && s.dHf === undefined) add("info", "limit", "no-heat-data", `${s.name} has no heat of formation, so heat from its reactions isn't modeled unless a reaction gives ΔH.`, at);
    if (!s.source && (s.dHf !== undefined || s.pKa || s.S !== undefined)) add("info", "teach", "no-source", `${s.name}: say where its data comes from, so a reviewer can check it.`, at);
  }
}

// ---------- Reactions ----------
function reactions(spec: LabSpec, lookup: Record<string, SpeciesInfo>, add: Add) {
  for (const r of spec.reactions) {
    const at = { reaction: r.id }, name = r.label || r.id;
    if ([...r.reactants, ...r.products].some((t) => !lookup[t.sp] || !parseFormula(lookup[t.sp].formula))) continue;
    const b = balanceCheck(r, lookup);
    if (!b.balanced) {
      const off = Object.entries(b.elements).filter(([, e]) => Math.abs(e.left - e.right) > 1e-6).map(([el, e]) => `${el} (${n(e.left)} left, ${n(e.right)} right)`);
      add("error", "science", "unbalanced", off.length ? `"${name}" isn't balanced: ${off.join(", ")}. Fix the numbers in front.` : `"${name}": the charges don't balance (${n(b.charge.left)} left, ${n(b.charge.right)} right). Add the missing ion or change the numbers.`, at);
      continue;
    }
    if (r.type === "equilibrium" && r.K === undefined) add("error", "science", "no-K", `"${name}" is an equilibrium but has no K. Enter its equilibrium constant at 25 °C.`, at);
    if (r.type === "kinetic" && !r.k) add("error", "science", "no-k", `"${name}" has a rate law but no rate constant k. Enter one, or change its type.`, at);
    if (r.type === "kinetic" && !r.orders?.length) add("warning", "science", "no-orders", `"${name}" has no reaction orders, so the numbers in the equation are used. Real orders come from experiments; enter them.`, at);
    if (r.type === "kinetic" && r.Ea === undefined) add("info", "limit", "no-Ea", `"${name}" has no activation energy, so temperature won't change its speed.`, at);
    if (r.type !== "kinetic" && r.k !== undefined && r.type === "complete") add("info", "science", "unused-k", `"${name}" has a rate constant, but its type ignores it. Change the type to use it.`, at);
    if (r.Ea !== undefined && r.Ea > 500) add("error", "science", "ea-units", `"${name}": an activation energy of ${n(r.Ea)} kJ/mol is too large. Check that it isn't in J/mol.`, at);
    if (r.dH !== undefined && Math.abs(r.dH) > 20000) add("error", "science", "dh-units", `"${name}": ΔH of ${n(r.dH)} kJ/mol is too large. Check that it isn't in J.`, at);
    const h = heatOfReaction(r, lookup), s = entropyOfReaction(r, lookup);
    if (h === null && r.dH === undefined) add("warning", "limit", "no-dH", `"${name}" has no ΔH and some substances have no heat of formation, so its temperature change isn't modeled. Enter ΔH.`, at);
    if (h !== null && r.dH !== undefined && Math.abs(h - r.dH) > Math.max(3, Math.abs(h) * 0.1)) add("error", "science", "dH-mismatch", `"${name}": you entered ΔH = ${n(r.dH)} kJ, but heats of formation give ${n(h)} kJ. Fix or clear your value.`, at);
    if (r.type === "equilibrium" && r.K !== undefined && s !== null && (h !== null || r.dH !== undefined)) {
      const want = -((h ?? r.dH!) * 1000 - T0 * s) / (R * T0);
      if (Math.abs(want - Math.log(r.K)) > Math.max(2.4, 0.06 * Math.abs(want))) add("warning", "science", "K-mismatch", `"${name}": K = ${r.K.toExponential(1)} doesn't fit the free energy of its substances, which gives about ${Math.exp(want).toExponential(1)}. Check K and its units.`, at);
    }
    for (const o of r.orders ?? []) if (!r.reactants.some((t) => t.sp === o.sp) && !r.products.some((t) => t.sp === o.sp) && r.catalyst?.sp !== o.sp) add("info", "science", "order-extra", `"${name}": the rate depends on ${lookup[o.sp]?.name ?? o.sp}, which isn't in the equation. That is right for a catalyst; check it is what you meant.`, at);
    if (r.reactants.some((t) => r.products.some((p) => p.sp === t.sp))) add("info", "science", "both-sides", `"${name}" has the same substance on both sides. Cancel it unless you want to show it.`, at);
  }
  // Mixed heat data for reactions that produce toxic gas
  for (const r of reactionsOf(spec)) for (const t of r.products) if (["Cl2", "H2S", "SO2", "NO2", "CO", "HCl_g"].includes(t.sp)) add("warning", "hazard", `makes-${t.sp}`, `"${r.label}" makes ${lookup[t.sp].name.toLowerCase()}, a toxic gas. Tell students it needs a fume hood in a real lab.`, { reaction: r.id });
}

// ---------- What is in things ----------
function contents(spec: LabSpec, lookup: Record<string, SpeciesInfo>, add: Add) {
  if (spec.ambient.tempC < -273.15) add("error", "invalid", "below-absolute-zero", "The room is below −273.15 °C, the coldest anything can be.");
  for (const o of spec.objects) {
    const a = APPARATUS[o.kind], at = { object: o.id }, T = o.tempC ?? (o.kind === "ice_cube" ? 0 : spec.ambient.tempC);
    if (!a) continue;
    if (T < -273.15) add("error", "invalid", "below-absolute-zero", `${o.label} is below −273.15 °C, the coldest anything can be.`, at);
    if (o.contents.length && !a.holds) add("error", "invalid", "holds-nothing", `${o.label} can't hold chemicals. Move them to a container.`, at);
    if (o.sealed && !a.sealable) add("warning", "invalid", "cannot-seal", `${o.label} has no lid or stopper, so it can't be closed.`, at);
    let ml = 0;
    const cap = typeof o.config.capacity === "number" ? o.config.capacity : (a.capacityMl ?? Infinity), closed = o.sealed ?? (o.kind === "rigid_vessel" || o.kind === "bomb_calorimeter"), P = spec.ambient.pressureAtm;
    const waterMl = o.contents.reduce((s, p) => s + (p.phase === "aq" && p.unit === "mL" ? p.qty : p.sp === "H2O" && p.phase === "l" ? liquidMl(p, lookup.H2O) : 0), 0);
    for (const p of o.contents) {
      const s = lookup[p.sp];
      if (!s) continue;
      if (a.holds && !a.holds.includes(p.phase)) add("error", "invalid", "wrong-phase", `${o.label} can't hold a ${{ s: "solid", l: "liquid", g: "gas", aq: "solution" }[p.phase]} (${s.name.toLowerCase()}).`, at);
      if (p.qty === 0) add("info", "invalid", "zero-amount", `${o.label}: the amount of ${s.name.toLowerCase()} is 0.`, at);
      if (p.phase === "aq" && p.unit === "mL" && p.M === undefined && p.sp !== "H2O") add("error", "invalid", "no-molarity", `${o.label}: give a concentration in mol/L for ${s.name.toLowerCase()}.`, at);
      if (p.phase !== "aq" && p.M !== undefined) add("warning", "invalid", "extra-molarity", `${o.label}: a concentration only means something for a solution, so it is ignored for ${s.name.toLowerCase()}.`, at);
      if (p.phase === "g" && !closed && o.kind !== "gas_syringe" && o.kind !== "balloon") add("error", "invalid", "gas-escapes", `${o.label} is open, so ${s.name.toLowerCase()} gas would escape at once. Close it or use a gas syringe.`, at);
      if ((p.phase === "l" || p.phase === "s") && p.unit === "mL" && s.density === undefined) add("error", "limit", "no-density", `${o.label}: ${s.name} has no density, so mL can't be turned into grams. Enter grams instead.`, at);
      if (p.phase === "l" && s.density === undefined && p.unit !== "mL") add("warning", "limit", "no-density", `${o.label}: ${s.name} has no density, so its volume is worked out as if it were 1 g/mL. Add a density.`, at);
      // state at this temperature
      if (p.phase === "l" || p.phase === "aq") {
        const water = p.phase === "aq" || p.sp === "H2O", bp = water ? boilWater(P) : s.bp, mp = water ? 0 : s.mp, name = water ? "water" : s.name.toLowerCase();
        if (bp !== undefined && T > bp + 1 && !closed) add("error", "invalid", "above-boiling", `${o.label} is at ${n(T)} °C, but ${name} boils at ${n(bp)} °C at this pressure. Cool it down.`, at);
        if (mp !== undefined && T < mp - (water ? 5 : 1)) add("error", "invalid", "below-freezing", `${o.label} is at ${n(T)} °C, but ${name} freezes at ${n(mp)} °C. Warm it up or make it a solid.`, at);
        if (!water && s.phase === "s" && (s.mp === undefined || T < s.mp)) add("error", "invalid", "impossible-phase", `${o.label}: ${s.name.toLowerCase()} is a solid at ${n(T)} °C, not a liquid.`, at);
        if (!water && s.phase === "g") add("error", "invalid", "impossible-phase", `${o.label}: ${s.name.toLowerCase()} is a gas at ordinary pressure, not a liquid.`, at);
      }
      if (p.phase === "s") {
        if (p.sp === "H2O" || p.sp === "H2O_s") { if (T > 0.5) add("error", "invalid", "warm-ice", `${o.label}: ice melts at 0 °C, but this is at ${n(T)} °C. Set it to 0 °C or below.`, at); }
        else if (s.mp !== undefined && T > s.mp) add("error", "invalid", "above-melting", `${o.label}: ${s.name.toLowerCase()} melts at ${n(s.mp)} °C, but this is at ${n(T)} °C.`, at);
        else if (s.phase === "l" && s.mp !== undefined && T > s.mp) add("error", "invalid", "impossible-phase", `${o.label}: ${s.name.toLowerCase()} is a liquid at ${n(T)} °C, not a solid.`, at);
        else if (s.phase === "g") add("error", "invalid", "impossible-phase", `${o.label}: ${s.name.toLowerCase()} is a gas at ${n(T)} °C, not a solid.`, at);
      }
      if (p.phase === "g" && (s.phase === "s" || (s.phase === "l" && s.bp !== undefined && T < s.bp && p.sp !== "H2O"))) add("error", "invalid", "impossible-phase", `${o.label}: ${s.name.toLowerCase()} isn't a gas at ${n(T)} °C.`, at);
      // solubility
      if (p.phase === "aq") {
        const g = solubility(s, T), slight = REACTIONS[`ppt_${p.sp}`];
        const grams = p.unit === "mL" ? (p.M ?? 0) * s.molarMass * 0.1 : waterMl > 0 && p.unit === "g" ? (p.qty / waterMl) * 100 : 0; // per 100 mL
        if (g !== null && grams > g * 1.05) add("error", "invalid", "over-solubility", `${o.label}: only about ${n(g)} g of ${s.name.toLowerCase()} dissolves in 100 g of water at ${n(T)} °C${p.unit === "mL" ? `, or ${n((g / s.molarMass) * 10)} mol/L` : ""}. Use less.`, at);
        else if (g === null && slight && p.M) { const q = slight.products.reduce((x, t) => x * Math.pow(t.n * p.M!, t.n), 1); if (q > slight.K! * 1.5) add("error", "invalid", "over-solubility", `${o.label}: ${s.name.toLowerCase()} barely dissolves (Ksp ${slight.K!.toExponential(1)}), so ${n(p.M)} mol/L can't exist. Add it as a solid.`, at); }
        else if (g === null && !s.ions && s.category === "Insoluble solids") add("error", "invalid", "over-solubility", `${o.label}: ${s.name.toLowerCase()} doesn't dissolve in water. Add it as a solid.`, at);
      }
      if (p.phase !== "g") ml += p.phase === "aq" && p.unit === "mL" ? p.qty : p.phase === "l" ? liquidMl(p, s) : 0;
    }
    if (ml > cap + 1e-6) add("error", "invalid", "over-capacity", `${o.label} holds ${n(cap)} mL but contains ${n(ml)} mL. Use a larger one or less liquid.`, at);
  }
}
function liquidMl(p: Portion, s: SpeciesInfo) {
  const g = p.unit === "g" ? p.qty : p.unit === "mol" ? p.qty * s.molarMass : p.unit === "mmol" ? (p.qty * s.molarMass) / 1000 : NaN;
  return p.unit === "mL" ? p.qty : g / (s.density ?? 1);
}

// ---------- Can each step finish? ----------
function steps(spec: LabSpec, add: Add) {
  const order = new Map(spec.steps.map((s, i) => [s.id, i]));
  spec.steps.forEach((s, i) => {
    const at = { step: s.id }, d: Condition = s.done, stuck = (why: string) => add("error", "invalid", "unreachable-step", `Step ${i + 1} can never finish: ${why}`, at);
    if (d.when === "transferred") {
      const a = spec.objects.find((o) => o.id === d.from), b = spec.objects.find((o) => o.id === d.to);
      if (!a || !b) return stuck("it waits for a pour between things that aren't both on the bench.");
      if (a.id === b.id) return stuck("it pours something into itself.");
      if (!isVessel(a.kind) || !isVessel(b.kind)) return stuck(`${!isVessel(a.kind) ? a.label : b.label} doesn't hold chemicals.`);
      if (!a.movable && a.kind !== "burette") stuck(`students can't move ${a.label}. Allow it to be moved.`);
      if (a.hidden || b.hidden) stuck(`${a.hidden ? a.label : b.label} is hidden.`);
      if ((b.sealed ?? b.kind === "rigid_vessel") && !spec.params.some((p) => p.bind.to === "object" && p.bind.id === b.id && p.bind.field === "sealed")) stuck(`${b.label} is closed, so nothing can go in. Open it or add a control that does.`);
      const fills = spec.steps.slice(0, i).some((x) => x.done.when === "transferred" && x.done.to === a.id);
      const liquid = a.contents.some((c) => c.phase === "aq" || c.phase === "l"), have = a.contents.reduce((t, c) => t + (liquid ? (c.phase === "aq" && c.unit === "mL" ? c.qty : c.phase === "l" ? c.unit === "mL" ? c.qty : c.qty : 0) : c.unit === "g" ? c.qty : 0), 0);
      if (!a.contents.length && !fills) stuck(`${a.label} is empty.`);
      else if (!fills && have > 0 && d.atLeast > have + 1e-9 && a.contents.every((c) => c.unit === "mL" || c.unit === "g")) stuck(`it asks for ${n(d.atLeast)} ${liquid ? "mL" : "g"}, but ${a.label} only has ${n(have)}.`);
    }
    if (d.when === "reading") {
      const o = spec.objects.find((x) => x.id === d.id);
      if (!o || !isInstrument(o.kind)) return stuck("it waits for a reading from something that isn't an instrument on the bench.");
      if (o.kind === "ph_meter" && (d.value < 0 || d.value > 14)) stuck("it waits for a pH outside 0 to 14.");
      if (!o.target && !o.movable && o.kind !== "stopwatch") stuck(`${o.label} isn't attached to anything and can't be moved.`);
      if (d.op === "~" && !d.tol) add("warning", "invalid", "no-tolerance", `Step ${i + 1} waits for an exact reading. Give it a tolerance.`, at);
    }
    if (d.when === "param") {
      const p = spec.params.find((x) => x.id === d.id);
      if (!p) return stuck("it waits for a control that doesn't exist.");
      if (p.from && (order.get(p.from) ?? 0) > i) stuck(`"${p.label}" doesn't appear until a later step.`);
      const reach = p.kind === "slider" ? [p.min ?? 0, p.max ?? 0] : p.kind === "choice" ? (p.options ?? []).map((o) => o.value) : [0, 1], lo = Math.min(...reach), hi = Math.max(...reach), t = d.tol ?? 0;
      const ok = d.op === "<" ? lo < d.value : d.op === "<=" ? lo <= d.value : d.op === ">" ? hi > d.value : d.op === ">=" ? hi >= d.value : lo <= d.value + t && hi >= d.value - t;
      if (reach.length && !ok) stuck(`"${p.label}" can't reach ${n(d.value)}.`);
    }
    if (d.when === "rows" && spec.displays.find((x) => x.id === d.id)?.kind !== "table") stuck("it waits for rows in a table that doesn't exist.");
    if (d.when === "answered") {
      const q = spec.questions.find((x) => x.id === d.id);
      if (q && (!q.step || (order.get(q.step) ?? -1) > i)) stuck("its question is asked later. Set the question to appear during this step.");
    }
    if (s.point && "param" in s.point) { const id = s.point.param, p = spec.params.find((x) => x.id === id); if (p?.from && (order.get(p.from) ?? 0) > i) add("warning", "invalid", "early-point", `Step ${i + 1} points at "${p.label}", which appears later.`, at); }
  });
}

// ---------- Follow the steps in the simulation ----------
function dryRun(spec: LabSpec, out: Issue[]) {
  let budget = 700; // small steps
  try {
    const sim = createSim(spec), run = (sec: number) => { let left = Math.min(sec, 1800); while (left > 0 && budget > 0) { const h = Math.min(left, sec > 300 ? 10 : 2); sim.step(h); budget -= Math.ceil(h / 0.5); left -= h; } };
    run(2);
    const meets = (value: number, d: { op: string; value: number; tol?: number }) => (d.op === "<" ? value < d.value : d.op === "<=" ? value <= d.value : d.op === ">" ? value > d.value : d.op === ">=" ? value >= d.value : Math.abs(value - d.value) <= (d.tol ?? 0));
    spec.steps.forEach((s, i) => {
      const d = s.done;
      if (d.when === "transferred") {
        const o = spec.objects.find((x) => x.id === d.from), r = sim.transfer(d.from, d.to, Math.max(d.atLeast, Number(sim.config(d.from, "pour") ?? 1)));
        if (!r.ok && o && !out.some((x) => x.where?.step === s.id && x.level === "error")) out.push({ level: "warning", area: "invalid", code: "step-blocked", message: `Step ${i + 1}: in a test run the pour didn't work. ${r.reason}`, where: { step: s.id } });
        run(4);
      } else if (d.when === "time") run(d.atLeast);
      else if (d.when === "param") { const p = spec.params.find((x) => x.id === d.id); if (p) { const v = d.op === "<" || d.op === "<=" ? Math.min(d.value, p.min ?? d.value) : d.op === "~" ? d.value : Math.max(d.value, p.kind === "slider" ? Math.min(p.max ?? d.value, d.value + (p.step ?? 1)) : d.value); sim.setParam(d.id, v); } run(4); }
      else if (d.when === "reading") {
        const o = spec.objects.find((x) => x.id === d.id);
        for (let k = 0; k < 20; k++) { const r = sim.read(d.id); if (r.ok && meets(r.value, d)) break; run(5); }
        const r = sim.read(d.id);
        if (!r.ok && o?.target) out.push({ level: "warning", area: "limit", code: "step-no-reading", message: `Step ${i + 1} waits for ${o.label}, but in a test run it couldn't give a reading. ${r.reason}`, where: { step: s.id } });
      }
    });
    run(20);
    for (const o of spec.objects) if (o.target && isInstrument(o.kind)) sim.read(o.id);
    const wantsRun = new Set(["overpressure"]);
    for (const x of sim.issues()) if (!out.some((y) => y.code === x.code && JSON.stringify(y.where) === JSON.stringify(x.where))) out.push(wantsRun.has(x.code) ? { ...x, level: "error", message: `${x.message} Use less reactant, a lower temperature, or let the gas out.` } : x);
  } catch (e) {
    out.push({ level: "error", area: "invalid", code: "run-failed", message: `The simulation stopped while testing this lab (${e instanceof Error ? e.message : "unknown error"}). Undo your last change and tell us.` });
  }
}

/** What the model leaves out, in plain words, for this lab. Shown to students. */
export function limitsOf(spec: LabSpec): string[] {
  if (spec.mode === "code") return ["This lab runs its own model. See its guide for what is simplified."];
  const has = (...k: string[]) => spec.objects.some((o) => k.includes(o.kind)), rx = reactionsOf(spec), out: string[] = [];
  const lookup = speciesOf(spec), wet = spec.objects.some((o) => o.contents.some((c) => c.phase === "aq" || c.sp === "H2O"));
  if (wet) out.push("Every solution is perfectly mixed, and dissolving something adds no volume.");
  if (wet) out.push("Ions don't get in each other's way, as they do in strong solutions. pH is shown up to an ionic strength of 1 mol/L and can be off by about 0.1 to 0.2 near the top.");
  if (has("gas_syringe", "balloon", "gas_tube", "rigid_vessel", "pressure_gauge", "gas_readout") || spec.objects.some((o) => o.sealed)) out.push(`Gases follow the ideal gas law, shown up to ${20} atm. The tiny mass of water that turns to vapor is ignored.`);
  if (has("thermometer", "foam_cup", "bomb_calorimeter")) out.push("A solution heats up like the water in it. Heat capacities and heats of reaction don't change with temperature.");
  if (has("hot_plate", "burner", "water_bath", "ice_bath", "spirit_burner")) out.push("Heating follows Newton's law of cooling with one temperature for the whole container. Slow evaporation below boiling is left out.");
  if (rx.some((r) => r.type === "complete" && !r.note?.startsWith("Always on"))) out.push("Reactions without a rate law finish within a few seconds. Their real speed isn't modeled.");
  if (rx.some((r) => r.type === "kinetic")) out.push("Rate laws use one k and one activation energy. The size of solid pieces and stirring don't change the speed.");
  if (rx.some((r) => r.type === "equilibrium") || wet) out.push("Equilibrium constants follow the van 't Hoff equation from their value at 25 °C.");
  if (spec.objects.some((o) => o.contents.some((c) => c.phase === "s" && lookup[c.sp]?.phase === "s"))) out.push("Solids dissolve and settle in a few seconds. Solubility is measured data, or Ksp for solids that barely dissolve.");
  if (has("conductivity_meter")) out.push("Conductivity uses each ion's value in very dilute solution at 25 °C. It reads up to about 15% high near 0.1 mol/L, and isn't shown above that.");
  if (has("colorimeter")) out.push("Absorbance follows Beer's law, only at wavelengths with published data, and only for clear samples.");
  if (has("voltmeter")) out.push("Cell voltages use standard potentials at 25 °C and the Nernst equation. The cell doesn't run down, and the meter draws no current.");
  if (has("power_supply")) out.push("Electrolysis follows Faraday's law with no losses. Making hydrogen and oxygen is given a typical extra voltage of about 0.5 V on each electrode; real electrodes differ.");
  if (rx.some((r) => r.ignite)) out.push("Fuel burns completely, with no soot or carbon monoxide.");
  for (const r of rx) if (r.note && !r.note.startsWith("Always on") && !r.note.startsWith("No rate law: it") && !r.note.startsWith("Complete combustion")) out.push(`${r.label}: ${r.note.replace(/^Simplified: /, "simplified, ")}`);
  for (const r of spec.reactions) if (r.type === "kinetic" && !r.orders?.length) out.push(`${r.label || r.id}: the speed uses the numbers in the equation as orders, which may not match experiments.`);
  return out;
}
