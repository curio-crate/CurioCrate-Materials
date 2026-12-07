import "server-only";
import { and, asc, desc, eq, gte, inArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, classAssignments, classes, contentItems, curieKitCatalog, curieQuestionBatches, curieQuestions, kits } from "@/db/schema";
import { SAMPLE_QUESTIONS, type SampleQuestion } from "@/content/curie-sample-questions";
import { validKitIds, type CatalogKit } from "./catalog";
import { roleConfig } from "./config";
import { authorize, callNvidia, CurieError, orgAiEnabled, recordLocal, roleEnabled, SYSTEM_ACTOR } from "./gateway";
import { enqueue, type Job } from "./jobs";
import { questionAudience, type Actor } from "./policy";
import type { ChatMessage } from "./providers";
import { answersMatch, checkQuestion, cleanText, normalizeAnswer, seededShuffle, splitUse, type DraftQuestion, type QType, type QuestionAudience, type QuestionUse } from "./question-check";

/*
 * Home screen questions (docs/curie-ai/plan.pdf, "Home screen question generator (NVIDIA)").
 *
 * Nightly: scheduleNightlyBatches() queues one batch per active unit (course + standard, from the kit catalog) and
 * audience; runQuestionBatchJob() asks the NVIDIA question model for a batch in a fixed JSON format, runs every
 * question through question-check.ts (and, when live, a second model call that solves each question on its own),
 * and stores them all: failed ones with check_status "failed" so staff can see what was dropped.
 * Staff approve a batch (or single questions) in Studio. Only approved, passed questions are ever served.
 *
 * On page load: questionsFor() reads the cache only. It never calls a model. The model sees only the unit, the
 * standard, the audience label and the catalog's kit names, topics and summaries: never anything about a learner.
 */

export const AUDIENCES = ["student", "teacher"] as const;
/** Most batches queued in one night (cost stays flat however big the catalog grows). */
export const NIGHTLY_CAP = 50;
/** Questions asked for per batch. */
export const BATCH_SIZE = 8;
const STUDENT_MAX = 5;
const STUDENT_MIN = 3;
const TEACHER_MAX = 6;
/** A batch still waiting for review (or running) holds back new batches for its unit and audience this long. */
const OPEN_BATCH_DAYS = 14;

// ------------------------------------------------------------------ units

export type Unit = { key: string; course: string; ngssPe: string; kits: CatalogKit[] };

const normPe = (s: string) => cleanText(s).toUpperCase().replace(/\s+/g, "");
const courseOf = (k: Pick<CatalogKit, "course" | "subject">) => cleanText(k.course) || cleanText(k.subject);
export const unitKeyOf = (course: string, ngssPe: string) => `${course}|${normPe(ngssPe)}`;
export function parseUnitKey(key: string): { course: string; ngssPe: string } | null {
  const i = key.lastIndexOf("|");
  if (i <= 0 || i === key.length - 1 || key.length > 200) return null;
  return { course: key.slice(0, i), ngssPe: key.slice(i + 1) };
}

/** Active units: one per (course, standard) among active catalog kits, with the kits that teach it. */
export async function activeUnits(): Promise<Unit[]> {
  const d = await db();
  const rows = await d.select().from(curieKitCatalog).where(eq(curieKitCatalog.status, "active")).orderBy(asc(curieKitCatalog.kitId));
  const units = new Map<string, Unit>();
  for (const k of rows) {
    const course = courseOf(k);
    for (const pe of k.ngssPe) {
      if (!normPe(pe)) continue;
      const key = unitKeyOf(course, pe);
      const u = units.get(key) ?? { key, course, ngssPe: normPe(pe), kits: [] };
      u.kits.push(k);
      units.set(key, u);
    }
  }
  return [...units.values()].sort((a, b) => a.key.localeCompare(b.key));
}

const startOfDay = (now: Date) => new Date(now.toISOString().slice(0, 10) + "T00:00:00Z");
const dayKey = (now: Date) => now.toISOString().slice(0, 10);

// ------------------------------------------------------------------ nightly scheduling

/**
 * Queues tonight's batches: for each active unit × audience without a batch created today (and without one still
 * running or waiting for review), oldest-served first, up to NIGHTLY_CAP a day. Returns how many were queued.
 * Safe to call more than once a day: the second call queues nothing new for the same units.
 */
