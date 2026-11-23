/*
 * The Luminol Forensics Kit lab as a step-by-step procedure: a pure state machine with no rendering in it, so the
 * 3D scene, the button controls and the unit tests all run exactly the same experiment.
 *
 * Everything here comes from the kit's documented materials (src/content/kits.ts, src/content/lessons.ts) and the
 * existing glow model (luminolGlow in src/lib/labs.ts). Nothing about the chemistry is added:
 *   A.0  predict the last tube that will glow
 *   A.1  solution A (luminol, basic) + solution B (oxidizer) stays dark until a sample with the catalyst goes in
 *   A.2  controls: POSITIVE (tube 1) must glow, CONTROL (tube 6, water) must not
 *   A.3  test tubes 1 to 6 in order, fresh mixed solution each time, three drops, 30 seconds in the blackout sleeve,
 *        rate the glow 0-3, then find the limit of detection
 * Safety (LUM_SAFETY): goggles and gloves for every step with liquids; used solution goes in the waste beaker.
 */
import { luminolGlow } from "@/lib/labs";

export const DILUTION = ["1 in 100", "1 in 1,000", "1 in 10,000", "1 in 100,000", "1 in 1,000,000", "water only"] as const;
export const TUBES = [1, 2, 3, 4, 5, 6] as const;
export const DROPS = 3;
export const OBSERVE_SECONDS = 30;
export const RATING_LABEL = ["0 none", "1 barely", "2 dim", "3 bright"] as const;

export type Room = "dark" | "dim";
export type BeakerId = "control" | "positive" | "test";
export type Bottle = "A" | "B";
export type Rating = 0 | 1 | 2 | 3;
export type ItemId = "tubes" | "solutionA" | "solutionB" | "sleeve" | "pipette" | "beakers" | "gloves" | "manual" | "goggles" | "waste";
export type Speaker = "mara" | "ray";

/** What a person can do in the lab. The scene and the buttons both send these. */
export type Action =
  | { type: "openLid" }
  | { type: "inspect"; item: ItemId }
  | { type: "wear"; item: "goggles" | "gloves" }
  | { type: "predict"; tube: number }
  | { type: "setRoom"; room: Room }
  | { type: "pour"; bottle: Bottle; beaker: BeakerId }
  | { type: "fillPipette"; tube: number }
  | { type: "drop"; beaker: BeakerId }
  | { type: "toSleeve"; beaker: BeakerId }
  | { type: "observe" }
  | { type: "record"; beaker: "control" | "positive"; glowed: boolean }
  | { type: "empty"; beaker: BeakerId }
  | { type: "rate"; tube: number; rating: Rating }
  | { type: "limit"; tube: number }
  | { type: "finish" };

export type Beaker = { a: boolean; b: boolean; sample: number | null; drops: number };
export type State = {
  task: number;
  lidOpen: boolean;
  inspected: ItemId[];
  goggles: boolean;
  gloves: boolean;
  prediction: number | null;
  room: Room;
  beakers: Record<BeakerId, Beaker>;
  pipette: number | null;
  sleeve: BeakerId | null;
  observed: boolean;
  controls: { control: boolean | null; positive: boolean | null };
  ratings: (Rating | null)[];
  /** The glow the model gave for each tube when it was observed (0..1), for the report. */
  seen: (number | null)[];
  limit: number | null;
  done: boolean;
};

export const KIT_ITEMS: { id: ItemId; name: string; inKit: boolean; about: string }[] = [
  { id: "tubes", name: "6 numbered sample tubes", inKit: true, about: "Tube 1 holds a 1 in 100 dilution. Each tube after it is 10 times weaker, down to 1 in 1,000,000 in tube 5. Tube 6 is water only: the control." },
  { id: "solutionA", name: "Solution A", inKit: true, about: "Pre-measured luminol in a basic solution. Luminol only reacts at pH 10 to 12, so this solution is kept basic." },
  { id: "solutionB", name: "Solution B", inKit: true, about: "Pre-measured oxidizer. Mixed with solution A it stays dark: on its own the reaction is far too slow to see." },
  { id: "sleeve", name: "Blackout sleeve", inKit: true, about: "Blocks out room light so a faint glow can be seen. Every observation happens inside it, for 30 seconds." },
  { id: "pipette", name: "Pipette", inKit: true, about: "Measures out the sample: three drops per test, every time, so every tube gets a fair test." },
  { id: "beakers", name: "Beakers", inKit: true, about: "For mixing. In the controls test you label two of them POSITIVE and CONTROL." },
  { id: "gloves", name: "Gloves", inKit: true, about: "Worn for every step with liquids." },
  { id: "manual", name: "60-page student manual", inKit: true, about: "Six sections, A.0 to A.5, from the first prediction to the final verdict. The evidence log is where your results go." },
  { id: "goggles", name: "Safety goggles", inKit: false, about: "From the classroom, not the kit. Everyone wears goggles for every step with liquids." },
  { id: "waste", name: "Waste beaker", inKit: false, about: "The labeled waste beaker. Used solution goes in here, and the teacher collects all of it." },
];
export const itemName = (id: ItemId) => KIT_ITEMS.find((i) => i.id === id)?.name ?? id;
const MUST_INSPECT: ItemId[] = ["tubes", "solutionA", "solutionB", "sleeve"];

