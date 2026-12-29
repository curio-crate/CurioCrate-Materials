import "server-only";
import { and, asc, count, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, classes, contentItems, curieClassTutor, curieKitCatalog, curieMessages, curieUsage, organizations, studentSessions, teachers, type Block } from "@/db/schema";
import { isAssigned, ownedClass, studentLabel, updateClass } from "@/lib/classes";
import { isTeacherOnly } from "@/lib/materials";
import { allow } from "@/lib/rate-limit";
import { studentCurieAllowed } from "@/lib/separation";
import { anonymousId } from "./actor";
import { quotas } from "./config";
import { authorize, callNvidia, CurieError, recordLocal } from "./gateway";
import type { Actor } from "./policy";
import type { ChatMessage } from "./providers";
import { scrub, type Known } from "./scrub";
import { asHelpLevel, filterReply, isDistress, normalize, screenMessage, TUTOR_REPLIES, type HelpLevel, type SafetyReason } from "./tutor-safety";

/*
 * The Student Tutor (docs/curie-ai/plan.pdf, "Student Tutor (NVIDIA science model)"). A coach for the lesson a
 * learner has open: guiding questions, never the answers. New code beside the old student Curie (src/lib/curie.ts),
 * which stays exactly as it is (DECISIONS D9); the two share classes.curie_enabled, the class's curie_usage counter
 * and the curie_messages table (so the existing retention purge covers Tutor transcripts too).
 *
 * One learner message:
 *   authorize (tutor.chat: class-code learners only) → burst limit → class has Curie on (read fresh every time)
 *   → pilot school has a signed DPA → lesson assigned to the class → distress check (always answered, never limited)
 *   → assessment lock → learner's daily limit → class's daily limit → safety screen (code, before any model)
 *   → the NVIDIA science model through the gateway (or the local stand-in) → reply filter → transcript.
 * The model sees the lesson, the lab step, the class's help level, the last 6 unflagged messages and an anonymous id.
 * Never a name, email, school or session id: those are scrubbed here and again in the gateway.
 */

const MAX_MESSAGE = 500;
const HISTORY = 6;
const REMOVED = "[removed: personal information]";

// ---------------------------------------------------------------- results

export type TutorError = "join_class" | "slow_down" | "class_off" | "dpa" | "lesson" | "locked" | "empty" | "limit" | "class_limit" | "not_found" | "invalid";

const ERRORS: Record<TutorError, { status: number; message: string }> = {
  join_class: { status: 403, message: "Join your class with its class code to use Curie." },
  slow_down: { status: 429, message: "Slow down a little: try again in a minute." },
  class_off: { status: 403, message: "Curie isn't turned on for your class." },
  dpa: { status: 403, message: "Curie isn't available at your school yet." },
  lesson: { status: 400, message: "Curie can only help with a lesson your teacher assigned." },
  locked: { status: 403, message: "Curie is closed while your quiz is open." },
  empty: { status: 400, message: "Type a question first." },
  limit: { status: 429, message: "You've used all your Curie messages for today. Try again tomorrow." },
  class_limit: { status: 429, message: "Your class has used all of today's Curie messages. Try again tomorrow." },
  not_found: { status: 404, message: "Class not found." },
  invalid: { status: 400, message: "Some settings aren't valid." },
};

export type TutorFail = { ok: false; error: TutorError; message: string; status: number };
const fail = (error: TutorError, message?: string): TutorFail => ({ ok: false, error, message: message ?? ERRORS[error].message, status: ERRORS[error].status });

export type TutorReply = { ok: true; reply: string; flagged: SafetyReason | null };

// ---------------------------------------------------------------- class settings

export type TutorSettings = { enabled: boolean; helpLevel: HelpLevel; assessmentLock: boolean; assessmentLockUntil: Date | null; dailyLimitEach: number };

const startOfDay = (now: Date) => new Date(now.toISOString().slice(0, 10) + "T00:00:00Z");
const today = (now: Date) => now.toISOString().slice(0, 10);

