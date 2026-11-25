/*
 * Case LMN-2026, the Luminol Field Manual (v13) as a step-by-step lab: a pure state machine with no rendering in it, so
 * the stage, the side panel, the keyboard route and the unit tests all run exactly the same case.
 *
 * Everything here follows the printed manual, page for page:
 *   Briefing  pp. 2-12   the museum break-in, the unit, three people with keys, the timeline, one question
 *   Kit       pp. 13-17  open the case, tick it off, suit up (goggles before gloves)
 *   A.0       pp. 18-20  six swabs: predict the three wells that will glow
 *   A.1       pp. 21-27  why luminol glows: alkaline + oxidiser + catalyst, copper vs peroxidase
 *   A.2       pp. 28-34  the copper control in Beaker 1 (C), Pipette A, dark first, catalyst second
 *   A.3       pp. 35-41  screen wells 1-6 in a fresh Beaker 2 (T), Pipette B, no copper, 60 s each
 *   A.4       pp. 42-46  eight groups, one board, the list the lab will use
 *   A.5       pp. 47-56  the unit's screen, the timeline grid, Evidence Locker 3, clean up, sign it off
 * The only numbers the manual leaves open (how bright each real swab is and how long it takes to show) are set in
 * WELLS so that wells 1-3 glow, slower and fainter than copper, with well 3 the hard call, as pp. 36-41 describe.
 */

export type Speaker = "mara" | "ray";
export type Suspect = "dana" | "theo" | "priya";
export type Rating = 0 | 1 | 2 | 3 | 4 | 5;
export type Saw = "yes" | "no" | "unsure";
export type Sure = "sure" | "fairly" | "guessing";
export type Section = "brief" | "kit" | "A.0" | "A.1" | "A.2" | "A.3" | "A.4" | "A.5";

/** Things on the bench a person can tap (or reach with the buttons). */
export type Spot =
  | "lid"
  | "goggles"
  | "coat"
  | "gloves"
  | "beakerC"
  | "beakerT"
  | "lum"
  | "carb"
  | "h2o2"
  | "copper"
  | "pipA"
  | "pipB"
  | "plate"
  | "sleeve"
  | "sink"
  | "switch"
  | "pencil";

export const SPOT_NAME: Record<Spot, string> = {
  lid: "Kit lid",
  goggles: "Safety goggles",
  coat: "Lab coat",
  gloves: "Gloves",
  beakerC: "Beaker 1 (C)",
  beakerT: "Beaker 2 (T)",
  lum: "Luminol solution",
  carb: "Sodium carbonate",
  h2o2: "Hydrogen peroxide 3%",
  copper: "Copper sulfate dropper",
  pipA: "Pipette A",
  pipB: "Pipette B",
  plate: "6-well plate",
  sleeve: "Blackout sleeve",
  sink: "Sink",
  switch: "Room lights",
  pencil: "Coloured pencil",
};

export const RATING = ["NOTHING", "MAYBE?", "FAINT", "CLEAR", "BRIGHT", "VIVID"] as const;
export const WATCH_SECONDS = 60;
export const DARK_SECONDS = 60;

/** The kit, as listed on manual pp. 13-14, in the order you use it. `about` is what the close-up says. */
export const KIT: { id: string; spot: Spot | null; name: string; qty: string; about: string }[] = [
  { id: "beakerC", spot: "beakerC", name: "Beaker 1, marked C", qty: "100 mL", about: "The control beaker. Copper goes in here and nowhere else. One copper run, then down the sink. It never gets a sample." },
  { id: "beakerT", spot: "beakerT", name: "Beaker 2, marked T", qty: "100 mL", about: "The test beaker. Fresh for every well, rinsed three times at the sink between wells. It never gets copper." },
  { id: "lum", spot: "lum", name: "Luminol solution", qty: "25 mL", about: "The molecule that makes the light. It loses electrons to the peroxide and gives the energy back as blue-green light. Skin and eyes: rinse if it gets on you." },
  { id: "carb", spot: "carb", name: "Sodium carbonate solution", qty: "25 mL", about: "A base. It raises the pH to around 10 to 12, which luminol needs before it will react properly. Hurts eyes." },
  { id: "h2o2", spot: "h2o2", name: "Hydrogen peroxide 3%", qty: "10 mL", about: "The oxidiser. It takes electrons from luminol. Bleaches cloth." },
  { id: "copper", spot: "copper", name: "Copper sulfate", qty: "dropper bottle", about: "A catalyst you add yourself. It always works, so it shows you what yes looks like. Drops only, Beaker 1 only. Never swallow." },
  { id: "plate", spot: "plate", name: "6-well plate", qty: "sealed, wells 1 to 6", about: "One swab from each of six spots in Gallery 3, rinsed into its own well. Keep it flat." },
  { id: "pipA", spot: "pipA", name: "Pipette A", qty: "reagents only", about: "Measures the reagents. It never touches a sample, so the vials stay clean." },
  { id: "pipB", spot: "pipB", name: "Pipette B", qty: "samples only", about: "Moves a whole well into Beaker 2. Rinsed three times between wells." },
  { id: "gloves", spot: "gloves", name: "Gloves", qty: "one pair each", about: "On after your goggles, and on until clean up ends." },
  { id: "sleeve", spot: "sleeve", name: "Blackout sleeve", qty: "1", about: "Blocks the room light so a faint glow can be seen." },
  { id: "pencil", spot: "pencil", name: "Coloured pencil", qty: "1", about: "For your evidence log, and for your Level 2 badge at the end." },
];
export const YOU_BRING = "Safety goggles, tap water, a sink";

