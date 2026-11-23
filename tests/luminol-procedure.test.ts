import { describe, expect, it } from "vitest";
import { actionsFor, apply, currentTask, DROPS, glowOf, initialState, progress, resultData, TASKS, type Action, type State } from "@/components/labs/luminol/procedure";
import { luminolGlow } from "@/lib/labs";

const run = (s: State, ...actions: Action[]) => {
  for (const a of actions) {
    const r = apply(s, a);
    if (!r.ok) throw new Error(`refused ${JSON.stringify(a)} at ${currentTask(s)?.id}: ${r.feedback?.text}`);
    s = r.state;
  }
  return s;
};
const pourBoth = (beaker: "control" | "positive" | "test"): Action[] => [
  { type: "pour", bottle: "A", beaker },
  { type: "pour", bottle: "B", beaker },
];
const sample = (tube: number, beaker: "control" | "positive" | "test"): Action[] => [{ type: "fillPipette", tube }, ...Array(DROPS).fill({ type: "drop", beaker })];

/** Everything up to the start of the dilution series, done correctly. */
function throughControls() {
  return run(
    initialState(),
    { type: "openLid" },
    { type: "inspect", item: "tubes" },
    { type: "inspect", item: "solutionA" },
    { type: "inspect", item: "solutionB" },
    { type: "inspect", item: "sleeve" },
    { type: "wear", item: "goggles" },
    { type: "wear", item: "gloves" },
    { type: "predict", tube: 3 },
    { type: "setRoom", room: "dark" },
    ...pourBoth("control"),
    ...pourBoth("positive"),
    ...sample(6, "control"),
    ...sample(1, "positive"),
    { type: "toSleeve", beaker: "control" },
    { type: "observe" },
    { type: "record", beaker: "control", glowed: false },
    { type: "toSleeve", beaker: "positive" },
    { type: "observe" },
    { type: "record", beaker: "positive", glowed: true },
  );
}

