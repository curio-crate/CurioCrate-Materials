import { z } from "zod";

// What a Playground lab IS. One JSON document, saved as a draft, versioned, reviewed and published as-is. The editor
// writes it, the simulation (src/lib/lab-sim) runs it, the sandboxed frame (public/lab-engine) draws it, and the
// server checks it with this schema on every save. Shared contract: docs/lab-playground.md.
//
// Units, everywhere: mol, mL, g, mol/L, °C, atm, seconds, kJ/mol, J.

export const SPEC_VERSION = 1;
/** Largest saved lab, in characters of JSON (images are stored inside the lab as small data URLs). */
export const MAX_SPEC_CHARS = 900_000;
export const MAX_CODE_CHARS = 200_000;

const id = z.string().regex(/^[a-zA-Z][\w-]{0,39}$/, "Use letters, numbers, - and _ (start with a letter).");
const text = (max: number) => z.string().max(max);
const num = z.number().finite();

/** s = solid, l = pure liquid, g = gas, aq = dissolved in water. */
export const PHASES = ["s", "l", "g", "aq"] as const;
export const phase = z.enum(PHASES);
export type Phase = z.infer<typeof phase>;

/** A substance the designer adds because the built-in library doesn't have it. Missing data means "not modelled". */
export const customSpecies = z.object({
  id,
  name: text(80).min(1),
  /** Plain formula with charge, e.g. "CuSO4", "Fe^3+", "MnO4^-". Molar mass and charge are computed from it. */
  formula: text(60).min(1),
  phase,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /** kJ/mol and J/(mol K) at 25 °C */
  dHf: num.optional(),
  S: num.optional(),
  /** J/(g K) */
  cp: num.positive().optional(),
  /** g/mL (s, l) */
  density: num.positive().optional(),
  pKa: z.array(num).max(4).optional(),
  hazards: z.array(z.enum(["flammable", "corrosive", "toxic", "oxidizer", "irritant", "explosive", "environment", "gas-pressure", "health"])).max(9).optional(),
  source: text(200).optional(),
});
export type CustomSpecies = z.infer<typeof customSpecies>;

const term = z.object({ sp: id, n: num.positive().max(50) });

export const reaction = z.object({
  id,
  label: text(120),
  reactants: z.array(term).min(1).max(8),
  products: z.array(term).min(1).max(8),
  /** complete: goes until a reactant runs out. equilibrium: needs K. kinetic: needs a rate law. */
  type: z.enum(["complete", "equilibrium", "kinetic"]),
  /** Equilibrium constant at 25 °C (activities: mol/L for aq, atm for g; solids and water leave it out). */
  K: num.positive().optional(),
  /** kJ per mole of reaction as written. Left out: worked out from heats of formation when every species has one. */
  dH: num.optional(),
  /** Rate = k [A]^a [B]^b..., in mol/(L s). k is at 25 °C; Ea in kJ/mol gives the Arrhenius temperature effect. */
  k: num.nonnegative().optional(),
  Ea: num.nonnegative().optional(),
  orders: z.array(z.object({ sp: id, order: num.min(-2).max(4) })).max(8).optional(),
  /** Species that speed it up without being used, with its rate multiplier per mol/L (or per gram for solids). */
  catalyst: z.object({ sp: id, factor: num.nonnegative() }).optional(),
});
export type ReactionDef = z.infer<typeof reaction>;

/** Something put in a container. aq: qty in mL at a molarity. */
export const portion = z.object({
  sp: id,
  phase,
  qty: num.nonnegative(),
  unit: z.enum(["g", "mol", "mmol", "mL"]),
  M: num.nonnegative().optional(),
});
export type Portion = z.infer<typeof portion>;

/** One thing on the bench: glassware, a reagent bottle, an instrument, a heater... `kind` is an APPARATUS id. */
export const labObject = z.object({
  id,
  kind: text(40),
  label: text(60),
  /** Bench coordinates: x 0-1000, y 0-580, bottom centre of the object. The bench edge is y = 400. */
  x: num.min(0).max(1000),
  y: num.min(0).max(580),
  scale: num.min(0.4).max(2.5).default(1),
  contents: z.array(portion).max(12).default([]),
  tempC: num.min(-273).max(3000).optional(),
  sealed: z.boolean().optional(),
  /** What an instrument, heater, holder or electrode is attached to. */
  target: id.optional(),
  /** Student can drag it / pour from it. */
  movable: z.boolean().default(true),
  hidden: z.boolean().optional(),
  /** Per-kind settings listed in the APPARATUS catalog (e.g. pour step in mL, heater watts, meter precision). */
  config: z.record(z.string().max(40), z.union([num, z.string().max(200), z.boolean()])).default({}),
});
export type LabObject = z.infer<typeof labObject>;