export async function scheduleNightlyBatches(now = new Date(), cap = NIGHTLY_CAP): Promise<number> {
  if (!(await roleEnabled("questions"))) return 0;
  const units = await activeUnits();
  if (!units.length) return 0;
  const d = await db();
  const today = startOfDay(now);
  const openSince = new Date(today.getTime() - OPEN_BATCH_DAYS * 86400_000);
  const [{ n: queuedToday }] = await d.select({ n: sql<number>`count(*)::int` }).from(curieQuestionBatches).where(gte(curieQuestionBatches.createdAt, today));
  let room = cap - queuedToday;
  if (room <= 0) return 0;

  const recent = await d
    .select({ unitKey: curieQuestionBatches.unitKey, audience: curieQuestionBatches.audience, status: curieQuestionBatches.status, reviewState: curieQuestionBatches.reviewState, kept: curieQuestionBatches.kept, createdAt: curieQuestionBatches.createdAt })
    .from(curieQuestionBatches)
    .where(gte(curieQuestionBatches.createdAt, openSince));
  const blocked = new Set<string>();
  for (const b of recent) {
    const open = b.status === "queued" || b.status === "running" || (b.status === "done" && b.reviewState === "pending" && b.kept > 0);
    if (b.createdAt >= today || open) blocked.add(`${b.unitKey}#${b.audience}`);
  }
  const last = await d
    .select({ unitKey: curieQuestionBatches.unitKey, audience: curieQuestionBatches.audience, at: sql<number>`extract(epoch from max(${curieQuestionBatches.createdAt}))::float8` })
    .from(curieQuestionBatches)
    .groupBy(curieQuestionBatches.unitKey, curieQuestionBatches.audience);
  const lastAt = new Map(last.map((r) => [`${r.unitKey}#${r.audience}`, Number(r.at)]));

  const todo = units
    .flatMap((u) => AUDIENCES.map((audience) => ({ unitKey: u.key, audience, k: `${u.key}#${audience}` })))
    .filter((x) => !blocked.has(x.k))
    .sort((a, b) => (lastAt.get(a.k) ?? 0) - (lastAt.get(b.k) ?? 0) || a.k.localeCompare(b.k));

  let queued = 0;
  for (const t of todo) {
    if (room-- <= 0) break;
    await createBatch(t.unitKey, t.audience);
    queued++;
  }
  return queued;
}

async function createBatch(unitKey: string, audience: QuestionAudience) {
  const d = await db();
  const [batch] = await d.insert(curieQuestionBatches).values({ unitKey, audience, status: "queued", requested: BATCH_SIZE }).returning();
  await enqueue("questions_batch", batch.id);
  return batch;
}

// ------------------------------------------------------------------ prompts (unit, standard, audience, catalog text only)

const STYLE: Record<QuestionAudience, string> = {
  student:
    "Audience: students. Write practice questions a high school student can answer in under a minute. Never ask students to do anything outside a kit's printed steps: no mixing chemicals, no experiments at home, no tasting, smelling or heating anything. Use type discussion at most once.",
  teacher:
    'Audience: teachers. Write warm-ups, exit tickets and discussion prompts for this unit. Start each question with "Warm-up: ", "Exit ticket: " or "Discussion: ". Discussion prompts use type discussion, and their answer_key lists what a good answer mentions.',
};

const FORMAT = [
  "You write short chemistry questions for a school website's home screen.",
  'Reply with JSON only, in this shape: {"questions":[{"question":"...","type":"multiple_choice","choices":["...","...","...","..."],"answer_key":"...","explanation":"...","ngss_pe":"...","kit_id":"..."}]}',
  "Rules:",
  "- type is multiple_choice, short_answer or discussion. Only multiple_choice has choices (4 different ones); for it, answer_key is the exact text of the one correct choice. No 'all of the above'.",
  "- short_answer: answer_key is one word, a number with its units, a formula or a balanced equation (60 characters at most).",
  "- Every fact must be correct for high school chemistry. If you are not sure, leave the question out.",
  "- Numbers: give units, and round answers to the significant figures of the given values.",
  "- Write chemical equations balanced, like 2H2 + O2 → 2H2O.",
  "- explanation: one or two sentences saying why the answer is right.",
  "- ngss_pe: the standard given. kit_id: one of the kit_ids given, or null.",
  "- No names of people, schools or places. No links.",
].join("\n");