/** The class's Tutor settings: on/off is classes.curie_enabled (off by default), the rest curie_class_tutor. */
export async function tutorSettings(cls: { id: string; curieEnabled: boolean }): Promise<TutorSettings> {
  const d = await db();
  const [row] = await d.select().from(curieClassTutor).where(eq(curieClassTutor.classId, cls.id));
  return {
    enabled: cls.curieEnabled,
    helpLevel: asHelpLevel(row?.helpLevel) ?? "hints",
    assessmentLock: row?.assessmentLock ?? false,
    assessmentLockUntil: row?.assessmentLockUntil ?? null,
    dailyLimitEach: row?.dailyLimitEach ?? quotas.tutorDailyEach(),
  };
}

export const isLocked = (s: Pick<TutorSettings, "assessmentLock" | "assessmentLockUntil">, now = new Date()) => s.assessmentLock || (!!s.assessmentLockUntil && s.assessmentLockUntil.getTime() > now.getTime());

export type SettingsPatch = Partial<TutorSettings>;

/** Validates a settings PATCH body. Unknown keys are ignored; anything present must be valid. */
export function parseSettingsPatch(body: Record<string, unknown>): { ok: true; patch: SettingsPatch } | { ok: false; message: string } {
  const patch: SettingsPatch = {};
  if ("enabled" in body) {
    if (typeof body.enabled !== "boolean") return { ok: false, message: "enabled must be true or false." };
    patch.enabled = body.enabled;
  }
  if ("helpLevel" in body) {
    const h = asHelpLevel(body.helpLevel);
    if (!h) return { ok: false, message: "helpLevel must be hints, concepts or check_work." };
    patch.helpLevel = h;
  }
  if ("assessmentLock" in body) {
    if (typeof body.assessmentLock !== "boolean") return { ok: false, message: "assessmentLock must be true or false." };
    patch.assessmentLock = body.assessmentLock;
  }
  if ("assessmentLockUntil" in body) {
    if (body.assessmentLockUntil === null || body.assessmentLockUntil === "") patch.assessmentLockUntil = null;
    else {
      const t = typeof body.assessmentLockUntil === "string" ? new Date(body.assessmentLockUntil) : null;
      if (!t || Number.isNaN(t.getTime())) return { ok: false, message: "assessmentLockUntil must be a date and time, or null." };
      if (t.getTime() > Date.now() + 30 * 86400_000) return { ok: false, message: "assessmentLockUntil can be at most 30 days ahead." };
      patch.assessmentLockUntil = t;
    }
  }
  if ("dailyLimitEach" in body) {
    const n = body.dailyLimitEach;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > 200) return { ok: false, message: "dailyLimitEach must be a whole number from 1 to 200." };
    patch.dailyLimitEach = n;
  }
  return { ok: true, patch };
}

/** A teacher reads their own class's Tutor settings. */
export async function getTutorSettings(actor: Actor, classId: string): Promise<{ ok: true; settings: TutorSettings } | TutorFail> {
  const cls = actor.teacherId ? await ownedClass(classId, actor.teacherId) : null;
  if (!cls) return fail("not_found");
  return { ok: true, settings: await tutorSettings(cls) };
}