/** Where each swab came from (manual p. 19) and what it could tell you. */
export const WELL_SPOTS = [
  { n: 1, place: "Inside the display case", short: "CASE", tells: "Did whoever reached in leave something?" },
  { n: 2, place: "Water in the mop bucket", short: "BUCKET", tells: "Was it on the floor before the mop?" },
  { n: 3, place: "Staff door frame", short: "STAFF DOOR", tells: "Did it leave by the staff door?" },
  { n: 4, place: "Main entrance handle", short: "ENTRANCE", tells: "Did it leave by the front?" },
  { n: 5, place: "Gallery 2 floor", short: "GALLERY 2", tells: "Did the trail go next door?" },
  { n: 6, place: "Front desk", short: "DESK", tells: "Did it go past the desk?" },
] as const;

/**
 * What each well really does in a good, dark run: brightness on the Fig. 11 scale (0-5, continuous) and seconds to
 * first light. Copper is the control. Real swabs carry far less catalyst, so they are fainter and slower (p. 24).
 */
export const COPPER = { level: 4.4, first: 2 };
export const WELLS: { level: number; first: number }[] = [
  { level: 3.1, first: 7 }, // 1 case: the clearest swab
  { level: 2.1, first: 16 }, // 2 bucket: spread thinner by the mop
  { level: 1.3, first: 34 }, // 3 staff door: the hard call, look for the full 60 s
  { level: 0, first: Infinity },
  { level: 0, first: Infinity },
  { level: 0, first: Infinity },
];
export const POSITIVE_WELLS = [1, 2, 3];

/** The other seven groups' lists from the class board (p. 42). Your group is group 4. */
export const OTHER_GROUPS: { group: number; wells: number[] }[] = [
  { group: 1, wells: [1, 2, 3] },
  { group: 2, wells: [1, 2, 3, 4] },
  { group: 3, wells: [1, 2, 3] },
  { group: 5, wells: [1, 3] },
  { group: 6, wells: [1, 2, 3] },
  { group: 7, wells: [1, 2, 3] },
  { group: 8, wells: [1, 2, 3] },
];
export const YOUR_GROUP = 4;

export const SUSPECTS: { id: Suspect; name: string; role: string; tag: string; story: string; out: string }[] = [
  { id: "dana", name: "Dana Reyes", role: "Night security · 2 years", tag: "POI-01", story: "Walked her round at 11:00pm. Says Gallery 3 was fine. Has a bandage on her left hand. Says she cut it on a crate on Tuesday.", out: "6:00am" },
  { id: "theo", name: "Theo Marchetti", role: "Contract cleaner · 7 months", tag: "POI-02", story: "Mops Gallery 3 every night. Signed out at 11:30pm. His cart turned up in the wrong corridor. Says he was in a hurry.", out: "11:30pm" },
  { id: "priya", name: "Priya Anand", role: "Visiting researcher · after hours pass", tag: "POI-03", story: "Signed out at 10:00pm. Her keycard opened the staff door at 2:14am, then again at 2:19am. She says she went back for a laptop.", out: "2:19am" },
];

export const TIMELINE = [
  { t: "10:00pm", what: "Priya signs out", note: "last badge out, main entrance" },
  { t: "11:00pm", what: "Dana walks her round", note: "camera shows Gallery 3 intact" },
  { t: "11:30pm", what: "Theo mops, then leaves", note: "signs out at the staff door" },
  { t: "2:14am", what: "A keycard opens the staff door twice", note: "Priya's card in at 2:14, out at 2:19" },
  { t: "6:14am", what: "The case is found smashed", note: "reported by opening staff" },
];

/** The grid on p. 49. Answers per suspect: [in Gallery 3 11:00-11:30?, could have left the trace before 11:30?, went out the staff door?] */
export const GRID_ROWS = ["In Gallery 3 between 11:00 and 11:30pm?", "Could they have left the trace before 11:30pm?", "Went out the staff door?"];
export const GRID_FACTS = [
  "A · The camera shows Gallery 3 intact at 11:00pm.",
  "B · Dana was on the front desk camera from 11:05pm until 6am. She never moved.",
  "C · Theo mopped and signed out at 11:30pm, through the staff door.",
  "D · Priya's card went in at 2:14am and out at 2:19am. Five minutes. Gallery 3 is a four minute walk from that door, each way.",
];
export const GRID_ANSWERS: Record<Suspect, [boolean, boolean, boolean]> = {
  dana: [false, false, false],
  theo: [true, true, true],
  priya: [false, false, true],
};

// ---------- State ----------

export type Vessel = { water: boolean; lum: boolean; carb: boolean; h2o2: boolean; copper: number; well: number | null };
export type WellLog = { saw: Saw | null; sure: Sure | null; rating: Rating | null; firstLight: number | null };

export type State = {
  i: number;
  /** Progress inside the current bench task: how many of its taps are done. */
  sub: number;
  lidOpen: boolean;
  inspected: string[];
  worn: { goggles: boolean; coat: boolean; gloves: boolean };
  predict: { wells: number[]; same: "same" | "differ" | "unknown" | null; suspect: Suspect | null };
  answers: Record<string, string>;
  C: Vessel;
  T: Vessel;
  /** What the pipettes last held; Pipette B only ever holds a well. */
  pipA: "clean" | "lum" | "carb" | "h2o2";
  pipB: number | null;
  dark: boolean;
  adjusted: boolean;
  sleeve: "C" | "T" | null;
  copperCapped: boolean;
  control: WellLog;
  logs: WellLog[];
  /** Seconds (on the lab clock) when the person tapped "I see light" during the current watch. */
  seenAt: number | null;
  watched: boolean;
  labList: number[];
  court: string | null;
  grid: Record<Suspect, (boolean | null)[]>;
  named: Suspect | null;
  locker: string;
  opened: boolean;
  analyst: string;
  status: "open" | "closed" | "inconclusive" | null;
  done: boolean;
};

const vessel = (): Vessel => ({ water: false, lum: false, carb: false, h2o2: false, copper: 0, well: null });
const log = (): WellLog => ({ saw: null, sure: null, rating: null, firstLight: null });