/** The two messages sent to the question model. Contains only the unit, the audience and catalog text. */
export function buildPrompt(unit: Pick<Unit, "course" | "ngssPe" | "kits">, audience: QuestionAudience, count = BATCH_SIZE): ChatMessage[] {
  const body = {
    unit: { course: unit.course, standard: unit.ngssPe },
    audience,
    count,
    kits: unit.kits.slice(0, 6).map((k) => ({ kit_id: k.kitId, name: k.name, topics: k.topics, summary: k.summary })),
  };
  return [
    { role: "system", content: `${FORMAT}\n${STYLE[audience]}\nWrite exactly ${count} questions.` },
    { role: "user", content: JSON.stringify(body) },
  ];
}

const RECHECK = [
  "Solve each chemistry question on your own. Don't explain.",
  'Reply with JSON only: {"answers":[{"i":0,"answer":"..."}]}',
  "For multiple_choice, answer with the exact text of the choice you pick. For short_answer, answer with one word, a number with its units, a formula or an equation.",
].join("\n");

export function buildRecheckPrompt(qs: DraftQuestion[]): ChatMessage[] {
  return [
    { role: "system", content: RECHECK },
    { role: "user", content: JSON.stringify({ questions: qs.map((q, i) => ({ i, type: q.type, question: q.question, ...(q.choices ? { choices: q.choices } : {}) })) }) },
  ];
}

/** Model JSON, tolerating ```json fences and a bare array. */
export function parseModelJson(text: string, field: "questions" | "answers"): unknown[] | null {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const v = JSON.parse(t) as unknown;
    if (Array.isArray(v)) return v;
    const list = v && typeof v === "object" ? (v as Record<string, unknown>)[field] : null;
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ local stand-in

const GENERIC_DISTRACTORS = ["Plate tectonics", "Cell division", "Planetary orbits", "Food webs", "Photosynthesis in leaves"];

/**
 * Deterministic template questions built from the catalog rows (topics, safety notes, class periods), for when the
 * question role has no live configuration. They go through question-check like the model's.
 */
export function localQuestions(unit: Unit, audience: QuestionAudience, otherKits: CatalogKit[], count = BATCH_SIZE): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const own = new Set(unit.kits.flatMap((k) => k.topics.map((t) => normalizeAnswer(t))));
  const pool = [...new Set(otherKits.flatMap((k) => k.topics).filter((t) => !own.has(normalizeAnswer(t))))];
  const distractors = [...pool, ...GENERIC_DISTRACTORS.filter((g) => !own.has(normalizeAnswer(g)))];
  const ownPes = new Set(unit.kits.flatMap((k) => k.ngssPe.map(normPe)));
  const otherPes = [...new Set(otherKits.flatMap((k) => k.ngssPe.map(normPe)))].filter((p) => !ownPes.has(p)).sort();
  const pre = (label: string) => (audience === "teacher" ? `${label}: ` : "");
  const base = { ngss_pe: unit.ngssPe };

  for (const k of unit.kits.slice(0, 3)) {
    const topics = k.topics.map(cleanText).filter(Boolean);
    const seed = `${unit.key}|${k.kitId}|${audience}`;
    if (topics.length) {
      const picks = seededShuffle(distractors, seed).filter((x, i, a) => a.findIndex((y) => normalizeAnswer(y) === normalizeAnswer(x)) === i).slice(0, 3);
      if (picks.length === 3) {
        out.push({ ...base, kit_id: k.kitId, type: "multiple_choice", question: `${pre("Warm-up")}Which of these topics is part of the ${k.name}?`, choices: seededShuffle([topics[0], ...picks], seed), answer_key: topics[0], explanation: `The ${k.name} covers ${topics.join(", ")}.` });
      }
    }
    if (otherPes.length >= 2) {
      const choices = seededShuffle([unit.ngssPe, ...seededShuffle(otherPes, seed).slice(0, 3)], `${seed}|pe`);
      out.push({ ...base, kit_id: k.kitId, type: "multiple_choice", question: `${pre("Warm-up")}Which standard does the ${k.name} support?`, choices, answer_key: unit.ngssPe, explanation: `The catalog lists the ${k.name} under ${unit.ngssPe}.` });
    }
    const periods = k.classPeriods === 1 ? "1 class period" : `${k.classPeriods} class periods`;
    out.push({ ...base, kit_id: k.kitId, type: "short_answer", question: `${pre("Exit ticket")}How many class periods does the ${k.name} take?`, answer_key: periods, explanation: `The catalog plans the ${k.name} for ${periods}.` });
    if (k.safetyNotes.trim()) {
      out.push({ ...base, kit_id: k.kitId, type: "discussion", question: `${pre("Discussion")}Why does the ${k.name} ask you to follow this safety note: "${cleanText(k.safetyNotes).slice(0, 160)}"?`, answer_key: audience === "teacher" ? "Look for: how the rule protects people, and why it applies even to small amounts." : "", explanation: "Safety notes protect you and your classmates. Follow them every time, and ask your teacher if anything is unclear." });
    }
    if (topics.length) {
      const t = topics[1] ?? topics[0];
      out.push({ ...base, kit_id: k.kitId, type: "discussion", question: audience === "teacher" ? `Discussion: Where might ${t} show up outside the lab?` : `What is one question you have about ${t}?`, answer_key: audience === "teacher" ? `Look for: a real-world example connected to ${t}.` : "", explanation: audience === "teacher" ? `Connecting ${t} to everyday life helps students see why the ${k.name} matters.` : "There is no single right answer. Share your question with your class." });
    }
  }
  return out.slice(0, count);
}