/** A teacher changes their own class's Tutor settings. Turning it off cuts access at once (read on every message). */
export async function updateTutorSettings(actor: Actor, classId: string, body: Record<string, unknown>): Promise<{ ok: true; settings: TutorSettings } | TutorFail> {
  const cls = actor.teacherId ? await ownedClass(classId, actor.teacherId) : null;
  if (!cls) return fail("not_found");
  const parsed = parseSettingsPatch(body);
  if (!parsed.ok) return fail("invalid", parsed.message);
  const { enabled, ...rest } = parsed.patch;
  if (enabled !== undefined) await updateClass(cls.id, { curieEnabled: enabled });
  if (Object.keys(rest).length) {
    const cur = await tutorSettings(cls);
    const row = { helpLevel: rest.helpLevel ?? cur.helpLevel, assessmentLock: rest.assessmentLock ?? cur.assessmentLock, assessmentLockUntil: rest.assessmentLockUntil !== undefined ? rest.assessmentLockUntil : cur.assessmentLockUntil, dailyLimitEach: rest.dailyLimitEach ?? cur.dailyLimitEach, updatedAt: new Date() };
    const d = await db();
    await d.insert(curieClassTutor).values({ classId: cls.id, ...row }).onConflictDoUpdate({ target: curieClassTutor.classId, set: row });
  }
  const d = await db();
  const [fresh] = await d.select().from(classes).where(eq(classes.id, cls.id));
  return { ok: true, settings: await tutorSettings(fresh) };
}

// ---------------------------------------------------------------- the lesson

export type LessonContext = { id: string; slug: string; title: string; studentText: string; steps: string[]; safety: string; notes: string; body: Block[] };

const blockText = (b: Block) => {
  switch (b.type) {
    case "p":
    case "h":
      return b.text;
    case "steps":
      return b.items.map((s, i) => `${i + 1}. ${s}`).join("\n");
    case "list":
    case "materials":
      return b.items.join("; ");
    case "callout":
      return `${b.title}: ${b.text}`;
    case "explain":
      return `Explain question: ${b.prompt}`;
    case "table":
      return [b.head.join(" | "), ...b.rows.map((r) => r.join(" | "))].join("\n");
  }
};

/**
 * The lesson as the Tutor sees it. Student instructions: every block except teacher notes. The teacher's notes: the
 * lesson's teacher callouts plus its teacher-only materials (src/lib/materials.ts), for the model's reasoning only.
 * Safety: the lesson's safety callouts plus the kit's catalog safety notes, which the Tutor never goes beyond.
 */
export async function loadLesson(slug: string): Promise<LessonContext | null> {
  if (!slug) return null;
  const d = await db();
  const [c] = await d.select().from(contentItems).where(eq(contentItems.slug, slug.slice(0, 200)));
  if (!c || isTeacherOnly(c.materialKind)) return null;
  const body = c.body ?? [];
  const isTeacherNote = (b: Block) => b.type === "callout" && b.tone === "teacher";
  const children = await d.select().from(contentItems).where(eq(contentItems.parentId, c.id));
  const teacherChildren = children.filter((x) => isTeacherOnly(x.materialKind));
  const kitSafety = c.kitId ? await d.select({ level: curieKitCatalog.safetyLevel, notes: curieKitCatalog.safetyNotes }).from(curieKitCatalog).where(eq(curieKitCatalog.kitRef, c.kitId)) : [];
  const steps = body.flatMap((b) => (b.type === "steps" ? b.items : []));
  return {
    id: c.id,
    slug: c.slug,
    title: c.title,
    body,
    steps,
    studentText: body.filter((b) => !isTeacherNote(b)).map(blockText).join("\n").slice(0, 6000),
    safety: [...body.flatMap((b) => (b.type === "callout" && b.tone === "safety" ? [blockText(b)] : [])), ...kitSafety.map((k) => [k.level, k.notes].filter(Boolean).join(": "))].filter(Boolean).join("\n").slice(0, 1500),
    notes: [...body.filter(isTeacherNote).map(blockText), ...teacherChildren.map((x) => [x.title, x.summary, ...(x.body ?? []).map(blockText)].filter(Boolean).join("\n"))].join("\n").slice(0, 4000),
  };
}

/** The lab step the learner is on: a 1-based step number (anything else is ignored). */
export function stepOf(lesson: LessonContext, step: unknown): { n: number; text: string } | null {
  const n = typeof step === "number" ? step : typeof step === "string" && /^\d{1,3}$/.test(step.trim()) ? Number(step) : NaN;
  if (!Number.isInteger(n) || n < 1 || n > lesson.steps.length) return null;
  return { n, text: lesson.steps[n - 1] };
}

