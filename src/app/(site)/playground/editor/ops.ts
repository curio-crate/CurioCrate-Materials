import type { ApparatusInfo } from "@/lib/lab-sim";
import type { Annotation, Condition, DisplayDef, LabObject, LabSpec, ParamDef, Quantity, StepDef } from "@/lib/lab-studio/spec";

// Pure edits to a lab. Every function returns a new spec and leaves no dangling ids behind, so an edit in one panel
// can't silently break another. Tested in tests/lab-editor.test.ts.

const allIds = (s: LabSpec) =>
  new Set([...s.objects, ...s.params, ...s.displays, ...s.steps, ...s.annotations, ...s.questions, ...s.reactions, ...s.species].map((x) => x.id));

/** "beaker", "beaker2", "beaker3"... unique across the whole lab. */
export function freshId(s: LabSpec, base: string) {
  const clean = base.replace(/[^\w-]/g, "").replace(/^[^a-zA-Z]+/, "").slice(0, 30) || "item";
  const used = allIds(s);
  if (!used.has(clean)) return clean;
  let n = 2;
  while (used.has(`${clean}${n}`)) n++;
  return `${clean}${n}`;
}

const STAND_Y = 510;

/** A free spot on the bench: the first gap wide enough, else the middle. */
export function freeX(s: LabSpec, width: number) {
  const taken = s.objects.filter((o) => !o.hidden).map((o) => o.x).sort((a, b) => a - b);
  const w = Math.max(80, width);
  for (let x = 90; x <= 910; x += 20) if (taken.every((t) => Math.abs(t - x) >= w)) return x;
  return 500;
}

export function addObject(s: LabSpec, a: ApparatusInfo): { spec: LabSpec; id: string } {
  const id = freshId(s, a.id);
  const twins = s.objects.filter((o) => o.kind === a.id).length;
  const object: LabObject = {
    id,
    kind: a.id,
    label: twins ? `${a.name} ${twins + 1}` : a.name,
    x: freeX(s, a.size.w),
    y: STAND_Y,
    scale: 1,
    contents: [],
    movable: true,
    config: Object.fromEntries(a.config.map((c) => [c.key, c.default])),
  };
  return { spec: { ...s, objects: [...s.objects, object] }, id };
}

export function updateObject(s: LabSpec, id: string, patch: Partial<LabObject>): LabSpec {
  return { ...s, objects: s.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)) };
}

export function duplicateObject(s: LabSpec, id: string): { spec: LabSpec; id: string } {
  const o = s.objects.find((x) => x.id === id);
  if (!o) return { spec: s, id };
  const copy = { ...structuredClone(o), id: freshId(s, o.id.replace(/\d+$/, "")), label: `${o.label} copy`.slice(0, 60), x: Math.min(1000, o.x + 90) };
  return { spec: { ...s, objects: [...s.objects, copy] }, id: copy.id };
}

const usesInstrument = (q: Quantity, id: string) => q.q === "instrument" && q.id === id;
const usesParam = (q: Quantity, id: string) => q.q === "param" && q.id === id;

/** Drops graph lines and columns that match; a display left with nothing to show goes too. */
function pruneDisplays(displays: DisplayDef[], gone: (q: Quantity) => boolean): DisplayDef[] {
  return displays.flatMap((d): DisplayDef[] => {
    if (d.kind === "table") {
      const cols = d.cols.filter((c) => !gone(c.of));
      return cols.length ? [{ ...d, cols }] : [];
    }
    const y = d.y.filter((l) => !gone(l.of));
    return y.length ? [{ ...d, y, x: gone(d.x) ? { q: "time" } : d.x }] : [];
  });
}

/** A step whose finish condition no longer exists goes back to "the student presses Next". */
const repairSteps = (steps: StepDef[], broken: (c: Condition) => boolean, unpoint: (p: NonNullable<StepDef["point"]>) => boolean): StepDef[] =>
  steps.map((st) => ({ ...st, done: broken(st.done) ? { when: "next" } : st.done, point: st.point && unpoint(st.point) ? undefined : st.point }));

const bindsTo = (p: ParamDef, id: string) => (p.bind.to === "object" || p.bind.to === "config" || p.bind.to === "content") && p.bind.id === id;

export function removeObject(s: LabSpec, id: string): LabSpec {
  let next: LabSpec = {
    ...s,
    objects: s.objects.filter((o) => o.id !== id).map((o) => (o.target === id ? { ...o, target: undefined } : o)),
    displays: pruneDisplays(s.displays, (q) => usesInstrument(q, id)),
    questions: s.questions.map((q) => (q.kind === "number" && typeof q.answer === "object" && q.answer.instrument === id ? { ...q, answer: 0 } : q)),
    steps: repairSteps(
      s.steps,
      (c) => (c.when === "transferred" && (c.from === id || c.to === id)) || (c.when === "reading" && c.id === id),
      (p) => "object" in p && (p.object === id || p.to === id),
    ),
  };
  for (const p of s.params.filter((x) => bindsTo(x, id))) next = removeParam(next, p.id);
  return dropDeadRowConditions(next);
}