describe("Luminol lab procedure", () => {
  it("runs the whole documented procedure, A.0 to A.3, and saves the original lab's data shape", () => {
    let s = throughControls();
    expect(currentTask(s)?.id).toBe("fill-test-1");
    for (let tube = 1; tube <= 6; tube++) {
      if (tube > 1) s = run(s, { type: "empty", beaker: "test" });
      s = run(s, ...pourBoth("test"), ...sample(tube, "test"), { type: "toSleeve", beaker: "test" }, { type: "observe" });
      expect(s.seen[tube - 1]).toBe(luminolGlow(tube, "dark"));
      s = run(s, { type: "rate", tube, rating: tube < 6 ? 1 : 0 });
    }
    s = run(s, { type: "limit", tube: 5 }, { type: "finish" });
    expect(s.done).toBe(true);
    expect(progress(s)).toBe(1);
    expect(resultData(s)).toEqual({ room: "dark", ratings: [1, 1, 1, 1, 1, 0], limit: 5, prediction: 3, controlsPassed: true });
  });

  it("glows only with both solutions, a sample, and the full three drops", () => {
    expect(glowOf({ a: true, b: false, sample: 1, drops: 3 }, "dark")).toBe(0); // no oxidizer
    expect(glowOf({ a: true, b: true, sample: null, drops: 0 }, "dark")).toBe(0); // no catalyst: the mix stays dark
    expect(glowOf({ a: true, b: true, sample: 1, drops: 2 }, "dark")).toBe(0);
    expect(glowOf({ a: true, b: true, sample: 6, drops: 3 }, "dark")).toBe(0); // water
    expect(glowOf({ a: true, b: true, sample: 1, drops: 3 }, "dark")).toBe(luminolGlow(1, "dark"));
  });

  it("refuses steps out of order and says why, without changing anything", () => {
    const s0 = initialState();
    const early = apply(s0, { type: "pour", bottle: "A", beaker: "control" });
    expect(early.ok).toBe(false);
    expect(early.state).toBe(s0);

    let s = throughControls();
    s = run(s, ...pourBoth("test"));
    const wrongTube = apply(s, { type: "fillPipette", tube: 3 });
    expect(wrongTube.ok).toBe(false);
    expect(wrongTube.feedback?.text).toMatch(/tube 1 is next/);
    s = run(s, ...sample(1, "test"));
    expect(apply(s, { type: "drop", beaker: "test" }).ok).toBe(false); // a fourth drop
  });

  it("won't let a control be recorded wrongly", () => {
    const s = throughControls();
    expect(s.controls).toEqual({ control: false, positive: true });
    // Back at the CONTROL decision (water in the sleeve, watched), recording a glow that didn't happen is refused.
    const atRecord = { ...s, task: TASKS.findIndex((t) => t.id === "record-control"), controls: { control: null, positive: null }, sleeve: "control" as const, observed: true };
    const r = apply(atRecord, { type: "record", beaker: "control", glowed: true });
    expect(r.ok).toBe(false);
    expect(r.state).toBe(atRecord);
  });

  it("offers a button for every scene action in the current task", () => {
    let s = initialState();
    expect(actionsFor(s).map((a) => a.label)).toEqual(["Open the lid"]);
    // Drive the whole lab using only the offered buttons plus the decisions made in the panel.
    let guard = 0;
    while (!s.done && guard++ < 500) {
      const t = currentTask(s)!;
      const decision: Record<string, Action> = {
        predict: { type: "predict", tube: 2 },
        record: { type: "record", beaker: t.id.endsWith("control") ? "control" : "positive", glowed: t.id.endsWith("positive") },
        rate: { type: "rate", tube: Number(t.id.split("-")[1]), rating: 2 },
        limit: { type: "limit", tube: 5 },
        finish: { type: "finish" },
      };
      const a = t.decision ? decision[t.decision] : t.id.startsWith("observe") ? ({ type: "observe" } as Action) : actionsFor(s)[0]?.action;
      expect(a, `no action offered for ${t.id}`).toBeDefined();
      s = run(s, a!);
    }
    expect(s.done).toBe(true);
  });

  it("room lights change what can be seen, using the existing glow model", () => {
    let s = throughControls();
    s = run(s, { type: "setRoom", room: "dim" }, ...pourBoth("test"), ...sample(1, "test"), { type: "toSleeve", beaker: "test" }, { type: "observe" });
    expect(s.seen[0]).toBe(luminolGlow(1, "dim"));
    expect(luminolGlow(5, "dim")).toBe(0);
    expect(luminolGlow(5, "dark")).toBeGreaterThan(0);
  });
});

describe("3D lab gestures", () => {
  it("maps each tool-on-target drag to the matching action", async () => {
    const { pairAction } = await import("@/components/labs/luminol/interaction");
    expect(pairAction("bottle-A", "beaker-control")).toEqual({ type: "pour", bottle: "A", beaker: "control" });
    expect(pairAction("pipette", "tube-4")).toEqual({ type: "fillPipette", tube: 4 });
    expect(pairAction("pipette", "beaker-test")).toEqual({ type: "drop", beaker: "test" });
    expect(pairAction("beaker-positive", "sleeve")).toEqual({ type: "toSleeve", beaker: "positive" });
    expect(pairAction("beaker-test", "waste")).toEqual({ type: "empty", beaker: "test" });
    expect(pairAction("bottle-A", "sleeve")).toBeNull(); // meaningless pairings do nothing
    expect(pairAction("pipette", "waste")).toBeNull();
  });

  it("a tap on the thing the step is about does that step", async () => {
    const { tapAction } = await import("@/components/labs/luminol/interaction");
    let s = initialState();
    expect(tapAction(s, "lid")).toEqual({ type: "openLid" });
    expect(tapAction(s, "beaker-control")).toBeNull(); // nothing to do with a beaker yet
    s = throughControls();
    s = run(s, ...pourBoth("test"));
    expect(tapAction(s, "tube-1")).toEqual({ type: "fillPipette", tube: 1 });
    expect(tapAction(s, "tube-2")).toBeNull(); // only the tube that's next
    s = run(s, { type: "fillPipette", tube: 1 });
    expect(tapAction(s, "beaker-test")).toEqual({ type: "drop", beaker: "test" });
    expect(tapAction(s, "switch")).toEqual({ type: "setRoom", room: "dim" });
  });
});