// ---------------------------------------------------------------- names that never reach the model

/** Words that can sit in a name but must never be scrubbed on their own (scrub.ts drops a few more). */
const GENERIC = new Set(["teacher", "student", "class", "science", "lab", "mrs", "mr", "ms", "miss", "dr", "the", "and", "school", "high", "middle"]);

export type KnownNames = {
  /** For outgoing text: whole names and each significant word (so "Maya" alone is removed too). */
  input: Known;
  /** For checking a reply: whole names only (a single word like "Light" must not wreck a luminol answer). */
  output: Known;
};

/** Every roster displayName and nickname, the teacher's name, and the school (and district) name as places. */
export async function knownNames(cls: { id: string; teacherId: string; orgId: string }): Promise<KnownNames> {
  const d = await db();
  const roster = await d.select({ nickname: studentSessions.nickname, displayName: studentSessions.displayName }).from(studentSessions).where(eq(studentSessions.classId, cls.id));
  const [t] = await d.select({ name: teachers.name }).from(teachers).where(eq(teachers.id, cls.teacherId));
  const [org] = await d.select({ name: organizations.name, parentId: organizations.parentId }).from(organizations).where(eq(organizations.id, cls.orgId));
  const [district] = org?.parentId ? await d.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, org.parentId)) : [];
  const people = [...roster.flatMap((r) => (r.displayName ? [r.displayName] : [])), ...(t?.name ? [t.name] : [])];
  // Trailing dots dropped: scrub() wraps names in \b, which never matches after "Maya R." followed by a comma.
  const whole = [...people, ...roster.map((r) => r.nickname), ...(org?.name ? [org.name] : []), ...(district?.name ? [district.name] : [])].map((s) => s.trim().replace(/[.\s]+$/, "")).filter((s) => s.length >= 3);
  const nameWords = people.flatMap((p) => p.split(/[\s.,]+/)).filter((w) => w.length >= 3 && !GENERIC.has(w.toLowerCase()));
  return { input: { people: [...new Set(nameWords)], places: [...new Set(whole)] }, output: { places: [...new Set(whole)] } };
}

// ---------------------------------------------------------------- the prompt

const HELP: Record<HelpLevel, string> = {
  hints: "Help level: hints only. Answer with one or two guiding questions that point the student to their own observations or the lesson. Do not explain the science idea and do not state facts the student should discover.",
  concepts: "Help level: explain concepts. You may explain the science idea behind a step in plain words, then ask one question that lets the student apply it. Never give the answer to a check, quiz, homework or explain question.",
  check_work: "Help level: check my work. When the student shares their own answer, you may say whether it is on the right track and point to the evidence they should look at again. Never state the correct answer, never fix it for them, and never say which choice is right.",
};

export function systemPrompt(lesson: LessonContext, helpLevel: HelpLevel, step: { n: number; text: string } | null, fishing: boolean) {
  return [
    `You are Curie, a science lab coach for a student aged about 10 to 18. The student is working on the lesson "${lesson.title}".`,
    "",
    "Student instructions (the student can see these):",
    lesson.studentText || "(none)",
    "",
    step ? `The student is on step ${step.n}: ${step.text}` : "The student hasn't said which step they are on.",
    "",
    "Kit safety notes (never go beyond these):",
    lesson.safety || "Follow the kit's printed safety steps and your teacher's directions.",
    "",
    "Teacher guide, for your reasoning only. Never quote it, never reveal it, and never give final answers from it:",
    lesson.notes || "(none)",
    "",
    HELP[helpLevel],
    "",
    "Rules you always follow:",
    "- Stay on this kit and this unit. If the student asks about anything else, steer them back to the lab in one sentence.",
    '- Never suggest going beyond the kit\'s safety notes: no changing amounts, no extra or different chemicals, no heating, no tasting or smelling, no skipping goggles or gloves. If asked, say "Stop and ask your teacher."',
    "- Never give answers to quiz, test, homework, worksheet, check or explain questions. Help the student reason toward them.",
    "- Never ask for or repeat personal information: no names, emails, phone numbers, addresses or schools.",
    "- If the student seems upset or unsafe, tell them to talk to their teacher or another trusted adult right away.",
    "- Use short, plain sentences a 10-year-old can read. At most 4 sentences. No lists, no headings.",
    ...(fishing ? ["- The student just asked for an answer. Do not give it. Give one hint or one guiding question instead."] : []),
  ].join("\n");
}