// ------------------------------------------------------------------ the batch job

async function setBatch(id: string, values: Partial<typeof curieQuestionBatches.$inferInsert>) {
  const d = await db();
  await d.update(curieQuestionBatches).set(values).where(eq(curieQuestionBatches.id, id));
}

type Checked = { q: DraftQuestion; ok: boolean; reasons: string[] };

/**
 * Runs one queued batch (job kind "questions_batch", refId = batch id). Wired into the /api/cron/curie sweep.
 * Throws on a provider error or unreadable reply so the job queue retries it (the batch is marked failed meanwhile).
 */
export async function runQuestionBatchJob(job: Job): Promise<void> {
  const d = await db();
  const [batch] = await d.select().from(curieQuestionBatches).where(eq(curieQuestionBatches.id, job.refId));
  if (!batch || batch.status === "done") return;
  const audience: QuestionAudience = batch.audience === "teacher" ? "teacher" : "student";
  await setBatch(batch.id, { status: "running" });

  try {
    await authorize(SYSTEM_ACTOR, "questions.review", "questions");
  } catch (e) {
    if (e instanceof CurieError) return setBatch(batch.id, { status: "failed" }); // switched off: nothing to retry
    throw e;
  }

  const units = await activeUnits();
  const unit = units.find((u) => u.key === batch.unitKey);
  if (!unit) return setBatch(batch.id, { status: "failed" }); // the unit's kits were retired

  let raw: unknown[] | null;
  let model = "local";
  let live = false;
  try {
    const r = await callNvidia("questions", SYSTEM_ACTOR, { json: true, temperature: 0.4, maxTokens: 4000, messages: buildPrompt(unit, audience) });
    if (r) {
      live = true;
      model = roleConfig("questions")?.model ?? "nvidia";
      raw = parseModelJson(r.text, "questions");
      if (!raw) throw new Error("questions: the model's reply wasn't the JSON format");
    } else {
      const others = units.filter((u) => u.key !== unit.key).flatMap((u) => u.kits);
      raw = localQuestions(unit, audience, others);
      await recordLocal("questions", SYSTEM_ACTOR);
    }
  } catch (e) {
    await setBatch(batch.id, { status: "failed", model });
    throw e;
  }

  const kitIds = await validKitIds(raw.map((x) => (x && typeof x === "object" ? String((x as Record<string, unknown>).kit_id ?? "") : "")));
  const ctx = { audience, ngssPe: unit.ngssPe, validKitIds: kitIds };
  let unstorable = 0;
  const checked: Checked[] = [];
  for (const item of raw.slice(0, 12)) {
    const c = checkQuestion(item, ctx);
    if (c.question) checked.push({ q: c.question, ok: c.ok, reasons: c.reasons });
    else unstorable++;
  }

  // Live: a second call solves each passed question on its own; a different answer fails the question.
  if (live) {
    const toSolve = checked.filter((c) => c.ok && c.q.type !== "discussion");
    if (toSolve.length) {
      let answers: unknown[] | null;
      try {
        const r = await callNvidia("questions", SYSTEM_ACTOR, { json: true, temperature: 0, maxTokens: 2000, messages: buildRecheckPrompt(toSolve.map((c) => c.q)) });
        answers = r ? parseModelJson(r.text, "answers") : null;
      } catch (e) {
        await setBatch(batch.id, { status: "failed", model });
        throw e;
      }
      const byIndex = new Map<number, string>();
      for (const a of answers ?? []) {
        if (!a || typeof a !== "object") continue;
        const o = a as Record<string, unknown>;
        const i = Number(o.i);
        if (Number.isInteger(i)) byIndex.set(i, typeof o.answer === "string" || typeof o.answer === "number" ? String(o.answer) : "");
      }
      toSolve.forEach((c, i) => {
        const got = byIndex.get(i);
        if (got == null || !answersMatch(c.q.answer_key, got, { type: c.q.type, choices: c.q.choices, loose: true }).correct) {
          c.ok = false;
          c.reasons.push("the model's re-check gave a different answer");
        }
      });
    }
  }

  // Don't store a repeat of a question this unit and audience already has (the stand-in repeats itself nightly).
  const existing = await d
    .select({ question: curieQuestions.question })
    .from(curieQuestions)
    .where(and(eq(curieQuestions.unitKey, unit.key), eq(curieQuestions.audience, audience), eq(curieQuestions.checkStatus, "passed")));
  const seen = new Set(existing.map((e) => normalizeAnswer(e.question)));
  const rows: (typeof curieQuestions.$inferInsert)[] = [];
  let repeats = 0;
  for (const c of checked) {
    const key = normalizeAnswer(c.q.question);
    if (c.ok && seen.has(key)) {
      repeats++;
      continue;
    }
    if (c.ok) seen.add(key);
    rows.push({
      batchId: batch.id,
      unitKey: unit.key,
      course: unit.course,
      ngssPe: unit.ngssPe,
      audience,
      qtype: c.q.type,
      question: c.q.question,
      choices: c.q.choices,
      answerKey: c.q.answer_key,
      explanation: c.q.explanation,
      kitId: c.q.kit_id,
      checkStatus: c.ok ? "passed" : "failed",
      reviewState: c.ok ? "pending" : "rejected",
    });
  }
  if (rows.length) await d.insert(curieQuestions).values(rows);
  const kept = rows.filter((r) => r.checkStatus === "passed").length;
  await setBatch(batch.id, { status: "done", requested: BATCH_SIZE, kept, dropped: checked.length - kept - repeats + unstorable, model });
}