export const initialState = (): State => ({
  i: 0,
  sub: 0,
  lidOpen: false,
  inspected: [],
  worn: { goggles: false, coat: false, gloves: false },
  predict: { wells: [], same: null, suspect: null },
  answers: {},
  C: vessel(),
  T: vessel(),
  pipA: "clean",
  pipB: null,
  dark: false,
  adjusted: false,
  sleeve: null,
  copperCapped: false,
  control: log(),
  logs: Array.from({ length: 6 }, log),
  seenAt: null,
  watched: false,
  labList: [],
  court: null,
  grid: { dana: [null, null, null], theo: [null, null, null], priya: [null, null, null] },
  named: null,
  locker: "",
  opened: false,
  analyst: "",
  status: null,
  done: false,
});

/**
 * How a beaker glows: brightness on the 0-5 scale and seconds to first light. Luminol needs all four pieces (p. 23):
 * luminol, the carbonate (alkaline), the peroxide (oxidiser) and a catalyst. Copper is one; a swab with peroxidase on
 * it brings its own. Room light hides anything below "clear", and eyes that have not adjusted miss the faintest.
 */
export function glowOf(v: Vessel, dark: boolean, adjusted: boolean) {
  if (!v.lum || !v.h2o2) return { level: 0, first: Infinity };
  const src = v.copper > 0 ? COPPER : v.well ? WELLS[v.well - 1] : { level: 0, first: Infinity };
  let level = v.carb ? src.level : src.level * 0.08;
  if (!dark) level = level >= 3.5 ? level - 2.5 : 0;
  else if (!adjusted) level = level < 1.6 ? 0 : level - 0.6;
  return level <= 0 ? { level: 0, first: Infinity } : { level, first: src.first };
}

/** Brightness the stage shows at a moment of the watch (lab seconds since the catalyst went in). */
export function glowAt(v: Vessel, dark: boolean, adjusted: boolean, t: number) {
  const g = glowOf(v, dark, adjusted);
  if (t < g.first) return 0;
  const ramp = Math.min(1, (t - g.first) / 6);
  return g.level * ramp;
}

// ---------- Tasks ----------

export type Choice = { id: string; label: string; note?: string };

type Base = { id: string; section: Section; page: number; title: string; speaker: Speaker | null; line: string; why?: string };

/** A story page: read it, then continue. */
export type ReadTask = Base & { kind: "read"; card: string };
/** Taps on the bench, in order. Each tap is one real action with what it does written next to it. */
export type BenchTask = Base & { kind: "bench"; view: View; steps: { spot: Spot; label: string; did: string }[] };
/** A timed look in the dark. */
export type WatchTask = Base & { kind: "watch"; view: View; what: "adjust" | "control" | "well"; seconds: number };
/** A decision in the panel. */
export type DecideTask = Base & { kind: "decide"; view: View | null; form: Form };

export type Form =
  | { type: "kitcheck" }
  | { type: "predict" }
  | { type: "mcq"; key: string; question: string; choices: Choice[]; best: string[]; feedback: Record<string, string> }
  | { type: "darkcheck" }
  | { type: "kitcheck" }
  | { type: "log"; target: "control" | number }
  | { type: "findings" }
  | { type: "board" }
  | { type: "reveal" }
  | { type: "grid" }
  | { type: "locker" }
  | { type: "closure" };

export type Task = ReadTask | BenchTask | WatchTask | DecideTask;

/** Where the camera goes for a task. The stage maps these to framings of the bench render. */
export type View = "bench" | "kit" | "beakerC" | "beakerT" | "plate" | "sleeveC" | "sleeveT" | "sink" | "reagents" | "switch" | "dressing";

const read = (id: string, section: Section, page: number, title: string, card: string, speaker: Speaker | null, line: string): ReadTask => ({ kind: "read", id, section, page, title, card, speaker, line });