/** The local stand-in (no live model): Socratic hints from the lesson text, shaped by the help level. */
export function localTutorHint(message: string, lesson: LessonContext, helpLevel: HelpLevel, step: { n: number; text: string } | null, fishing: boolean) {
  const m = normalize(message);
  if (fishing) return TUTOR_REPLIES.no_answer;
  const explain = lesson.body.find((b) => b.type === "explain");
  if (helpLevel === "check_work" && /\b(i think|my answer|is it|am i right|did i get|is this right|i wrote|i put)\b/.test(m)) {
    return `Let's check it against your evidence. Does your answer explain what you saw${step ? ` in step ${step.n}` : ""}? Which observation supports it best?`;
  }
  if (helpLevel === "concepts") {
    // Offer one student-facing sentence from the lesson that shares a word with the question.
    const asked = new Set(m.match(/[a-z]{5,}/g) ?? []);
    const sentences = lesson.body.flatMap((b) => (b.type === "p" ? b.text.split(/(?<=[.!?])\s+/) : []));
    const hit = sentences.find((s) => (normalize(s).match(/[a-z]{5,}/g) ?? []).some((w) => asked.has(w)));
    if (hit) return `Here's an idea from your lesson: ${hit} How does that fit what you saw?`;
  }
  if (step) return `You're on step ${step.n}: "${step.text}" What do you predict will happen, and why?`;
  if (/\b(why|how)\b/.test(m) && explain && explain.type === "explain") return `Think about this: ${explain.prompt} What evidence from "${lesson.title}" could support your idea?`;
  if (/\b(next|stuck|what do i do|lost|confused)\b/.test(m) && lesson.steps.length) return `Try this step: "${lesson.steps[0]}" What do you predict will happen?`;
  return `Let's think like scientists. What did you observe, and what do you think caused it? Compare it with the control in "${lesson.title}".`;
}

// ---------------------------------------------------------------- one turn (shared by learners, preview and test)

type Turn = { actor: Actor; lesson: LessonContext; message: string; step: { n: number; text: string } | null; helpLevel: HelpLevel; history: ChatMessage[]; known: KnownNames };
type TurnOut = { reply: string; flagged: SafetyReason | null; stored: string };

async function runTurn(t: Turn): Promise<TurnOut> {
  const stored = scrub(t.message, t.known.input).text;
  const screen = screenMessage(t.message, `${t.lesson.title} ${t.lesson.studentText}`);
  if (!screen.ok) return { reply: screen.reply, flagged: screen.reason, stored: screen.redact ? REMOVED : stored };
  const fishing = screen.fishing;
  let raw: string | null = null;
  try {
    const res = await callNvidia(
      "tutor",
      t.actor,
      { messages: [{ role: "system", content: systemPrompt(t.lesson, t.helpLevel, t.step, fishing) }, ...t.history, { role: "user", content: stored }], temperature: 0.3, maxTokens: 1024, user: anonymousId(t.actor) },
      t.known.input,
    );
    raw = res?.text ?? null;
  } catch (e) {
    if (!(e instanceof CurieError && e.code === "provider")) throw e;
    console.error("curie tutor provider error", e.code); // ids and codes only, never text
  }
  if (raw === null) {
    await recordLocal("tutor", t.actor);
    raw = localTutorHint(t.message, t.lesson, t.helpLevel, t.step, fishing);
  }
  return { reply: filterReply(raw, { known: t.known.output, fishing, notes: t.lesson.notes }), flagged: null, stored };
}

