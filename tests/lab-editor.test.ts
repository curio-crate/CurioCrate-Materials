import { describe, expect, it } from "vitest";
import type { ApparatusInfo } from "@/lib/lab-sim";
import { addObject, commit, duplicateObject, freshId, move, place, redo, removeDisplay, removeObject, removeParam, removePortion, removeQuestion, removeReaction, removeStep, speciesUses, startHistory, undo } from "@/app/(site)/playground/editor/ops";
import { emptySpec, labSpec, parseSpec, type LabSpec } from "@/lib/lab-studio/spec";

const beaker = { id: "beaker", name: "Beaker", group: "Glassware", blurb: "", size: { w: 120, h: 150 }, config: [{ key: "pourMl", label: "Pour", type: "number", default: 10 }] } as unknown as ApparatusInfo;

/** A lab where everything refers to something else. */
const wired = (): LabSpec =>
  labSpec.parse({
    v: 1,
    mode: "visual",
    title: "Wired",
    objects: [
      { id: "a", kind: "beaker", label: "A", x: 200, y: 500, contents: [{ sp: "HCl", phase: "aq", qty: 50, unit: "mL", M: 0.1 }, { sp: "mine", phase: "s", qty: 1, unit: "g" }] },
      { id: "b", kind: "beaker", label: "B", x: 400, y: 500 },
      { id: "ph", kind: "ph-meter", label: "pH", x: 600, y: 500, target: "a" },
    ],
    species: [{ id: "mine", name: "Mine", formula: "NaCl", phase: "s" }],
    libraryReactions: ["neutral"],
    reactions: [{ id: "r1", label: "R", type: "kinetic", k: 1, reactants: [{ sp: "mine", n: 1 }], products: [{ sp: "HCl", n: 1 }] }],
    params: [
      { id: "conc", label: "Conc", kind: "slider", value: 0.1, bind: { to: "content", id: "a", index: 0, field: "M" } },
      { id: "mass", label: "Mass", kind: "slider", value: 1, bind: { to: "content", id: "a", index: 1, field: "qty" } },
      { id: "rate", label: "k", kind: "slider", value: 1, bind: { to: "reaction", id: "r1", field: "k" } },
    ],
    displays: [
      { id: "g", kind: "graph", title: "pH", x: { q: "param", id: "conc" }, y: [{ of: { q: "instrument", id: "ph" }, label: "pH" }, { of: { q: "time" }, label: "t" }] },
      { id: "t", kind: "table", title: "T", cols: [{ of: { q: "instrument", id: "ph" }, label: "pH" }] },
    ],
    steps: [
      { id: "s1", say: "Pour", done: { when: "transferred", from: "a", to: "b" }, point: { object: "a", to: "b" } },
      { id: "s2", say: "Read", done: { when: "reading", id: "ph", op: ">", value: 3 } },
      { id: "s3", say: "Record", done: { when: "rows", id: "t", atLeast: 2 } },
      { id: "s4", say: "Set", done: { when: "param", id: "conc", op: ">", value: 0.2 }, point: { param: "conc" } },
      { id: "s5", say: "Answer", done: { when: "answered", id: "q" } },
    ],
    annotations: [{ id: "n", kind: "arrow", text: "x", x: 100, y: 100, x2: 150, y2: 200, from: "s1", until: "s2" }],
    questions: [{ id: "q", kind: "number", ask: "pH?", answer: { instrument: "ph" }, step: "s2" }],
  });