function wellTasks(n: number): Task[] {
  const first = n === 1;
  const spot = WELL_SPOTS[n - 1];
  return [
    {
      kind: "bench",
      id: `w${n}-mix`,
      section: "A.3",
      page: 37,
      title: `Well ${n} · fresh Beaker 2`,
      speaker: "ray",
      line: first
        ? "Fresh Beaker 2. 100 mL water, then 3 + 3 + 1 mL with Pipette A, rinsing between. No copper anywhere near it."
        : n === 4
          ? "Wells 4 to 6 are where arguments start. Good. Argue. Same recipe: fresh Beaker 2."
          : "Same steps, every well. Fresh Beaker 2.",
      why: first ? "Why fresh? Old mix can carry the last well into the next one." : undefined,
      view: "beakerT",
      steps: [
        { spot: "sink", label: "Water to 100 mL", did: "Beaker 2 filled to the 100 mL mark" },
        { spot: "lum", label: "Luminol, 3 mL", did: "3 mL luminol with Pipette A" },
        { spot: "carb", label: "Carbonate, 3 mL", did: "Pipette A rinsed, 3 mL carbonate" },
        { spot: "h2o2", label: "Peroxide, 1 mL", did: "Pipette A rinsed, 1 mL peroxide" },
      ],
    },
    {
      kind: "bench",
      id: `w${n}-dark`,
      section: "A.3",
      page: 37,
      title: `Well ${n} · dark, 60 s`,
      speaker: first ? "ray" : null,
      line: first ? "Sleeve over Beaker 2, lights off. Before you add anything." : "Sleeve on, lights off.",
      view: "sleeveT",
      steps: [
        { spot: "sleeve", label: "Sleeve over Beaker 2", did: "Beaker 2 is under the sleeve" },
        { spot: "switch", label: "Lights off", did: "Room lights off" },
      ],
    },
    { kind: "watch", id: `w${n}-adjust`, section: "A.3", page: 37, title: "Eyes adjusting", speaker: null, line: "Sixty seconds in the dark before anything goes in.", view: "sleeveT", what: "adjust", seconds: DARK_SECONDS },
    {
      kind: "bench",
      id: `w${n}-add`,
      section: "A.3",
      page: 37,
      title: `Well ${n} · the whole well`,
      speaker: first ? "ray" : null,
      line: first ? "Pipette B. The whole well, every drop. Two slow circles." : `Well ${n}: ${spot.place.toLowerCase()}. Pipette B, the whole well.`,
      why: first ? "Why two pipettes? Pipette A never touches a sample, so the vials stay clean." : undefined,
      view: "plate",
      steps: [
        { spot: "pipB", label: "Pick up Pipette B", did: "Pipette B in hand" },
        { spot: "plate", label: `Draw up well ${n}`, did: `Well ${n} drawn up, every drop` },
        { spot: "beakerT", label: "Into Beaker 2", did: `Well ${n} is in Beaker 2. Two slow circles.` },
      ],
    },
    {
      kind: "watch",
      id: `w${n}-watch`,
      section: "A.3",
      page: 37,
      title: `Well ${n} · watch 60 s`,
      speaker: first ? "ray" : null,
      line: first ? "No looking away. No lights. Faint glows are slow." : "Watch the clock, not just the brightness.",
      view: "sleeveT",
      what: "well",
      seconds: WATCH_SECONDS,
    },
    {
      kind: "decide",
      id: `w${n}-log`,
      section: "A.3",
      page: 38 + Math.floor((n - 1) / 2),
      title: `Evidence log · well ${n}`,
      speaker: n === 3 ? "ray" : n === 2 ? "mara" : null,
      line:
        n === 3
          ? "Halfway. If you and your partner disagree about a faint glow, write NOT SURE. Calling a guess positive is exactly what that lawyer says you will do."
          : n === 2
            ? "Fill each box before you start the next well. Do not go back and tidy an old one."
            : `Well ${n}, ${spot.place.toLowerCase()}. Write down what you actually saw.`,
      view: "sleeveT",
      form: { type: "log", target: n },
    },
    {
      kind: "bench",
      id: `w${n}-rinse`,
      section: "A.3",
      page: 37,
      title: `Well ${n} · sink, rinse ×3`,
      speaker: first ? "ray" : null,
      line: first ? "Lights on. Beaker 2 down the sink, cold tap running. Then Beaker 2 and Pipette B, three rinses each. It takes eight seconds." : "Sink, rinse three times. Beaker 2 and Pipette B, both.",
      view: "sink",
      steps: [
        { spot: "switch", label: "Lights on", did: "Lights on, sleeve off" },
        { spot: "beakerT", label: "Beaker 2 to the sink", did: "Down the sink, tap running" },
        { spot: "sink", label: "Rinse ×3", did: "Beaker 2 and Pipette B rinsed three times" },
      ],
    },
  ];
}