// ------------------------------------------------------------------ serving (cache only, never a model)

export type ServedQuestion = {
  id: string;
  type: QType;
  question: string;
  choices: string[] | null;
  ngss_pe: string;
  course: string;
  unit_key: string | null;
  kit_id: string | null;
  kit_name: string | null;
  sample: boolean;
  /** Teachers: warm_up | exit_ticket | discussion. */
  use?: QuestionUse;
  answer_key?: string;
  explanation?: string;
  check_status?: string;
  review_state?: string;
  batch_id?: string | null;
};

export type QuestionsView = {
  audience: ReturnType<typeof questionAudience>;
  /** The units the questions were picked for, current first. */
  units: string[];
  questions: ServedQuestion[];
  /** "unit": from the learner's or teacher's units; "general": other units; "sample": the fixed set. */
  source: "unit" | "general" | "sample" | "staff" | "off";
  /** Why nothing AI-made is shown: the school/district turned AI off, or the question role is switched off. */
  off?: "org" | "role";
};

type Row = typeof curieQuestions.$inferSelect;

function fromRow(r: Row, kitNames: Map<string, string>, liveKits: Set<string>): ServedQuestion {
  const kit = r.kitId && liveKits.has(r.kitId) ? r.kitId : null;
  return { id: r.id, type: r.qtype as QType, question: r.question, choices: r.choices ?? null, ngss_pe: r.ngssPe, course: r.course, unit_key: r.unitKey, kit_id: kit, kit_name: kit ? (kitNames.get(kit) ?? null) : null, sample: false };
}

function fromSample(s: SampleQuestion): ServedQuestion {
  return { id: s.id, type: s.type, question: s.question, choices: s.choices ? [...s.choices] : null, ngss_pe: s.ngss_pe, course: "", unit_key: null, kit_id: null, kit_name: null, sample: true };
}

const withKey = (q: ServedQuestion, key: string, explanation: string): ServedQuestion => ({ ...q, answer_key: key, explanation });

async function approvedRows(audience: QuestionAudience, unitKeys: string[] | null, limit = 300) {
  const d = await db();
  const where = [eq(curieQuestions.audience, audience), eq(curieQuestions.reviewState, "approved"), eq(curieQuestions.checkStatus, "passed")];
  if (unitKeys) {
    if (!unitKeys.length) return [];
    where.push(inArray(curieQuestions.unitKey, unitKeys));
  }
  return d.select().from(curieQuestions).where(and(...where)).orderBy(desc(curieQuestions.createdAt)).limit(limit);
}