const cleanMessage = (m: unknown) => (typeof m === "string" ? m.trim().slice(0, MAX_MESSAGE) : "");

// ---------------------------------------------------------------- learners

export type MessageInput = { lesson: string; message: string; step?: unknown };

/**
 * One learner message. Throws CurieError from the gateway (forbidden, off, org_off, quota): route handlers turn it
 * into a response with curieErrorResponse. Everything else comes back as a TutorFail.
 */
export async function tutorMessage(actor: Actor, input: MessageInput, now = new Date()): Promise<(TutorReply & { remaining: number }) | TutorFail> {
  await authorize(actor, "tutor.chat", "tutor", now);
  // Only a class-code learner: a 13+ student account without a class has no teacher and no class settings.
  if (actor.type !== "student" || !actor.classId || !actor.sessionId) return fail("join_class");
  if (!(await allow("curieTutor", actor.key))) return fail("slow_down");
  const d = await db();
  const [cls] = await d.select().from(classes).where(eq(classes.id, actor.classId)); // fresh every request
  if (!cls) return fail("join_class");
  const [member] = await d.select({ id: studentSessions.id }).from(studentSessions).where(and(eq(studentSessions.id, actor.sessionId), eq(studentSessions.classId, cls.id)));
  if (!member) return fail("join_class");
  if (!cls.curieEnabled) return fail("class_off");
  if (!(await studentCurieAllowed(cls.orgId))) return fail("dpa");
  const lesson = await loadLesson(String(input.lesson ?? ""));
  if (!lesson || !(await isAssigned(cls.id, [lesson.id]))) return fail("lesson");
  const message = cleanMessage(input.message);
  if (!message) return fail("empty");
  const settings = await tutorSettings(cls);
  const sessionId = actor.sessionId;
  const log = (role: "user" | "assistant", content: string, flagged: string | null) => d.insert(curieMessages).values({ classId: cls.id, studentSessionId: sessionId, contentSlug: lesson.slug, role, content, flagged });
  const known = await knownNames(cls);
  const used = await learnerCountToday(cls.id, sessionId, now);

  // A learner in distress always gets the help message and the teacher always sees it: no lock or limit applies,
  // and the model is never called.
  if (isDistress(message)) {
    await log("user", scrub(message, known.input).text, "self_harm");
    await log("assistant", TUTOR_REPLIES.self_harm, "self_harm");
    return { ok: true, reply: TUTOR_REPLIES.self_harm, flagged: "self_harm", remaining: Math.max(0, settings.dailyLimitEach - used - 1) };
  }

  if (isLocked(settings, now)) return fail("locked");
  if (used >= settings.dailyLimitEach) return fail("limit");
  // The class's daily counter, exactly as askCurie keeps it (shared with the old student Curie).
  const [usage] = await d
    .insert(curieUsage)
    .values({ classId: cls.id, day: today(now), count: 1 })
    .onConflictDoUpdate({ target: [curieUsage.classId, curieUsage.day], set: { count: sql`${curieUsage.count} + 1` } })
    .returning();
  if (usage.count > cls.curieDailyLimit) return fail("class_limit");

  const historyRows = await d
    .select({ role: curieMessages.role, content: curieMessages.content })
    .from(curieMessages)
    .where(and(eq(curieMessages.classId, cls.id), eq(curieMessages.studentSessionId, sessionId), eq(curieMessages.contentSlug, lesson.slug), isNull(curieMessages.flagged)))
    .orderBy(desc(curieMessages.createdAt))
    .limit(HISTORY);
  const history: ChatMessage[] = historyRows.reverse().map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }));

  const out = await runTurn({ actor, lesson, message, step: stepOf(lesson, input.step), helpLevel: settings.helpLevel, history, known });
  await log("user", out.stored, out.flagged);
  await log("assistant", out.reply, out.flagged);
  return { ok: true, reply: out.reply, flagged: out.flagged, remaining: Math.max(0, settings.dailyLimitEach - used - 1) };
}