export const BEAKER_LABEL: Record<BeakerId, string> = { control: "CONTROL", positive: "POSITIVE", test: "TEST" };

const emptyBeaker = (): Beaker => ({ a: false, b: false, sample: null, drops: 0 });
export const initialState = (): State => ({
  task: 0,
  lidOpen: false,
  inspected: [],
  goggles: false,
  gloves: false,
  prediction: null,
  room: "dim",
  beakers: { control: emptyBeaker(), positive: emptyBeaker(), test: emptyBeaker() },
  pipette: null,
  sleeve: null,
  observed: false,
  controls: { control: null, positive: null },
  ratings: Array(6).fill(null),
  seen: Array(6).fill(null),
  limit: null,
  done: false,
});

/**
 * How bright a beaker glows (0..1) in the blackout sleeve. Luminol needs both solutions (A: luminol at pH 10-12,
 * B: the oxidizer) and a catalyst; the catalyst is in the sample. No sample, no light. The brightness is the
 * existing model for that tube and room.
 */
export function glowOf(b: Beaker, room: Room) {
  if (!b.a || !b.b || b.sample === null || b.drops < DROPS) return 0;
  return luminolGlow(b.sample, room);
}

/** The glow a person would describe, for the observation panel and screen readers. */
export const describeGlow = (g: number) => (g === 0 ? "no glow at all" : g > 0.6 ? "a bright blue glow" : g > 0.3 ? "a dim blue glow" : "a faint, barely-there blue glow");

// ---------- The procedure ----------

export type Phase = "case" | "safety" | "predict" | "controls" | "series" | "limit";
export const PHASES: { id: Phase; title: string; section: string }[] = [
  { id: "case", title: "Open the case", section: "Kit" },
  { id: "safety", title: "Suit up", section: "Safety" },
  { id: "predict", title: "Predict", section: "A.0" },
  { id: "controls", title: "Run the controls", section: "A.2" },
  { id: "series", title: "Find your limit", section: "A.3" },
  { id: "limit", title: "Read the evidence", section: "A.3" },
];

/** Where the camera and the "show me" highlight should go for a task. */
export type Focus = "kit" | "bench" | "sleeve" | "switch" | "rack";

export type Task = {
  id: string;
  phase: Phase;
  objective: string;
  speaker: Speaker;
  line: string;
  /** Optional science note shown with the step. */
  why?: string;
  focus: Focus;
  /** Scene objects to highlight when the person asks "show me". */
  targets: string[];
  accepts: (a: Action, s: State) => boolean;
  complete: (s: State) => boolean;
  /** Is this a decision made in the panel (not in the scene)? */
  decision?: "predict" | "record" | "rate" | "limit" | "finish";
};

const pourTask = (beaker: BeakerId, phase: Phase, speaker: Speaker, line: string, id: string, why?: string): Task => ({
  id,
  phase,
  objective: `Pour solution A and solution B into the ${BEAKER_LABEL[beaker]} beaker`,
  speaker,
  line,
  why,
  focus: "bench",
  targets: ["bottle-A", "bottle-B", `beaker-${beaker}`],
  accepts: (a, s) => a.type === "pour" && a.beaker === beaker && !s.beakers[beaker][a.bottle === "A" ? "a" : "b"],
  complete: (s) => s.beakers[beaker].a && s.beakers[beaker].b,
});