async function kitInfo(rows: Row[]) {
  const ids = [...new Set(rows.map((r) => r.kitId).filter((x): x is string => !!x))];
  const live = await validKitIds(ids);
  const names = new Map<string, string>();
  if (live.size) {
    const d = await db();
    for (const k of await d.select({ id: curieKitCatalog.kitId, name: curieKitCatalog.name }).from(curieKitCatalog).where(inArray(curieKitCatalog.kitId, [...live]))) names.set(k.id, k.name);
  }
  return { live, names };
}

/**
 * Fills up to `max` questions: each unit in order (rotated per day), then (if fewer than `min`) any approved
 * question of the audience, then the fixed sample set.
 */
async function pick(audience: QuestionAudience, unitKeys: string[], now: Date, min: number, max: number) {
  const seed = dayKey(now);
  const chosen: Row[] = [];
  const unitRows = await approvedRows(audience, unitKeys);
  for (const key of unitKeys) {
    for (const r of seededShuffle(unitRows.filter((x) => x.unitKey === key), `${seed}|${key}|${audience}`)) {
      if (chosen.length >= max) break;
      chosen.push(r);
    }
  }
  let source: QuestionsView["source"] = chosen.length ? "unit" : "general";
  if (chosen.length < min) {
    const have = new Set(chosen.map((r) => r.id));
    for (const r of seededShuffle(await approvedRows(audience, null), `${seed}|general|${audience}`)) {
      if (chosen.length >= max) break;
      if (!have.has(r.id)) chosen.push(r);
    }
  }
  const samples: SampleQuestion[] = [];
  if (chosen.length < min) {
    source = chosen.length ? source : "sample";
    for (const s of seededShuffle(SAMPLE_QUESTIONS, `${seed}|sample`)) {
      if (chosen.length + samples.length >= max) break;
      samples.push(s);
    }
  }
  return { rows: chosen, samples, source };
}

/** Units for these classes: from their assigned lessons (newest first) → the lesson's or kit's standards. */
async function unitsForClasses(classIds: string[]): Promise<string[]> {
  if (!classIds.length) return [];
  const d = await db();
  const rows = await d
    .select({ contentNgss: contentItems.ngss, kitNgss: kits.ngss, kitRef: contentItems.kitId })
    .from(classAssignments)
    .innerJoin(contentItems, eq(contentItems.id, classAssignments.contentId))
    .leftJoin(kits, eq(kits.id, contentItems.kitId))
    .where(inArray(classAssignments.classId, classIds))
    .orderBy(desc(classAssignments.createdAt))
    .limit(100);
  if (!rows.length) return [];
  const units = await activeUnits();
  const out: string[] = [];
  const add = (key: string) => !out.includes(key) && out.push(key);
  for (const r of rows) {
    for (const u of units) if (r.kitRef && u.kits.some((k) => k.kitRef === r.kitRef)) add(u.key);
    const lessonPes = new Set(r.contentNgss.map(normPe));
    for (const u of units) if (lessonPes.has(u.ngssPe)) add(u.key);
  }
  for (const r of rows) {
    const kitPes = new Set((r.kitNgss ?? []).map(normPe));
    for (const u of units) if (kitPes.has(u.ngssPe)) add(u.key);
  }
  return out;
}

async function teacherUnits(teacherId: string | undefined) {
  if (!teacherId) return [];
  const d = await db();
  const mine = await d.select({ id: classes.id }).from(classes).where(eq(classes.teacherId, teacherId));
  return unitsForClasses(mine.map((c) => c.id));
}

/**
 * The home screen's questions for this actor (plan: "What the home screen shows").
 *   guest: the fixed sample set (no keys). school_admin: approved student questions as students see them.
 *   student: 3 to 5 approved student questions for their current unit, never with keys or explanations.
 *   teacher: warm-ups, exit tickets and discussion prompts for their units (or ?unit=), with keys and kit_id.
 *   staff: any unit, every state, with check status.
 */