function buildTasks(): Task[] {
  return [
    // Briefing, pp. 2-12
    read("assign", "brief", 2, "You start today", "assignment", null, "It is 7:50 in the morning and there is already a case on your bench."),
    read("unit", "brief", 4, "Who you work for", "unit", "mara", "I am not going to tell you what you will find. If I did, you would find it whether it was there or not."),
    read("scene", "brief", 6, "Gallery 3", "scene", "mara", "Mopping does not remove blood. It spreads it thinner. Something is almost always still there."),
    read("suspects", "brief", 9, "Three people had keys", "suspects", "mara", "Read what they said. A statement is just the story somebody chose to tell you."),
    read("night", "brief", 10, "That night", "timeline", null, "If you can work out when the bleeding happened, you can work out who was there."),
    read("question", "brief", 11, "One question", "question", "ray", "Heads up. Every group gets the same six wells, and you will not all get the same answer. Don't panic, that's the interesting part."),
    // Kit and safety, pp. 13-17
    {
      kind: "bench",
      id: "open",
      section: "kit",
      page: 13,
      title: "Open the case",
      speaker: "ray",
      line: "Read the whole thing before you touch a vial. Everyone who has wrecked a run in this lab skipped that. Me included, back in the day.",
      view: "kit",
      steps: [{ spot: "lid", label: "Open the lid", did: "The case is open" }],
    },
    { kind: "decide", id: "tick", section: "kit", page: 14, title: "Tick it off", speaker: "ray", line: "Missing something? Say so now, not halfway through a run. Tap each thing and read its label.", view: "bench", form: { type: "kitcheck" } },
    {
      kind: "bench",
      id: "suitup",
      section: "kit",
      page: 17,
      title: "Suit up",
      speaker: "ray",
      line: "Goggles before gloves. Otherwise you end up fixing your goggles with chemical on your fingers.",
      view: "dressing",
      steps: [
        { spot: "goggles", label: "Goggles on", did: "Goggles on first" },
        { spot: "coat", label: "Coat done up", did: "Coat done up" },
        { spot: "gloves", label: "Gloves on", did: "Gloves on. They stay on until clean up ends." },
      ],
    },
    // A.0, pp. 18-20
    read("swabs", "A.0", 18, "Six swabs", "swabs", "ray", "Six spots. Some of these are going to have nothing on them. Question is which."),
    { kind: "decide", id: "predict", section: "A.0", page: 20, title: "Predictions locked", speaker: null, line: "A guess made after seeing the answer is not a guess.", view: null, form: { type: "predict" } },
    // A.1, pp. 21-27
    read("why", "A.1", 21, "Why it glows", "chemistry", null, "Luminol does this in a test tube, in a crime scene, and in a glow stick on your wrist. Same chemistry every time."),
    read("catalyst", "A.1", 22, "Two kinds of catalyst", "catalyst", "mara", "Copper tells you the chemistry works. The swabs tell you what was in that room. Keep the two apart."),
    {
      kind: "decide",
      id: "check-carb",
      section: "A.1",
      page: 25,
      title: "Cover the last page",
      speaker: "ray",
      line: "If you can't say it out loud, you don't have it yet. That's not me being harsh, it's just how it works.",
      view: null,
      form: {
        type: "mcq",
        key: "carb",
        question: "What does the sodium carbonate do?",
        choices: [
          { id: "ph", label: "Raises the pH so luminol can react" },
          { id: "light", label: "Makes the light" },
          { id: "catalyst", label: "It is the catalyst" },
        ],
        best: ["ph"],
        feedback: { ph: "Yes. Luminol only reacts properly around pH 10 to 12.", light: "Luminol makes the light. The carbonate gets it ready.", catalyst: "The catalyst is copper or the swab. The carbonate makes it alkaline." },
      },
    },
    {
      kind: "decide",
      id: "check-catalyst",
      section: "A.1",
      page: 23,
      title: "Say it back",
      speaker: "mara",
      line: "Here is the one the whole case rests on.",
      view: null,
      form: {
        type: "mcq",
        key: "catalyst",
        question: "There is no copper in Beaker 2. If a swab glows there, where did the catalyst come from?",
        choices: [
          { id: "swab", label: "The swab brought its own: peroxidase" },
          { id: "peroxide", label: "The peroxide" },
          { id: "nowhere", label: "It can glow without a catalyst" },
        ],
        best: ["swab"],
        feedback: { swab: "Right. That is why a glowing swab means more than glowing copper.", peroxide: "The peroxide is the oxidiser. It is used up. A catalyst is not.", nowhere: "Without a catalyst it reacts unbelievably slowly. Nothing you could ever see." },
      },
    },
    // A.2, pp. 28-34
    {
      kind: "bench",
      id: "mixC",
      section: "A.2",
      page: 28,
      title: "Mix the control",
      speaker: "ray",
      line: "Once, in Beaker 1 (C). Pipette A only, rinsed between. All four in this order.",
      view: "beakerC",
      steps: [
        { spot: "sink", label: "Water to 100 mL", did: "Water into Beaker 1, up to the 100 mL mark. Clear." },
        { spot: "lum", label: "Luminol, 3 mL", did: "3 mL luminol, two slow circles. Clear or a bit cloudy. No glow." },
        { spot: "carb", label: "Carbonate, 3 mL", did: "Pipette A rinsed, 3 mL carbonate. Still clear. pH is up now." },
        { spot: "h2o2", label: "Peroxide, 2 mL", did: "Pipette A rinsed, 2 mL peroxide, gently. Still nothing." },
      ],
    },
    {
      kind: "decide",
      id: "stop",
      section: "A.2",
      page: 29,
      title: "Stop here",
      speaker: "mara",
      line: "You just mixed all three chemicals together. Nothing is glowing. Write yours first, I will know.",
      view: "beakerC",
      form: {
        type: "mcq",
        key: "stop",
        question: "Why is nothing glowing yet?",
        choices: [
          { id: "catalyst", label: "No catalyst yet" },
          { id: "broken", label: "The kit is broken" },
          { id: "light", label: "The lights are on" },
        ],
        best: ["catalyst"],
        feedback: {
          catalyst: "\"Because you have three of the four things it needs. Luminol, alkaline, oxidiser. The fourth is the catalyst. No catalyst, no light. The test is working.\"",
          broken: "\"You have three of the four things it needs. The fourth is the catalyst. No catalyst, no light. The test is working.\"",
          light: "The lights matter later. But even in the dark it would not glow: the fourth piece, the catalyst, is missing.",
        },
      },
    },
    { kind: "decide", id: "darkcheck", section: "A.2", page: 31, title: "Is the room actually dark?", speaker: "ray", line: "Most \"the kit didn't work\" complaints are a room that was not dark.", view: "switch", form: { type: "darkcheck" } },
    {
      kind: "bench",
      id: "darkC",
      section: "A.2",
      page: 31,
      title: "Dark first, catalyst second",
      speaker: "ray",
      line: "Sleeve on Beaker 1, lights off. Do it the other way round and the brightest part is over before your eyes are ready.",
      view: "sleeveC",
      steps: [
        { spot: "sleeve", label: "Sleeve over Beaker 1", did: "Beaker 1 is under the sleeve" },
        { spot: "switch", label: "Lights off", did: "Room lights off" },
      ],
    },
    { kind: "watch", id: "adjustC", section: "A.2", page: 31, title: "Off, wait 60 s", speaker: "ray", line: "Sixty seconds feels like forever in the dark. Count it out loud. Your eyes keep getting more sensitive the whole time.", view: "sleeveC", what: "adjust", seconds: DARK_SECONDS },
    {
      kind: "bench",
      id: "copper",
      section: "A.2",
      page: 32,
      title: "Copper, 5 drops",
      speaker: "ray",
      line: "From the dropper, into Beaker 1. One slow circle.",
      view: "sleeveC",
      steps: [{ spot: "copper", label: "Copper, 5 drops", did: "5 drops of copper in Beaker 1" }],
    },
    { kind: "watch", id: "watchC", section: "A.2", page: 32, title: "Look and rate", speaker: "mara", line: "Your copper control will glow. Watch it so you know what a real positive looks like.", view: "sleeveC", what: "control", seconds: 20 },
    { kind: "decide", id: "logC", section: "A.2", page: 33, title: "Control results", speaker: "mara", line: "Rate it against the strip, never against your memory. Write it down before it fades.", view: "sleeveC", form: { type: "log", target: "control" } },
    {
      kind: "bench",
      id: "cleanC",
      section: "A.2",
      page: 32,
      title: "Cap it, sink it",
      speaker: "ray",
      line: "Cap the copper, it is done for today. Then Beaker 1 down the sink and three rinses. Copper never sees Beaker 2.",
      view: "sink",
      steps: [
        { spot: "copper", label: "Cap the copper", did: "Copper capped, back in the box" },
        { spot: "switch", label: "Lights on", did: "Lights on, sleeve off" },
        { spot: "beakerC", label: "Beaker 1 to the sink", did: "Beaker 1 down the sink, tap running" },
        { spot: "sink", label: "Rinse ×3", did: "Beaker 1 and Pipette A rinsed three times" },
      ],
    },
    // A.3, pp. 35-41
    read("lawyer", "A.3", 35, "The lawyer", "lawyer", null, "The floor was washed. Anything that glows could be cleaning fluid, or the lab's own mess. And the lab cannot prove otherwise."),
    read("prove", "A.3", 36, "So prove it", "prove", "mara", "It is a fair question. A good lawyer should ask it. So screen all six wells, keep your kit clean, and bring me your answer."),
    ...[1, 2, 3, 4, 5, 6].flatMap(wellTasks),
    { kind: "decide", id: "findings", section: "A.3", page: 41, title: "Your group's findings", speaker: "ray", line: "Hang on to this list. Every well you get wrong sends the case the wrong way.", view: "plate", form: { type: "findings" } },
    // A.4, pp. 42-46
    { kind: "decide", id: "board", section: "A.4", page: 43, title: "One board", speaker: "mara", line: "When lists disagree, I don't want to hear who's right. I want to hear what each group did.", view: null, form: { type: "board" } },
    {
      kind: "decide",
      id: "why-differ",
      section: "A.4",
      page: 44,
      title: "Same wells, different answers",
      speaker: "ray",
      line: "Told you. Same wells, different answers. So why?",
      view: null,
      form: {
        type: "mcq",
        key: "differ",
        question: "Group 5 called well 2 dark. What most likely made the difference?",
        choices: [
          { id: "dark", label: "How dark their corner was, or not waiting the full 60 s" },
          { id: "better", label: "They are just worse at this" },
          { id: "wells", label: "They got different wells" },
        ],
        best: ["dark"],
        feedback: {
          dark: "Yes. Darkness, waiting time, how long they kept looking, rinsing, and eyes all change what a person can see.",
          better: "Ask what they did, not who is right. Darkness, waiting time and rinsing all change what a person can see.",
          wells: "Every group got the same six wells. What changed is how each group ran them.",
        },
      },
    },
    {
      kind: "decide",
      id: "court",
      section: "A.4",
      page: 45,
      title: "One list for court",
      speaker: "mara",
      line: "Careful with the word \"nothing\". You did not find nothing. You stopped being able to see.",
      view: null,
      form: {
        type: "mcq",
        key: "court",
        question: "The class has eight lists. Okonkwo can only take one to court. What should she say?",
        choices: [
          { id: "any", label: "Any well anyone saw" },
          { id: "most", label: "What most groups saw" },
          { id: "every", label: "What every group saw" },
          { id: "sure", label: "A list, with how sure" },
        ],
        best: ["sure", "most"],
        feedback: {
          sure: "That is what she takes: what most groups saw, and how sure the room was about each one.",
          most: "Good. And she says how sure the room was, so nobody claims more certainty than they have.",
          any: "One group's lucky call is not evidence. Group 2 saw well 4, nobody else did.",
          every: "Then one tired group decides for everyone. Group 5 alone would drop well 2.",
        },
      },
    },
    // A.5, pp. 47-56
    { kind: "decide", id: "reveal", section: "A.5", page: 47, title: "What lit up", speaker: null, line: "Copy your class list. Then read what the unit's own screen found.", view: null, form: { type: "reveal" } },
    { kind: "decide", id: "grid", section: "A.5", page: 49, title: "Work it out", speaker: "mara", line: "Don't start with the person you like least. Start with the times.", view: null, form: { type: "grid" } },
    { kind: "decide", id: "locker", section: "A.5", page: 50, title: "Evidence Locker 3", speaker: null, line: "The DNA request goes in Locker 3. It only opens for the right file.", view: null, form: { type: "locker" } },
    read("cracked", "A.5", 51, "Case cracked", "cracked", "ray", "Told you. Slow and boring wins."),
    read("limits", "A.5", 52, "What luminol can't do", "limits", "mara", "Good work. Now the part nobody enjoys. Luminol cannot name a person."),
    {
      kind: "bench",
      id: "cleanup",
      section: "A.5",
      page: 53,
      title: "Clean up",
      speaker: "ray",
      line: "Three minutes. Gloves stay on until the last step. Cold tap running the whole time.",
      view: "sink",
      steps: [
        { spot: "sink", label: "Leftovers down the sink", did: "Leftover reagent down the sink, tap on" },
        { spot: "plate", label: "Plate and vials back in the box", did: "Plate, vials and copper back in the box, capped" },
        { spot: "gloves", label: "Gloves off, wash hands", did: "Gloves off. Hands washed." },
      ],
    },
    { kind: "decide", id: "closure", section: "A.5", page: 54, title: "Sign it off", speaker: "mara", line: "File on my desk before lunch.", view: null, form: { type: "closure" } },
  ];
}