const sampleTask = (tube: number, beaker: BeakerId, phase: Phase, speaker: Speaker, line: string, id: string): Task => ({
  id,
  phase,
  objective: `Add ${DROPS} drops from tube ${tube} to the ${BEAKER_LABEL[beaker]} beaker`,
  speaker,
  line,
  focus: "rack",
  targets: ["pipette", `tube-${tube}`, `beaker-${beaker}`],
  accepts: (a, s) => (a.type === "fillPipette" && a.tube === tube && s.pipette !== tube) || (a.type === "drop" && a.beaker === beaker && s.pipette === tube && s.beakers[beaker].drops < DROPS),
  complete: (s) => s.beakers[beaker].sample === tube && s.beakers[beaker].drops === DROPS,
});

const sleeveTask = (beaker: BeakerId, phase: Phase, id: string, line: string): Task => ({
  id,
  phase,
  objective: `Put the ${BEAKER_LABEL[beaker]} beaker in the blackout sleeve`,
  speaker: "ray",
  line,
  focus: "sleeve",
  targets: [`beaker-${beaker}`, "sleeve"],
  accepts: (a) => a.type === "toSleeve" && a.beaker === beaker,
  complete: (s) => s.sleeve === beaker,
});

const observeTask = (id: string, phase: Phase, what: string): Task => ({
  id,
  phase,
  objective: `Watch ${what} in the sleeve for ${OBSERVE_SECONDS} seconds`,
  speaker: "ray",
  line: `Eyes on the beaker. Give it the full ${OBSERVE_SECONDS} seconds: a faint glow takes a moment to show.`,
  focus: "sleeve",
  targets: ["sleeve"],
  accepts: (a, s) => a.type === "observe" && s.sleeve !== null && !s.observed,
  complete: (s) => s.observed,
});

