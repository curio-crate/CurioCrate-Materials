import { describe, expect, it } from "vitest";
import { apply, currentTask, glowAt, glowOf, initialState, KIT, majority, resultData, type Input, type State } from "@/components/labs/luminol/case";
import { TASKS } from "@/components/labs/luminol/case-tasks";

const step = (s: State, i: Input) => {
  const r = apply(s, i);
  if (!r.ok) throw new Error(`refused ${JSON.stringify(i)} at ${currentTask(s)?.id}: ${r.feedback?.text}`);
  return r.state;
};

/** Does the current task the right way, as a careful analyst would. */
function doTask(s: State): State {
  const t = currentTask(s)!;
  switch (t.kind) {
    case "read":
      return step(s, { type: "next" });
    case "bench":
      for (const st of t.steps) s = step(s, { type: "tap", spot: st.spot });
      return s;
    case "watch": {
      const v = t.id.endsWith("C") ? s.C : s.T;
      const g = glowOf(v, s.dark, s.adjusted);
      return step(s, { type: "watched", seenAt: t.what === "adjust" || g.level === 0 ? null : g.first });
    }
    case "decide": {
      const f = t.form;
      if (f.type === "predict") return step(s, { type: "predict", wells: [1, 2, 6], same: "differ", suspect: "dana" });
      if (f.type === "mcq") return step(s, { type: "answer", key: f.key, choice: f.best[0] });
      if (f.type === "log") {
        const v = f.target === "control" ? s.C : s.T;
        const g = glowOf(v, s.dark, s.adjusted);
        return step(s, { type: "log", saw: g.level > 0 ? "yes" : "no", sure: "sure", rating: Math.round(g.level) as 0 });
      }
      if (f.type === "board") return step(s, { type: "labList", wells: majority(s) });
      if (f.type === "grid") {
        for (const [p, row] of [["dana", [false, false, false]], ["theo", [true, true, true]], ["priya", [false, false, true]]] as const)
          row.forEach((value, r) => (s = step(s, { type: "grid", suspect: p, row: r, value })));
        return step(s, { type: "name", suspect: "theo" });
      }
      if (f.type === "locker") return step(s, { type: "locker", code: "11:30" });
      if (f.type === "closure") return step(s, { type: "closure", analyst: "Ada", status: "open" });
      if (f.type === "kitcheck") {
        for (const k of KIT) s = step(s, { type: "inspect", id: k.id });
        return step(s, { type: "kitcheck" });
      }
      if (f.type === "darkcheck") return step(s, { type: "darkcheck" });
      if (f.type === "findings") return step(s, { type: "findings" });
      if (f.type === "reveal") return step(s, { type: "reveal" });
      throw new Error(`no answer for ${JSON.stringify(f)}`);
    }
  }
}

const until = (id: string) => {
  let s = initialState();
  while (currentTask(s)?.id !== id) s = doTask(s);
  return s;
};

describe("Case LMN-2026", () => {
  it("runs from the briefing to the signed-off file", () => {
    let s = initialState();
    let guard = 0;
    while (!s.done && guard++ < 500) s = doTask(s);
    expect(s.done).toBe(true);
    expect(s.control.saw).toBe("yes");
    expect(s.logs.map((l) => l.saw)).toEqual(["yes", "yes", "yes", "no", "no", "no"]);
    expect(s.labList).toEqual([1, 2, 3]);
    expect(s.named).toBe("theo");
    expect(resultData(s)).toMatchObject({ predicted: [1, 2, 6], labList: [1, 2, 3], named: "theo", lockerOpened: true });
  });

  it("stays dark until the catalyst goes in, and copper beats every real swab", () => {
    const mixed = { water: true, lum: true, carb: true, h2o2: true, copper: 0, well: null };
    expect(glowOf(mixed, true, true).level).toBe(0);
    const copper = glowOf({ ...mixed, copper: 5 }, true, true);
    for (const w of [1, 2, 3]) {
      const g = glowOf({ ...mixed, well: w }, true, true);
      expect(g.level).toBeGreaterThan(0);
      expect(g.level).toBeLessThan(copper.level);
      expect(g.first).toBeGreaterThan(copper.first);
    }
    for (const w of [4, 5, 6]) expect(glowOf({ ...mixed, well: w }, true, true).level).toBe(0);
    // no carbonate, almost nothing; room light hides the faint wells; unadjusted eyes miss well 3
    expect(glowOf({ ...mixed, carb: false, well: 1 }, true, true).level).toBeLessThan(0.5);
    expect(glowOf({ ...mixed, well: 2 }, false, false).level).toBe(0);
    expect(glowOf({ ...mixed, well: 3 }, true, false).level).toBe(0);
    // nothing before first light, full brightness a few seconds later
    expect(glowAt({ ...mixed, well: 3 }, true, true, 20)).toBe(0);
    expect(glowAt({ ...mixed, well: 3 }, true, true, 59)).toBeCloseTo(1.3);
  });

  it("refuses the manual's three classic mistakes", () => {
    let s = until("suitup");
    let r = apply(s, { type: "tap", spot: "gloves" });
    expect(r.ok).toBe(false);
    expect(r.feedback?.text).toMatch(/Goggles first/);

    s = until("w1-mix");
    r = apply(s, { type: "tap", spot: "copper" });
    expect(r.ok).toBe(false);
    expect(r.feedback?.text).toMatch(/No copper in Beaker T/);

    s = until("w1-add");
    r = apply(s, { type: "tap", spot: "pipA" });
    expect(r.ok).toBe(false);
    expect(r.feedback?.text).toMatch(/bottles only/);
  });

  it("keeps the order: water, luminol, carbonate, peroxide", () => {
    const s = until("mixC");
    const r = apply(s, { type: "tap", spot: "h2o2" });
    expect(r.ok).toBe(false);
    expect(r.feedback?.text).toMatch(/Next: Water/);
  });

  it("only opens Locker 3 for a time out whose digits add to 5", () => {
    const s = until("locker");
    expect(apply(s, { type: "locker", code: "2:19" }).ok).toBe(false);
    expect(apply(s, { type: "locker", code: "0219" }).feedback?.text).toMatch(/add up to 12/);
    expect(apply(s, { type: "locker", code: "1130" }).state.opened).toBe(true);
  });

  it("will not name a suspect before the grid is right", () => {
    const s = until("grid");
    expect(apply(s, { type: "name", suspect: "theo" }).ok).toBe(false);
  });

  it("has a page reference from the manual on every task", () => {
    for (const t of TASKS) expect(t.page).toBeGreaterThan(0);
  });
});

describe("the public demo", () => {
  it("is six short steps and ends with a glow", () => {
    let s = initialState(true);
    let guard = 0;
    while (!s.done && guard++ < 50) s = doTask(s);
    expect(s.done).toBe(true);
    expect(s.T.well).toBe(1);
    expect(glowOf(s.T, true, false).level).toBeGreaterThan(0);
  });
});