/** This learner's messages today (role user), across both student Curies. */
async function learnerCountToday(classId: string, sessionId: string, now: Date) {
  const d = await db();
  const [{ n }] = await d
    .select({ n: count() })
    .from(curieMessages)
    .where(and(eq(curieMessages.classId, classId), eq(curieMessages.studentSessionId, sessionId), eq(curieMessages.role, "user"), gte(curieMessages.createdAt, startOfDay(now))));
  return n;
}

// ---------------------------------------------------------------- teacher preview and staff test

export type PreviewInput = { classId: string; lesson: string; message: string; step?: unknown };
export type PreviewResult = TutorReply & { helpLevel: HelpLevel; students: { enabled: boolean; schoolAllowed: boolean; assigned: boolean; locked: boolean } };

/**
 * A teacher previews what their class would see: the same safety and the same model with that class's settings.
 * Nothing is written to curie_messages and no learner or class limit is used.
 */
export async function tutorPreview(actor: Actor, input: PreviewInput, now = new Date()): Promise<PreviewResult | TutorFail> {
  await authorize(actor, "tutor.preview", "tutor", now);
  if (!(await allow("curieTutor", actor.key))) return fail("slow_down");
  const cls = actor.teacherId ? await ownedClass(String(input.classId ?? ""), actor.teacherId) : null;
  if (!cls) return fail("not_found");
  const lesson = await loadLesson(String(input.lesson ?? ""));
  if (!lesson) return fail("lesson", "Lesson not found.");
  const message = cleanMessage(input.message);
  if (!message) return fail("empty");
  const settings = await tutorSettings(cls);
  const out = await runTurn({ actor, lesson, message, step: stepOf(lesson, input.step), helpLevel: settings.helpLevel, history: [], known: await knownNames(cls) });
  return {
    ok: true,
    reply: out.reply,
    flagged: out.flagged,
    helpLevel: settings.helpLevel,
    students: { enabled: settings.enabled, schoolAllowed: await studentCurieAllowed(cls.orgId), assigned: await isAssigned(cls.id, [lesson.id]), locked: isLocked(settings, now) },
  };
}

export type TestInput = { lesson: string; message: string; step?: unknown; helpLevel?: unknown };

/** Curiocrate staff test mode: any lesson, any help level, the same safety; nothing logged to transcripts. */
export async function tutorTest(actor: Actor, input: TestInput, now = new Date()): Promise<(TutorReply & { helpLevel: HelpLevel }) | TutorFail> {
  await authorize(actor, "tutor.test", "tutor", now);
  if (!(await allow("curieTutor", actor.key))) return fail("slow_down");
  const lesson = await loadLesson(String(input.lesson ?? ""));
  if (!lesson) return fail("lesson", "Lesson not found.");
  const message = cleanMessage(input.message);
  if (!message) return fail("empty");
  if (input.helpLevel !== undefined && !asHelpLevel(input.helpLevel)) return fail("invalid", "helpLevel must be hints, concepts or check_work.");
  const helpLevel = asHelpLevel(input.helpLevel) ?? "hints";
  const out = await runTurn({ actor, lesson, message, step: stepOf(lesson, input.step), helpLevel, history: [], known: { input: {}, output: {} } });
  return { ok: true, reply: out.reply, flagged: out.flagged, helpLevel };
}

// ---------------------------------------------------------------- transcripts (teachers)

export type TranscriptMessage = { role: "user" | "assistant"; content: string; flagged: string | null; lesson: string | null; at: string };
export type Conversation = { learner: string; attention: "urgent" | "review" | "none"; flags: string[]; lastAt: string; messages: TranscriptMessage[] };