/** A control the student gets. `bind` is what it changes in the simulation. */
export const param = z.object({
  id,
  label: text(60),
  kind: z.enum(["slider", "choice", "toggle"]),
  unit: text(16).default(""),
  min: num.optional(),
  max: num.optional(),
  step: num.positive().optional(),
  value: z.union([num, z.boolean()]),
  options: z.array(z.object({ label: text(40), value: num })).max(8).optional(),
  bind: z.discriminatedUnion("to", [
    z.object({ to: z.literal("ambient"), field: z.enum(["tempC", "pressureAtm"]) }),
    z.object({ to: z.literal("object"), id, field: z.enum(["tempC", "sealed", "volumeMl"]) }),
    z.object({ to: z.literal("config"), id, key: text(40) }),
    z.object({ to: z.literal("content"), id, index: z.number().int().min(0).max(11), field: z.enum(["qty", "M"]) }),
    z.object({ to: z.literal("reaction"), id, field: z.enum(["k", "K", "Ea", "dH"]) }),
    z.object({ to: z.literal("clock") }),
  ]),
  /** Step id at which it first appears. */
  from: id.optional(),
});
export type ParamDef = z.infer<typeof param>;

/** A value taken from the running simulation. "time" is simulated seconds. */
export const quantity = z.union([z.object({ q: z.literal("time") }), z.object({ q: z.literal("instrument"), id }), z.object({ q: z.literal("param"), id })]);
export type Quantity = z.infer<typeof quantity>;

export const display = z.discriminatedUnion("kind", [
  z.object({ id, kind: z.literal("graph"), title: text(80), x: quantity, y: z.array(z.object({ of: quantity, label: text(40) })).min(1).max(4), live: z.boolean().default(true), xLabel: text(40).optional(), yLabel: text(40).optional() }),
  z.object({ id, kind: z.literal("table"), title: text(80), cols: z.array(z.object({ of: quantity, label: text(40) })).min(1).max(5) }),
]);
export type DisplayDef = z.infer<typeof display>;

const cmp = z.enum(["<", "<=", ">", ">=", "~"]); // ~ : within `tol`
export const condition = z.discriminatedUnion("when", [
  z.object({ when: z.literal("next") }), // the student presses Next
  z.object({ when: z.literal("transferred"), from: id, to: id, atLeast: num.nonnegative().default(0) }), // mL, or g for solids
  z.object({ when: z.literal("reading"), id, op: cmp, value: num, tol: num.nonnegative().optional() }),
  z.object({ when: z.literal("param"), id, op: cmp, value: num, tol: num.nonnegative().optional() }),
  z.object({ when: z.literal("time"), atLeast: num.nonnegative() }), // simulated seconds since the step began
  z.object({ when: z.literal("rows"), id, atLeast: z.number().int().min(1).max(50) }), // rows recorded in a table
  z.object({ when: z.literal("answered"), id }), // a question
]);
export type Condition = z.infer<typeof condition>;

export const step = z.object({
  id,
  say: text(200).min(1),
  note: text(300).optional(),
  hint: text(300).optional(),
  /** What pulses on the bench. */
  point: z.union([z.object({ object: id, to: id.optional() }), z.object({ param: id })]).optional(),
  done: condition,
  /** Shown when this step begins. */
  safety: text(300).optional(),
});
export type StepDef = z.infer<typeof step>;

const image = z.string().regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/).max(280_000);
export const annotation = z.object({
  id,
  kind: z.enum(["label", "arrow", "callout", "image"]),
  text: text(300).default(""),
  x: num.min(0).max(1000),
  y: num.min(0).max(580),
  /** arrow: where it points. image: width. */
  x2: num.min(0).max(1000).optional(),
  y2: num.min(0).max(580).optional(),
  w: num.min(20).max(1000).optional(),
  image: image.optional(),
  alt: text(300).optional(),
  from: id.optional(),
  until: id.optional(),
});
export type Annotation = z.infer<typeof annotation>;

// Students never type free text (see src/app/api/labs/[slug]/runs): choices and numbers only.
export const question = z.discriminatedUnion("kind", [
  z.object({
    id,
    kind: z.literal("choice"),
    ask: text(500).min(1),
    hint: text(300).optional(),
    options: z.array(z.object({ text: text(200), ok: z.boolean(), why: text(300).default("") })).min(2).max(6),
    /** Asked during this step; left out: asked at the end. */
    step: id.optional(),
  }),
  z.object({
    id,
    kind: z.literal("number"),
    ask: text(500).min(1),
    hint: text(300).optional(),
    unit: text(20).default(""),
    /** The right answer: a number, or whatever this instrument reads when the student answers. */
    answer: z.union([num, z.object({ instrument: id })]),
    tolPct: num.min(0).max(100).default(5),
    why: text(300).default(""),
    step: id.optional(),
  }),
]);
export type QuestionDef = z.infer<typeof question>;