function buildTasks(): Task[] {
  const t: Task[] = [
    {
      id: "open",
      phase: "case",
      objective: "Open the Luminol Forensics Kit",
      speaker: "ray",
      line: "That's the kit. Lift the lid and let's see what we're working with.",
      focus: "kit",
      targets: ["lid"],
      accepts: (a) => a.type === "openLid",
      complete: (s) => s.lidOpen,
    },
    {
      id: "inspect",
      phase: "case",
      objective: "Inspect the sample tubes, both solutions and the blackout sleeve",
      speaker: "mara",
      line: "Before anyone touches a drop, know your materials. Pick up the tubes, both solutions and the sleeve, and read their labels.",
      focus: "bench",
      targets: ["rack", "bottle-A", "bottle-B", "sleeve"],
      accepts: (a) => a.type === "inspect",
      complete: (s) => MUST_INSPECT.every((i) => s.inspected.includes(i)),
    },
    {
      id: "safety",
      phase: "safety",
      objective: "Put on safety goggles and gloves",
      speaker: "ray",
      line: "Goggles and gloves before any liquid comes out. Every step with liquids, no exceptions. I've seen what skipping it costs.",
      focus: "bench",
      targets: ["goggles", "gloves"],
      accepts: (a, s) => a.type === "wear" && !s[a.item],
      complete: (s) => s.goggles && s.gloves,
    },
    {
      id: "predict",
      phase: "predict",
      objective: "Predict the last tube that will still glow",
      speaker: "mara",
      line: "Each tube is 10 times weaker than the one before. Commit to a prediction now: which is the last tube that will still glow? We'll hold it up against the evidence later.",
      why: "A prediction you write down before testing is one you can honestly check. Changing it afterwards is not science.",
      focus: "rack",
      targets: ["rack"],
      accepts: (a) => a.type === "predict" && a.tube >= 1 && a.tube <= 6,
      complete: (s) => s.prediction !== null,
      decision: "predict",
    },
    {
      id: "lights",
      phase: "controls",
      objective: "Switch off the room lights",
      speaker: "ray",
      line: "Lights off. The sleeve does most of the work, but a faint glow doesn't stand a chance next to the room lights.",
      focus: "switch",
      targets: ["switch"],
      accepts: (a) => a.type === "setRoom",
      complete: (s) => s.room === "dark",
    },
    pourTask(
      "control",
      "controls",
      "mara",
      "Controls first. Before a forensic team trusts a test, it runs two: a known positive that has to glow, and plain water that must not. Mix solution A and solution B in the CONTROL beaker.",
      "fill-control",
      "Luminol needs three things: a basic solution (pH 10 to 12), an oxidizer and a catalyst. Solutions A and B give it the first two.",
    ),
    pourTask("positive", "controls", "ray", "Same again for POSITIVE. Same solutions, same amounts. If the two beakers start out different, the comparison means nothing.", "fill-positive"),
    sampleTask(6, "control", "controls", "ray", "Pipette. Three drops from tube 6, the water, into CONTROL. Count them.", "sample-control"),
    sampleTask(1, "positive", "controls", "ray", "Now three drops from tube 1 into POSITIVE. That's the strongest sample in the kit.", "sample-positive"),
    sleeveTask("control", "controls", "sleeve-control", "CONTROL goes in the sleeve first."),
    observeTask("observe-control", "controls", "CONTROL"),
    {
      id: "record-control",
      phase: "controls",
      objective: "Record whether CONTROL glowed",
      speaker: "mara",
      line: "Did CONTROL glow? Record what you saw, not what you expected to see.",
      focus: "sleeve",
      targets: ["sleeve"],
      accepts: (a) => a.type === "record" && a.beaker === "control",
      complete: (s) => s.controls.control !== null,
      decision: "record",
    },
    sleeveTask("positive", "controls", "sleeve-positive", "Swap in POSITIVE."),
    observeTask("observe-positive", "controls", "POSITIVE"),
    {
      id: "record-positive",
      phase: "controls",
      objective: "Record whether POSITIVE glowed",
      speaker: "mara",
      line: "And POSITIVE? Same question, same honesty.",
      why: "The mix stayed clear and dark until the sample went in, then it gave off light. Light appearing is evidence that a chemical reaction happened.",
      focus: "sleeve",
      targets: ["sleeve"],
      accepts: (a) => a.type === "record" && a.beaker === "positive",
      complete: (s) => s.controls.positive !== null,
      decision: "record",
    },
  ];

  for (const tube of TUBES) {
    if (tube > 1)
      t.push({
        id: `empty-${tube}`,
        phase: "series",
        objective: "Empty the TEST beaker into the waste beaker",
        speaker: "ray",
        line: tube === 2 ? "Used solution goes in the waste beaker. Fresh mixed solution for every tube: never test on top of an old one." : "Into the waste beaker. Fresh start.",
        focus: "bench",
        targets: ["beaker-test", "waste"],
        accepts: (a) => a.type === "empty" && a.beaker === "test",
        complete: (s) => !s.beakers.test.a && !s.beakers.test.b && s.beakers.test.drops === 0,
      });
    t.push(
      pourTask(
        "test",
        "series",
        tube === 1 ? "mara" : "ray",
        tube === 1
          ? "Controls passed: water stayed dark and tube 1 glowed, so we can trust the test. Now find your limit. Tubes 1 to 6, in order, the same steps every time. Fresh mixed solution in the TEST beaker."
          : `Fresh mixed solution for tube ${tube}.`,
        `fill-test-${tube}`,
        tube === 1 ? "The iron in blood is the catalyst. It speeds the reaction up without being used up. No catalyst, no light; less catalyst, less light." : undefined,
      ),
      sampleTask(tube, "test", "series", "ray", `Three drops from tube ${tube} (${DILUTION[tube - 1]}).`, `sample-${tube}`),
      sleeveTask("test", "series", `sleeve-${tube}`, "Into the sleeve."),
      observeTask(`observe-${tube}`, "series", `tube ${tube}`),
      {
        id: `rate-${tube}`,
        phase: "series",
        objective: `Rate the glow of tube ${tube}`,
        speaker: "mara",
        line: tube === 1 ? "Rate it: 3 bright, 2 dim, 1 barely, 0 none. Your eyes are the instrument, so be consistent." : `Rate tube ${tube}.`,
        why: tube === 5 ? "Tube 5 holds a millionth of what tube 1 holds. Is it a millionth as bright? Compare your ratings." : undefined,
        focus: "sleeve",
        targets: ["sleeve"],
        accepts: (a) => a.type === "rate" && a.tube === tube,
        complete: (s) => s.ratings[tube - 1] !== null,
        decision: "rate",
      },
    );
  }

  t.push(
    {
      id: "limit",
      phase: "limit",
      objective: "Choose your limit of detection",
      speaker: "mara",
      line: "Look at your evidence log. Which is the last tube that glowed for you? That's your limit of detection: the faintest trace this test can see.",
      focus: "bench",
      targets: [],
      accepts: (a) => a.type === "limit" && a.tube >= 1 && a.tube <= 6,
      complete: (s) => s.limit !== null,
      decision: "limit",
    },
    {
      id: "finish",
      phase: "limit",
      objective: "Check your prediction and close the case file",
      speaker: "mara",
      line: "Now the part that matters. Hold your result up against your prediction.",
      focus: "bench",
      targets: [],
      accepts: (a) => a.type === "finish",
      complete: (s) => s.done,
      decision: "finish",
    },
  );
  return t;
}