export async function questionsFor(actor: Actor, opts: { unit?: string | null; now?: Date } = {}): Promise<QuestionsView> {
  const now = opts.now ?? new Date();
  const audience = questionAudience(actor.type);

  if (audience === "guest") return { audience, units: [], questions: SAMPLE_QUESTIONS.map(fromSample), source: "sample" };
  if (audience === "staff") return staffView(opts.unit ?? null);

  if (!(await orgAiEnabled(actor.orgId))) return { audience, units: [], questions: [], source: "off", off: "org" };
  if (!(await roleEnabled("questions"))) return { audience, units: [], questions: [], source: "off", off: "role" };

  if (audience === "student" || audience === "admin") {
    const units = audience === "student" && actor.classId ? await unitsForClasses([actor.classId]) : [];
    const p = await pick("student", units, now, STUDENT_MIN, STUDENT_MAX);
    const { live, names } = await kitInfo(p.rows);
    return { audience, units, questions: [...p.rows.map((r) => fromRow(r, names, live)), ...p.samples.map(fromSample)], source: p.source };
  }

  // teacher
  const asked = opts.unit && parseUnitKey(opts.unit) ? [opts.unit] : null;
  const units = asked ?? (await teacherUnits(actor.teacherId));
  const p = await pick("teacher", units, now, STUDENT_MIN, TEACHER_MAX);
  const { live, names } = await kitInfo(p.rows);
  const questions = [
    ...p.rows.map((r) => {
      const { use, text } = splitUse(r.question, r.qtype as QType);
      return { ...withKey(fromRow(r, names, live), r.answerKey, r.explanation), question: text, use };
    }),
    ...p.samples.map((s) => ({ ...withKey(fromSample(s), s.answer_key, s.explanation), use: splitUse(s.question, s.type).use })),
  ];
  return { audience, units, questions, source: p.source };
}