export const TASKS: Task[] = buildTasks();
export const currentTask = (s: State): Task | null => (s.done ? null : TASKS[s.i] ?? null);

export const SECTIONS: { id: Section; title: string }[] = [
  { id: "brief", title: "Briefing" },
  { id: "kit", title: "Kit" },
  { id: "A.0", title: "Predict" },
  { id: "A.1", title: "Why it glows" },
  { id: "A.2", title: "Control" },
  { id: "A.3", title: "The screen" },
  { id: "A.4", title: "Class data" },
  { id: "A.5", title: "The case" },
];

export function progress(s: State) {
  return { done: s.done ? TASKS.length : s.i, total: TASKS.length, pct: Math.round(((s.done ? TASKS.length : s.i) / TASKS.length) * 100) };
}

/** The current well in A.3 (1-6), or null outside it. */
export const wellOf = (t: Task | null) => {
  const m = t?.id.match(/^w(\d)-/);
  return m ? Number(m[1]) : null;
};

// ---------- Applying what the person does ----------

export type Input =
  | { type: "next" }
  | { type: "tap"; spot: Spot }
  | { type: "inspect"; id: string }
  | { type: "watched"; seenAt: number | null }
  | { type: "predict"; wells: number[]; same: State["predict"]["same"]; suspect: Suspect }
  | { type: "answer"; key: string; choice: string }
  | { type: "darkcheck" }
  | { type: "kitcheck" }
  | { type: "log"; saw: Saw; sure: Sure; rating: Rating }
  | { type: "findings" }
  | { type: "labList"; wells: number[] }
  | { type: "reveal" }
  | { type: "grid"; suspect: Suspect; row: number; value: boolean }
  | { type: "name"; suspect: Suspect }
  | { type: "locker"; code: string }
  | { type: "closure"; analyst: string; status: NonNullable<State["status"]> };