export function removeParam(s: LabSpec, id: string): LabSpec {
  return dropDeadRowConditions({
    ...s,
    params: s.params.filter((p) => p.id !== id),
    displays: pruneDisplays(s.displays, (q) => usesParam(q, id)),
    steps: repairSteps(s.steps, (c) => c.when === "param" && c.id === id, (p) => "param" in p && p.param === id),
  });
}

function dropDeadRowConditions(s: LabSpec): LabSpec {
  const tables = new Set(s.displays.filter((d) => d.kind === "table").map((d) => d.id));
  return { ...s, steps: repairSteps(s.steps, (c) => c.when === "rows" && !tables.has(c.id), () => false) };
}

export const removeDisplay = (s: LabSpec, id: string): LabSpec => dropDeadRowConditions({ ...s, displays: s.displays.filter((d) => d.id !== id) });

/** Removing a portion shifts the ones after it: controls bound by position follow, or go with it. */
export function removePortion(s: LabSpec, objectId: string, index: number): LabSpec {
  const o = s.objects.find((x) => x.id === objectId);
  if (!o) return s;
  let next = updateObject(s, objectId, { contents: o.contents.filter((_, i) => i !== index) });
  for (const p of s.params) if (p.bind.to === "content" && p.bind.id === objectId && p.bind.index === index) next = removeParam(next, p.id);
  return { ...next, params: next.params.map((p) => (p.bind.to === "content" && p.bind.id === objectId && p.bind.index > index ? { ...p, bind: { ...p.bind, index: p.bind.index - 1 } } : p)) };
}

export function removeStep(s: LabSpec, id: string): LabSpec {
  const clear = <T extends { from?: string; until?: string }>(x: T): T => ({ ...x, ...(x.from === id && { from: undefined }), ...(x.until === id && { until: undefined }) });
  return {
    ...s,
    steps: s.steps.filter((x) => x.id !== id),
    params: s.params.map((p) => (p.from === id ? { ...p, from: undefined } : p)),
    annotations: s.annotations.map((a) => clear<Annotation>(a)),
    questions: s.questions.map((q) => (q.step === id ? { ...q, step: undefined } : q)),
  };
}

export const removeQuestion = (s: LabSpec, id: string): LabSpec => ({
  ...s,
  questions: s.questions.filter((q) => q.id !== id),
  steps: repairSteps(s.steps, (c) => c.when === "answered" && c.id === id, () => false),
});

export function removeReaction(s: LabSpec, id: string): LabSpec {
  let next: LabSpec = { ...s, reactions: s.reactions.filter((r) => r.id !== id), libraryReactions: s.libraryReactions.filter((r) => r !== id) };
  for (const p of s.params) if (p.bind.to === "reaction" && p.bind.id === id) next = removeParam(next, p.id);
  return next;
}

/** Where a custom chemical is used, so the editor can refuse to delete it instead of breaking the lab. */
export function speciesUses(s: LabSpec, sp: string): string[] {
  const inBottles = s.objects.filter((o) => o.contents.some((c) => c.sp === sp)).map((o) => o.label);
  const inReactions = s.reactions
    .filter((r) => [...r.reactants, ...r.products].some((t) => t.sp === sp) || r.orders?.some((o) => o.sp === sp) || r.catalyst?.sp === sp)
    .map((r) => r.label || "a reaction");
  return [...inBottles, ...inReactions];
}

export function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = list.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Moves whatever was dropped on the stage: an object or a note. An arrow's tip travels with it. */
export function place(s: LabSpec, id: string, x: number, y: number): LabSpec {
  const cx = Math.round(Math.min(1000, Math.max(0, x)));
  const cy = Math.round(Math.min(580, Math.max(0, y)));
  if (s.objects.some((o) => o.id === id)) return updateObject(s, id, { x: cx, y: cy });
  return {
    ...s,
    annotations: s.annotations.map((a) => {
      if (a.id !== id) return a;
      const tip = a.x2 !== undefined && a.y2 !== undefined ? { x2: Math.min(1000, Math.max(0, a.x2 + cx - a.x)), y2: Math.min(580, Math.max(0, a.y2 + cy - a.y)) } : {};
      return { ...a, x: cx, y: cy, ...tip };
    }),
  };
}

// ---------- Undo history ----------

export type History = { past: LabSpec[]; now: LabSpec; future: LabSpec[]; tag: string | null; at: number };
const KEEP = 100;
const MERGE_MS = 900;

export const startHistory = (spec: LabSpec): History => ({ past: [], now: spec, future: [], tag: null, at: 0 });

/** Typing in one field is one undo step: edits with the same tag close together merge. */
export function commit(h: History, spec: LabSpec, tag: string | null, at: number): History {
  if (spec === h.now) return h;
  if (tag && tag === h.tag && at - h.at < MERGE_MS) return { ...h, now: spec, future: [], at };
  return { past: [...h.past, h.now].slice(-KEEP), now: spec, future: [], tag, at };
}
export const undo = (h: History): History => (h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future], tag: null, at: 0 } : h);
export const redo = (h: History): History => (h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1), tag: null, at: 0 } : h);