/** Every id a lab mentions must exist in it. */
function dangling(s: LabSpec) {
  const has = (l: { id: string }[], id: string | undefined) => id === undefined || l.some((x) => x.id === id);
  const bad: string[] = [];
  const need = (ok: boolean, what: string) => ok || bad.push(what);
  for (const o of s.objects) need(has(s.objects, o.target), `target ${o.target}`);
  for (const p of s.params) {
    if (p.bind.to === "object" || p.bind.to === "config" || p.bind.to === "content") need(has(s.objects, p.bind.id), `bind ${p.bind.id}`);
    if (p.bind.to === "content") need(p.bind.index < (s.objects.find((o) => o.id === (p.bind as { id: string }).id)?.contents.length ?? 0), `portion of ${p.id}`);
    if (p.bind.to === "reaction") need(has(s.reactions, p.bind.id), `reaction ${p.bind.id}`);
    need(has(s.steps, p.from), `from ${p.from}`);
  }
  for (const d of s.displays) for (const q of d.kind === "graph" ? [d.x, ...d.y.map((y) => y.of)] : d.cols.map((c) => c.of)) if (q.q !== "time") need(has(q.q === "instrument" ? s.objects : s.params, q.id), `quantity ${q.id}`);
  for (const st of s.steps) {
    const c = st.done;
    if (c.when === "transferred") need(has(s.objects, c.from) && has(s.objects, c.to), `transfer in ${st.id}`);
    if (c.when === "reading") need(has(s.objects, c.id), `reading in ${st.id}`);
    if (c.when === "param") need(has(s.params, c.id), `param in ${st.id}`);
    if (c.when === "rows") need(has(s.displays, c.id), `rows in ${st.id}`);
    if (c.when === "answered") need(has(s.questions, c.id), `question in ${st.id}`);
    if (st.point) need("object" in st.point ? has(s.objects, st.point.object) && has(s.objects, st.point.to) : has(s.params, st.point.param), `point in ${st.id}`);
  }
  for (const a of s.annotations) need(has(s.steps, a.from) && has(s.steps, a.until), `note ${a.id}`);
  for (const q of s.questions) {
    need(has(s.steps, q.step), `step of ${q.id}`);
    if (q.kind === "number" && typeof q.answer === "object") need(has(s.objects, q.answer.instrument), `answer of ${q.id}`);
  }
  return bad;
}

describe("lab editor operations", () => {
  it("starts from a lab with no dangling ids", () => expect(dangling(wired())).toEqual([]));

  it("never leaves a reference to something that was removed", () => {
    const s = wired();
    const edits: [string, LabSpec][] = [
      ...s.objects.map((o): [string, LabSpec] => [`object ${o.id}`, removeObject(s, o.id)]),
      ...s.params.map((p): [string, LabSpec] => [`param ${p.id}`, removeParam(s, p.id)]),
      ...s.displays.map((d): [string, LabSpec] => [`display ${d.id}`, removeDisplay(s, d.id)]),
      ...s.steps.map((x): [string, LabSpec] => [`step ${x.id}`, removeStep(s, x.id)]),
      ["question", removeQuestion(s, "q")],
      ["reaction", removeReaction(s, "r1")],
      ["portion 0", removePortion(s, "a", 0)],
      ["portion 1", removePortion(s, "a", 1)],
    ];
    for (const [what, next] of edits) {
      expect(dangling(next), what).toEqual([]);
      expect(parseSpec(next).ok, what).toBe(true);
    }
  });

  it("keeps a control on its own chemical when an earlier one is removed", () => {
    const p = removePortion(wired(), "a", 0).params;
    expect(p.map((x) => x.id)).toEqual(["mass", "rate"]);
    expect(p[0].bind).toMatchObject({ index: 0, field: "qty" });
  });

  it("says where a chemical is used", () => expect(speciesUses(wired(), "mine")).toEqual(["A", "R"]));

  it("adds and copies equipment with its own id, spot and settings", () => {
    let s = emptySpec();
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      const r = addObject(s, beaker);
      s = r.spec;
      seen.push(r.id);
    }
    expect(new Set(seen).size).toBe(4);
    expect(new Set(s.objects.map((o) => o.x)).size).toBe(4);
    expect(s.objects[0].config).toEqual({ pourMl: 10 });
    const c = duplicateObject(s, seen[0]);
    expect(c.spec.objects).toHaveLength(5);
    expect(seen).not.toContain(c.id);
    expect(parseSpec(c.spec).ok).toBe(true);
  });

  it("makes valid ids from any name", () => {
    expect(freshId(emptySpec(), "2 beakers!")).toBe("beakers");
    expect(freshId(emptySpec(), "水")).toBe("item");
    expect(freshId(wired(), "a")).toBe("a2");
  });

  it("keeps dropped things on the bench, and an arrow's tip with its tail", () => {
    expect(place(wired(), "a", -50, 9999).objects[0]).toMatchObject({ x: 0, y: 580 });
    expect(place(wired(), "n", 130, 90).annotations[0]).toMatchObject({ x: 130, y: 90, x2: 180, y2: 190 });
  });

  it("moves list items and ignores moves off the end", () => {
    expect(move([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(move([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
  });

  it("undoes typing as one step, and separate edits separately", () => {
    const t = (title: string) => ({ ...emptySpec(), title });
    let h = startHistory(t("a"));
    h = commit(h, t("ab"), "title", 1000);
    h = commit(h, t("abc"), "title", 1300);
    h = commit(h, t("moved"), null, 1400);
    expect(undo(h).now.title).toBe("abc");
    expect(undo(undo(h)).now.title).toBe("a");
    expect(redo(undo(h)).now.title).toBe("moved");
    expect(undo(undo(undo(undo(h)))).now.title).toBe("a");
  });
});