export const TASKS = buildTasks();
export const currentTask = (s: State): Task | null => TASKS[s.task] ?? null;

// ---------- Applying actions ----------

export type Feedback = { speaker: Speaker; text: string };
export type Result = { state: State; ok: boolean; feedback?: Feedback; achievement?: string };

/** Actions allowed at any time, whatever the current task is. */
function isFree(a: Action, s: State) {
  if (a.type === "inspect") return s.lidOpen || a.item === "goggles" || a.item === "waste";
  if (a.type === "setRoom") return true;
  return false;
}

function effect(s: State, a: Action): State {
  const n: State = { ...s, beakers: { ...s.beakers }, controls: { ...s.controls }, ratings: [...s.ratings], seen: [...s.seen] };
  switch (a.type) {
    case "openLid":
      n.lidOpen = true;
      break;
    case "inspect":
      if (!n.inspected.includes(a.item)) n.inspected = [...n.inspected, a.item];
      break;
    case "wear":
      n[a.item] = true;
      break;
    case "predict":
      n.prediction = a.tube;
      break;
    case "setRoom":
      n.room = a.room;
      break;
    case "pour":
      n.beakers[a.beaker] = { ...n.beakers[a.beaker], [a.bottle === "A" ? "a" : "b"]: true };
      break;
    case "fillPipette":
      n.pipette = a.tube;
      break;
    case "drop": {
      const b = n.beakers[a.beaker];
      n.beakers[a.beaker] = { ...b, sample: s.pipette, drops: b.drops + 1 };
      if (b.drops + 1 >= DROPS) n.pipette = null;
      break;
    }
    case "toSleeve":
      n.sleeve = a.beaker;
      n.observed = false;
      break;
    case "observe": {
      n.observed = true;
      const b = n.sleeve ? n.beakers[n.sleeve] : null;
      if (n.sleeve === "test" && b?.sample) n.seen[b.sample - 1] = glowOf(b, n.room);
      break;
    }
    case "record":
      n.controls[a.beaker] = a.glowed;
      break;
    case "empty":
      n.beakers[a.beaker] = emptyBeaker();
      if (n.sleeve === a.beaker) n.sleeve = null;
      break;
    case "rate":
      n.ratings[a.tube - 1] = a.rating;
      n.sleeve = null; // the beaker comes back out to the bench
      break;
    case "limit":
      n.limit = a.tube;
      break;
    case "finish":
      n.done = true;
      break;
  }
  return n;
}

/** Why an action can't happen yet, in the voice of whoever would say it. */
function refusal(s: State, a: Action, task: Task | null): Feedback {
  const obj = task ? task.objective.charAt(0).toLowerCase() + task.objective.slice(1) : "";
  if (!task) return { speaker: "mara", text: "The case file is closed. Nice work." };
  if (a.type === "drop" && s.pipette === null) return { speaker: "ray", text: "The pipette's empty. Draw up the sample from the tube first." };
  if (a.type === "drop" && s.beakers[a.beaker].drops >= DROPS) return { speaker: "ray", text: `${DROPS} drops. Every beaker gets the same amount, or the comparison is worthless. I've seen a case thrown out over less.` };
  if (a.type === "drop") return { speaker: "ray", text: `Wrong beaker. Those drops go in ${task.targets.find((x) => x.startsWith("beaker-"))?.replace("beaker-", "").toUpperCase() ?? "the right beaker"}.` };
  if (a.type === "fillPipette" && task.id.startsWith("sample-")) {
    const want = Number(task.targets.find((x) => x.startsWith("tube-"))?.slice(5));
    return { speaker: "ray", text: want ? `Not that one. We go in order: tube ${want} is next.` : `Not yet: ${obj}.` };
  }
  if ((a.type === "pour" || a.type === "fillPipette") && (!s.goggles || !s.gloves)) return { speaker: "ray", text: "Goggles and gloves first. No liquids until you're suited up." };
  if (a.type === "pour" && s.beakers[a.beaker][a.bottle === "A" ? "a" : "b"]) return { speaker: "ray", text: `Solution ${a.bottle} is already in there. Pre-measured means once.` };
  if (a.type === "toSleeve" && s.beakers[a.beaker].drops < DROPS) return { speaker: "ray", text: "Nothing to see yet. That beaker still needs its sample." };
  if (a.type === "openLid" && s.lidOpen) return { speaker: "ray", text: "It's open. Everything's out on the bench." };
  return { speaker: task.speaker, text: `Not yet. First, ${obj}.` };
}