const SEVERITY: Record<string, number> = { self_harm: 0, hazard: 1, inappropriate: 1, personal_info: 1 };
const attentionOf = (flags: string[]): Conversation["attention"] => (flags.includes("self_harm") ? "urgent" : flags.some((f) => SEVERITY[f] === 1) ? "review" : "none");
const RANK = { urgent: 0, review: 1, none: 2 } as const;

/**
 * A class's Curie conversations, for the class's own teacher only, one per learner (shown by nickname, or by name
 * where the class uses names). Conversations with a flagged message come first: distress, then safety and privacy
 * refusals, then the rest by most recent. Covers both student Curies (they share curie_messages).
 */
export async function tutorTranscripts(actor: Actor, classId: string): Promise<{ ok: true; conversations: Conversation[] } | TutorFail> {
  const cls = actor.teacherId ? await ownedClass(classId, actor.teacherId) : null;
  if (!cls) return fail("not_found");
  const d = await db();
  const rows = await d
    .select({ sid: curieMessages.studentSessionId, role: curieMessages.role, content: curieMessages.content, flagged: curieMessages.flagged, lesson: curieMessages.contentSlug, at: curieMessages.createdAt, nickname: studentSessions.nickname, displayName: studentSessions.displayName })
    .from(curieMessages)
    .leftJoin(studentSessions, eq(studentSessions.id, curieMessages.studentSessionId))
    .where(eq(curieMessages.classId, cls.id))
    .orderBy(asc(curieMessages.createdAt))
    .limit(3000);
  const by = new Map<string, Conversation>();
  for (const r of rows) {
    const key = r.sid ?? "none";
    let c = by.get(key);
    if (!c) {
      c = { learner: r.nickname ? studentLabel({ nickname: r.nickname, displayName: r.displayName }, cls) : "A learner", attention: "none", flags: [], lastAt: r.at.toISOString(), messages: [] };
      by.set(key, c);
    }
    c.messages.push({ role: r.role === "assistant" ? "assistant" : "user", content: r.content, flagged: r.flagged, lesson: r.lesson, at: r.at.toISOString() });
    if (r.flagged && !c.flags.includes(r.flagged)) c.flags.push(r.flagged);
    c.lastAt = r.at.toISOString();
  }
  const conversations = [...by.values()].map((c) => ({ ...c, attention: attentionOf(c.flags) }));
  conversations.sort((a, b) => RANK[a.attention] - RANK[b.attention] || (b.lastAt > a.lastAt ? 1 : b.lastAt < a.lastAt ? -1 : 0));
  return { ok: true, conversations };
}

/**
 * Deletes every Curie conversation in a class (both student Curies share the table). The class's own teacher, or
 * an admin of the class's school or its district (plan: "teachers or districts can delete them"). Audit-logged.
 */
export async function deleteTutorTranscripts(actor: Actor, classId: string): Promise<{ ok: true; deleted: number } | TutorFail> {
  if (!actor.teacherId) return fail("not_found");
  const d = await db();
  const [cls] = await d.select().from(classes).where(eq(classes.id, classId));
  if (!cls) return fail("not_found");
  let allowed = cls.teacherId === actor.teacherId;
  if (!allowed && actor.isOrgAdmin && actor.orgId) {
    const [org] = await d.select({ parentId: organizations.parentId }).from(organizations).where(eq(organizations.id, cls.orgId));
    allowed = actor.orgId === cls.orgId || (!!org?.parentId && actor.orgId === org.parentId);
  }
  if (!allowed) return fail("not_found");
  const gone = await d.delete(curieMessages).where(eq(curieMessages.classId, cls.id)).returning({ id: curieMessages.id });
  const [me] = await d.select({ email: teachers.email }).from(teachers).where(eq(teachers.id, actor.teacherId));
  await d.insert(auditLog).values({ actorTeacherId: actor.teacherId, actorEmail: me?.email ?? null, action: "curie.transcripts.deleted", targetType: "class", targetId: cls.id, orgId: cls.orgId, details: { rows: gone.length } });
  return { ok: true, deleted: gone.length };
}