export type Result = { ok: boolean; state: State; feedback?: { speaker: Speaker; text: string; tone: "info" | "warn" | "ok" } };

const clone = (s: State): State => structuredClone(s);
const advance = (s: State) => {
  s.i += 1;
  s.sub = 0;
  s.seenAt = null;
  s.watched = false;
  if (s.i >= TASKS.length) s.done = true;
};

/** Mistakes the bench refuses, in the words of the person who'd stop you. The manual's own warnings (pp. 15-17). */
function refuse(t: BenchTask, s: State, spot: Spot): string | null {
  const w = wellOf(t);
  if (spot === "copper" && (w || t.id.startsWith("w"))) return "One drop of copper in Beaker 2 and every well after that glows. Including the ones with nothing on them, and you won't know which.";
  if (spot === "gloves" && t.id === "suitup" && !s.worn.goggles) return "Goggles before gloves. Otherwise you end up fixing your goggles with chemical on your fingers.";
  if (spot === "pipA" && t.id.endsWith("-add")) return "Pipette A is reagents only. A sample on Pipette A rides into the vials and into every well after.";
  if (spot === "plate" && (t.id === "mixC" || t.id === "copper")) return "No sample ever touches Beaker 1. It is the control: copper only.";
  if (spot === "beakerC" && w) return "Beaker 1 is the control. Samples go in Beaker 2 only.";
  return null;
}

export function apply(state: State, input: Input): Result {
  const t = currentTask(state);
  if (!t) return { ok: false, state };
  const s = clone(state);
  const ok = (feedback?: Result["feedback"]): Result => ({ ok: true, state: s, feedback });
  const no = (text: string, speaker: Speaker = "ray"): Result => ({ ok: false, state, feedback: { speaker, text, tone: "warn" } });

  switch (input.type) {
    case "next":
      if (t.kind !== "read") return no("Finish this step first.");
      advance(s);
      return ok();

    case "tap": {
      if (t.kind !== "bench") return no("Nothing to do on the bench right now.");
      const step = t.steps[s.sub];
      const bad = refuse(t, s, input.spot);
      if (bad) return no(bad);
      if (!step || input.spot !== step.spot) {
        const want = step ? SPOT_NAME[step.spot] : "";
        return no(t.steps.some((x) => x.spot === input.spot) ? `Same order every time. ${want} first.` : `Not that one yet. Next is: ${want}.`);
      }
      doTap(s, t, step.spot);
      s.sub += 1;
      if (s.sub >= t.steps.length) advance(s);
      return ok({ speaker: "ray", text: step.did, tone: "ok" });
    }

    case "inspect":
      if (!s.inspected.includes(input.id)) s.inspected.push(input.id);
      return ok();

    case "watched": {
      if (t.kind !== "watch") return no("Nothing to watch right now.");
      if (t.what === "adjust") s.adjusted = true;
      else if (t.what === "control") s.control.firstLight = input.seenAt;
      else {
        const w = wellOf(t)!;
        s.logs[w - 1].firstLight = input.seenAt;
      }
      advance(s);
      return ok();
    }

    case "predict":
      if (t.kind !== "decide" || t.form.type !== "predict") return no("Not now.");
      if (input.wells.length !== 3) return no("Circle exactly three wells. Three hold something biological.", "mara");
      s.predict = { wells: [...input.wells].sort(), same: input.same, suspect: input.suspect };
      advance(s);
      return ok({ speaker: "mara", text: "Locked. Come back at the end and see if you were any good.", tone: "info" });

    case "answer": {
      if (t.kind !== "decide" || t.form.type !== "mcq" || t.form.key !== input.key) return no("Not now.");
      const f = t.form;
      s.answers[f.key] = input.choice;
      advance(s);
      return ok({ speaker: t.speaker ?? "mara", text: f.feedback[input.choice] ?? "", tone: f.best.includes(input.choice) ? "ok" : "info" });
    }

    case "kitcheck": {
      if (t.kind !== "decide" || t.form.type !== "kitcheck") return no("Not now.");
      const missing = KIT.filter((k) => !s.inspected.includes(k.id));
      if (missing.length) return no(`Tick everything off first. Still to check: ${missing.map((k) => k.name).join(", ")}.`);
      advance(s);
      return ok();
    }

    case "darkcheck":
      if (t.kind !== "decide" || t.form.type !== "darkcheck") return no("Not now.");
      advance(s);
      return ok();

    case "log": {
      if (t.kind !== "decide" || t.form.type !== "log") return no("Not now.");
      const entry = t.form.target === "control" ? s.control : s.logs[t.form.target - 1];
      entry.saw = input.saw;
      entry.sure = input.sure;
      entry.rating = input.rating;
      advance(s);
      return ok();
    }

    case "findings":
      if (t.kind !== "decide" || t.form.type !== "findings") return no("Not now.");
      advance(s);
      return ok();

    case "labList": {
      if (t.kind !== "decide" || t.form.type !== "board") return no("Not now.");
      const most = majority(s);
      const pick = [...input.wells].sort();
      if (pick.join() !== most.join()) return no(`Go with what most of the class agreed on, not one group's lucky or unlucky call. Count the X's: ${most.length} wells have most of the groups.`, "mara");
      s.labList = pick;
      advance(s);
      return ok({ speaker: "mara", text: `Wells ${pick.join(", ")} go to the lab.`, tone: "ok" });
    }

    case "reveal":
      if (t.kind !== "decide" || t.form.type !== "reveal") return no("Not now.");
      advance(s);
      return ok();

    case "grid": {
      if (t.kind !== "decide" || t.form.type !== "grid") return no("Not now.");
      s.grid[input.suspect][input.row] = input.value;
      return ok();
    }

    case "name": {
      if (t.kind !== "decide" || t.form.type !== "grid") return no("Not now.");
      const wrong = gridMistakes(s);
      if (wrong.length) return no(`Run the grid again, one row at a time. Check: ${wrong[0]}.`, "mara");
      if (input.suspect !== "theo") return no("Only one person fits every row. Look at the grid again.", "mara");
      s.named = input.suspect;
      advance(s);
      return ok({ speaker: "mara", text: "Then prove it to the locker.", tone: "info" });
    }

    case "locker": {
      if (t.kind !== "decide" || t.form.type !== "locker") return no("Not now.");
      const digits = input.code.replace(/\D/g, "");
      if (digits.length !== 4) return no("Their time out, as four digits.", "ray");
      const sum = [...digits].reduce((n, d) => n + Number(d), 0);
      s.locker = digits;
      if (sum !== 5) return no(`The digits add up to ${sum}, not 5. The locker stays shut. Find the time your suspect left the building.`, "ray");
      s.opened = true;
      advance(s);
      return ok({ speaker: "ray", text: "Click. Locker 3 is open.", tone: "ok" });
    }

    case "closure":
      if (t.kind !== "decide" || t.form.type !== "closure") return no("Not now.");
      if (!input.analyst.trim()) return no("Sign it: your analyst name (a first name or a made-up one is fine).", "mara");
      s.analyst = input.analyst.trim().slice(0, 40);
      s.status = input.status;
      advance(s);
      return ok();
  }
}