export const standard = z.object({ framework: z.enum(["NGSS", "AP"]), code: text(20), title: text(200).default("") });
export type StandardRef = z.infer<typeof standard>;

export const labSpec = z.object({
  v: z.literal(SPEC_VERSION),
  /** visual: everything below runs in the built-in simulation. code: `code` runs instead (Pondera.lab({...})). */
  mode: z.enum(["visual", "code"]),
  title: text(100).min(1),
  summary: text(400).default(""),
  bigIdea: text(400).default(""),
  goals: z.array(text(200)).max(6).default([]),
  minutes: z.number().int().min(1).max(240).default(30),
  gradeBand: text(20).default("9–12"),
  standards: z.array(standard).max(12).default([]),
  safety: z.object({ ppe: z.array(text(60)).max(8).default([]), notices: z.array(z.object({ level: z.enum(["info", "caution", "danger"]), text: text(300) })).max(12).default([]) }).default({ ppe: [], notices: [] }),
  ambient: z.object({ tempC: num.min(-100).max(500).default(22), pressureAtm: num.min(0.01).max(200).default(1), speed: num.min(0.1).max(3600).default(1) }).default({ tempC: 22, pressureAtm: 1, speed: 1 }),
  species: z.array(customSpecies).max(40).default([]),
  /** Reactions switched on for this lab: ids from the built-in library, and the designer's own. */
  libraryReactions: z.array(id).max(60).default([]),
  reactions: z.array(reaction).max(40).default([]),
  objects: z.array(labObject).max(40).default([]),
  params: z.array(param).max(10).default([]),
  displays: z.array(display).max(6).default([]),
  steps: z.array(step).max(30).default([]),
  annotations: z.array(annotation).max(30).default([]),
  questions: z.array(question).max(20).default([]),
  /** Shown to students under "How this model works". The simulation's own limits are added automatically. */
  assumptions: z.array(text(300)).max(12).default([]),
  takeaway: text(400).default(""),
  code: z.string().max(MAX_CODE_CHARS).optional(),
});
export type LabSpec = z.infer<typeof labSpec>;

export const emptySpec = (title = "Untitled lab"): LabSpec => labSpec.parse({ v: SPEC_VERSION, mode: "visual", title });

/** Reads a lab from JSON (a save, an import, a database row). Problems come back as short lines naming the place. */
export function parseSpec(raw: unknown): { ok: true; spec: LabSpec } | { ok: false; problems: string[] } {
  const r = labSpec.safeParse(raw);
  if (!r.success) return { ok: false, problems: r.error.issues.slice(0, 12).map((i) => `${i.path.join(".") || "lab"}: ${i.message}`) };
  if (JSON.stringify(r.data).length > MAX_SPEC_CHARS) return { ok: false, problems: ["This lab is too large to save. Use fewer or smaller images."] };
  return { ok: true, spec: r.data };
}

// ---------- What the simulation reports ----------

/** An instrument never invents a number: when the model can't give one, it says why. */
export type Reading = { ok: true; value: number; unit: string; text: string } | { ok: false; reason: string };

export type Issue = {
  level: "error" | "warning" | "info";
  /** hazard: dangerous combination. invalid: can't exist or run. science: inconsistent. limit: beyond the model. teach: student side. */
  area: "hazard" | "invalid" | "science" | "limit" | "teach";
  code: string;
  message: string;
  /** What to select in the editor, e.g. { object: "beaker1" }. */
  where?: { object?: string; reaction?: string; param?: string; step?: string; question?: string; species?: string; display?: string };
};

// ---------- Messages between a page and the sandboxed lab frame (/api/lab-frame) ----------
// The frame runs in an opaque origin with no network, so designer code can't reach accounts or data. The page must
// check event.source === iframe.contentWindow, and treat everything it receives as untrusted.

export type FrameMode = "student" | "preview" | "edit";
export type ToFrame =
  | { cc: "lab"; type: "load"; spec: LabSpec; mode: FrameMode; theme: "light" | "dark" }
  | { cc: "lab"; type: "select"; id: string | null }
  | { cc: "lab"; type: "command"; name: "reset" | "play" | "pause" | "skip" };
export type FromFrame =
  | { cc: "lab"; type: "ready" }
  | { cc: "lab"; type: "loaded" }
  | { cc: "lab"; type: "select"; id: string | null } // edit mode: object or annotation clicked
  | { cc: "lab"; type: "move"; id: string; x: number; y: number } // edit mode: dropped at a new place
  | { cc: "lab"; type: "readings"; t: number; values: Record<string, Reading> } // preview mode, at most 4 per second
  | { cc: "lab"; type: "limit"; issues: Issue[] } // the running experiment left what the model can do
  | { cc: "lab"; type: "step"; id: string; index: number; total: number }
  | { cc: "lab"; type: "finished"; result: { steps: number; correct: number; asked: number; answers: Record<string, number | boolean> } }
  | { cc: "lab"; type: "error"; message: string };