async function staffView(unit: string | null): Promise<QuestionsView> {
  const d = await db();
  const rows = await d
    .select()
    .from(curieQuestions)
    .where(unit ? eq(curieQuestions.unitKey, unit) : undefined)
    .orderBy(desc(curieQuestions.createdAt))
    .limit(unit ? 200 : 50);
  const { live, names } = await kitInfo(rows);
  return {
    audience: "staff",
    units: unit ? [unit] : [],
    questions: rows.map((r) => ({ ...withKey(fromRow(r, names, live), r.answerKey, r.explanation), check_status: r.checkStatus, review_state: r.reviewState, batch_id: r.batchId })),
    source: "staff",
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CheckAnswerResult = { correct: boolean | null; explanation: string; hint?: "units" };

/**
 * Marks one answer (the student home screen's instant check). Multiple choice: exact choice. Short answer:
 * normalised text, or the same number (within 1%) with matching units. Discussion: no right answer, just the
 * explanation. Null when the question doesn't exist or this account can't see it. Never returns the key itself.
 */
export async function checkAnswer(actor: Actor, id: string, answer: string): Promise<CheckAnswerResult | null> {
  const given = String(answer ?? "").slice(0, 200);
  const sample = SAMPLE_QUESTIONS.find((s) => s.id === id);
  let q: { type: QType; choices: string[] | null; key: string; explanation: string } | null = null;
  if (sample) q = { type: sample.type, choices: sample.choices ? [...sample.choices] : null, key: sample.answer_key, explanation: sample.explanation };
  else if (UUID.test(id) && actor.type !== "guest") {
    const d = await db();
    const [r] = await d.select().from(curieQuestions).where(and(eq(curieQuestions.id, id), eq(curieQuestions.reviewState, "approved"), eq(curieQuestions.checkStatus, "passed")));
    const visible = r && (r.audience === "student" || actor.type === "teacher" || actor.type === "staff");
    if (visible) q = { type: r.qtype as QType, choices: r.choices ?? null, key: r.answerKey, explanation: r.explanation };
  }
  if (!q) return null;
  if (q.type === "discussion") return { correct: null, explanation: q.explanation };
  if (!given.trim()) return { correct: false, explanation: "" };
  const m = answersMatch(q.key, given, { type: q.type, choices: q.choices });
  // hint "units": the number is right but the units are missing.
  return { correct: m.correct, explanation: q.explanation, ...(m.hint ? { hint: m.hint } : {}) };
}

// ------------------------------------------------------------------ staff review (Studio)

export type StaffActor = { adminId: string; email: string };

async function audit(a: StaffActor, action: string, targetType: string, targetId: string, details: Record<string, unknown>) {
  const d = await db();
  await d.insert(auditLog).values({ actorAdminId: a.adminId, actorEmail: a.email, action, targetType, targetId, details });
}

export async function listBatches(f: { unit?: string | null; state?: string | null; audience?: string | null; limit?: number } = {}) {
  const d = await db();
  const where: SQL[] = [];
  if (f.unit) where.push(eq(curieQuestionBatches.unitKey, f.unit));
  if (f.audience === "student" || f.audience === "teacher") where.push(eq(curieQuestionBatches.audience, f.audience));
  if (f.state && ["pending", "approved", "rejected"].includes(f.state)) where.push(eq(curieQuestionBatches.reviewState, f.state));
  if (f.state && ["queued", "running", "done", "failed"].includes(f.state)) where.push(eq(curieQuestionBatches.status, f.state));
  return d
    .select()
    .from(curieQuestionBatches)
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(curieQuestionBatches.createdAt))
    .limit(Math.min(Math.max(f.limit ?? 100, 1), 500));
}

/** A batch and all its questions, failed ones included, with the reasons a check would give today. */
export async function batchDetail(id: string) {
  if (!UUID.test(id)) return null;
  const d = await db();
  const [batch] = await d.select().from(curieQuestionBatches).where(eq(curieQuestionBatches.id, id));
  if (!batch) return null;
  const rows = await d.select().from(curieQuestions).where(eq(curieQuestions.batchId, id)).orderBy(asc(curieQuestions.createdAt));
  const unit = parseUnitKey(batch.unitKey);
  const questions = rows.map((r) => {
    const recheck = checkQuestion(
      { question: r.question, type: r.qtype, choices: r.choices, answer_key: r.answerKey, explanation: r.explanation, ngss_pe: r.ngssPe, kit_id: r.kitId },
      { audience: r.audience === "teacher" ? "teacher" : "student", ngssPe: unit?.ngssPe ?? r.ngssPe, validKitIds: new Set(r.kitId ? [r.kitId] : []) },
    );
    const reasons = r.checkStatus === "failed" && recheck.ok ? ["the model's re-check gave a different answer"] : recheck.reasons;
    return { id: r.id, type: r.qtype, question: r.question, choices: r.choices, answer_key: r.answerKey, explanation: r.explanation, kit_id: r.kitId, ngss_pe: r.ngssPe, audience: r.audience, check_status: r.checkStatus, review_state: r.reviewState, reasons };
  });
  return { batch, questions };
}

/** Approve: the batch and its passed questions go live (questions rejected one by one stay rejected). Reject: none do. */
export async function reviewBatch(a: StaffActor, id: string, action: "approve" | "reject") {
  if (!UUID.test(id)) return null;
  const d = await db();
  const [batch] = await d.select().from(curieQuestionBatches).where(eq(curieQuestionBatches.id, id));
  if (!batch) return null;
  if (action === "approve" && batch.status !== "done") return { error: "not_ready" as const };
  const state = action === "approve" ? "approved" : "rejected";
  await d.update(curieQuestionBatches).set({ reviewState: state, reviewedBy: a.email, reviewedAt: new Date() }).where(eq(curieQuestionBatches.id, id));
  const changed =
    action === "approve"
      ? await d.update(curieQuestions).set({ reviewState: "approved" }).where(and(eq(curieQuestions.batchId, id), eq(curieQuestions.checkStatus, "passed"), eq(curieQuestions.reviewState, "pending"))).returning({ id: curieQuestions.id })
      : await d.update(curieQuestions).set({ reviewState: "rejected" }).where(eq(curieQuestions.batchId, id)).returning({ id: curieQuestions.id });
  await audit(a, `curie_questions.batch_${action}`, "curie_question_batch", id, { unit: batch.unitKey, audience: batch.audience, questions: changed.length });
  return { ok: true as const, state, questions: changed.length };
}

/** One question. A question that failed the checks can't be approved. */
export async function reviewQuestion(a: StaffActor, id: string, action: "approve" | "reject") {
  if (!UUID.test(id)) return null;
  const d = await db();
  const [q] = await d.select().from(curieQuestions).where(eq(curieQuestions.id, id));
  if (!q) return null;
  if (action === "approve" && q.checkStatus !== "passed") return { error: "failed_check" as const };
  const state = action === "approve" ? "approved" : "rejected";
  await d.update(curieQuestions).set({ reviewState: state }).where(eq(curieQuestions.id, id));
  await audit(a, `curie_questions.question_${action}`, "curie_question", id, { unit: q.unitKey, audience: q.audience, batch: q.batchId });
  return { ok: true as const, state };
}

/** Staff ask for a fresh draft batch for one unit; the cron sweep runs it. */
export async function draftBatch(a: StaffActor, unitKey: string, audience: QuestionAudience) {
  const units = await activeUnits();
  if (!units.some((u) => u.key === unitKey)) return null;
  const batch = await createBatch(unitKey, audience);
  await audit(a, "curie_questions.batch_draft", "curie_question_batch", batch.id, { unit: unitKey, audience });
  return batch;
}