function doTap(s: State, t: BenchTask, spot: Spot) {
  const w = wellOf(t);
  const into: "C" | "T" = t.id === "mixC" ? "C" : "T";
  switch (spot) {
    case "lid":
      s.lidOpen = true;
      break;
    case "goggles":
    case "coat":
      s.worn[spot] = true;
      break;
    case "gloves":
      if (t.id === "cleanup") s.worn.gloves = false;
      else s.worn.gloves = true;
      break;
    case "sink":
      if (t.id.endsWith("-rinse") || t.id === "cleanC" || t.id === "cleanup") {
        s.pipA = "clean";
        s.pipB = null;
      } else if (t.id === "mixC" || t.id.endsWith("-mix")) s[into] = { ...vessel(), water: true };
      break;
    case "lum":
    case "carb":
    case "h2o2":
      s[into][spot] = true;
      s.pipA = spot;
      break;
    case "sleeve":
      s.sleeve = t.id === "darkC" ? "C" : "T";
      break;
    case "switch":
      s.dark = !s.dark;
      if (!s.dark) {
        s.adjusted = false;
        s.sleeve = null;
      }
      break;
    case "copper":
      if (t.id === "copper") s.C.copper = 5;
      else s.copperCapped = true;
      break;
    case "pipB":
      break;
    case "plate":
      if (w) s.pipB = w;
      break;
    case "beakerT":
      if (t.id.endsWith("-add") && w) s.T.well = w;
      else s.T = vessel();
      break;
    case "beakerC":
      s.C = vessel();
      break;
    case "pencil":
      break;
  }
}

/** Wells most groups called glowing (yours included), from the class board. */
export function classBoard(s: State) {
  const yours = s.logs.map((l, i) => (l.saw === "yes" ? i + 1 : 0)).filter(Boolean);
  const rows = [...OTHER_GROUPS, { group: YOUR_GROUP, wells: yours }].sort((a, b) => a.group - b.group);
  const counts = [1, 2, 3, 4, 5, 6].map((n) => rows.filter((r) => r.wells.includes(n)).length);
  return { rows, counts, yours };
}
export function majority(s: State) {
  const { rows, counts } = classBoard(s);
  return counts.map((c, i) => (c > rows.length / 2 ? i + 1 : 0)).filter(Boolean);
}

export function gridMistakes(s: State) {
  const out: string[] = [];
  for (const p of SUSPECTS)
    GRID_ROWS.forEach((row, r) => {
      const v = s.grid[p.id][r];
      if (v === null) out.push(`${p.name.split(" ")[0]}, "${row}" is empty`);
      else if (v !== GRID_ANSWERS[p.id][r]) out.push(`${p.name.split(" ")[0]}, "${row}"`);
    });
  return out;
}

/** What gets saved for the teacher. */
export function resultData(s: State) {
  return {
    predicted: s.predict.wells,
    gutCall: s.predict.suspect ?? "",
    controlRating: s.control.rating ?? -1,
    controlFirstLight: s.control.firstLight ?? -1,
    wellsSaw: s.logs.map((l) => (l.saw === "yes" ? 1 : l.saw === "unsure" ? 0.5 : 0)),
    wellsRating: s.logs.map((l) => l.rating ?? -1),
    wellsFirstLight: s.logs.map((l) => l.firstLight ?? -1),
    labList: s.labList,
    named: s.named ?? "",
    lockerOpened: s.opened,
    status: s.status ?? "",
    analyst: s.analyst,
  };
}