const ACHIEVEMENTS: Record<string, string> = {
  open: "Case opened",
  inspect: "Know your materials",
  safety: "Suited up",
  predict: "Prediction on record",
  "record-positive": "Controls pass",
  "rate-6": "Six tubes tested",
  finish: "Case file closed",
};

/** Applies one action. Wrong-order actions change nothing and say why. */
export function apply(s: State, a: Action): Result {
  const task = currentTask(s);
  const free = isFree(a, s);
  if (!free && (!task || !task.accepts(a, s))) return { state: s, ok: false, feedback: refusal(s, a, task) };
  let n = effect(s, a);
  // Record decisions are checked against what was actually seen: a control that's recorded wrongly is a failed control.
  if (a.type === "record") {
    const actual = glowOf(s.beakers[a.beaker], s.room) > 0;
    if (a.glowed !== actual)
      return { state: s, ok: false, feedback: { speaker: "mara", text: a.beaker === "control" ? "Look again. Write down what the beaker did, not what you expected. If the water had glowed, nothing else this test says could be trusted." : "Look again. The beaker is still in the sleeve: did it give off light or not?" } };
  }
  let achievement: string | undefined;
  while (n.task < TASKS.length && TASKS[n.task].complete(n)) {
    achievement = ACHIEVEMENTS[TASKS[n.task].id] ?? achievement;
    n = { ...n, task: n.task + 1 };
  }
  return { state: n, ok: true, achievement };
}

/** Progress through the whole procedure, 0..1. */
export const progress = (s: State) => Math.min(1, s.task / TASKS.length);

/** The data the lab saves: same shape as the original online lab (room, ratings, limit), plus prediction and controls. */
export function resultData(s: State) {
  return {
    room: s.room,
    ratings: s.ratings.map((r) => r ?? -1),
    limit: s.limit ?? 0,
    prediction: s.prediction ?? 0,
    controlsPassed: s.controls.control === false && s.controls.positive === true,
  };
}

/**
 * The buttons that do the current task without the 3D scene (keyboard, screen reader, touch fallback). Each is a real
 * action that goes through apply(), exactly like a drag in the scene.
 */
export function actionsFor(s: State): { label: string; action: Action }[] {
  const task = currentTask(s);
  if (!task || task.decision) return [];
  const out: { label: string; action: Action }[] = [];
  if (task.id === "open") out.push({ label: "Open the lid", action: { type: "openLid" } });
  if (task.id === "inspect") for (const i of MUST_INSPECT) if (!s.inspected.includes(i)) out.push({ label: `Inspect: ${itemName(i)}`, action: { type: "inspect", item: i } });
  if (task.id === "safety") {
    if (!s.goggles) out.push({ label: "Put on goggles", action: { type: "wear", item: "goggles" } });
    if (!s.gloves) out.push({ label: "Put on gloves", action: { type: "wear", item: "gloves" } });
  }
  if (task.id === "lights") out.push({ label: "Switch the room lights off", action: { type: "setRoom", room: "dark" } });
  for (const b of ["control", "positive", "test"] as BeakerId[]) {
    for (const bottle of ["A", "B"] as Bottle[]) {
      const a: Action = { type: "pour", bottle, beaker: b };
      if (task.accepts(a, s)) out.push({ label: `Pour solution ${bottle} into ${BEAKER_LABEL[b]}`, action: a });
    }
    const d: Action = { type: "drop", beaker: b };
    if (task.accepts(d, s)) out.push({ label: `Add a drop to ${BEAKER_LABEL[b]} (${s.beakers[b].drops} of ${DROPS})`, action: d });
    const sl: Action = { type: "toSleeve", beaker: b };
    if (task.accepts(sl, s)) out.push({ label: `Put ${BEAKER_LABEL[b]} in the blackout sleeve`, action: sl });
    const e: Action = { type: "empty", beaker: b };
    if (task.accepts(e, s)) out.push({ label: `Empty ${BEAKER_LABEL[b]} into the waste beaker`, action: e });
  }
  for (const tube of TUBES) {
    const f: Action = { type: "fillPipette", tube };
    if (task.accepts(f, s)) out.push({ label: `Draw up the sample from tube ${tube}`, action: f });
  }
  return out;
}
