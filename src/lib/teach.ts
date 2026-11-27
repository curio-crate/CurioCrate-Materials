import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { classAssignments, classLessonPlan, classes, contentItems, studentProgress, studentSessions, teacherContext } from "@/db/schema";
import type { Grants } from "./access";
import { setAssigned } from "./classes";
import { isShipped, kitContent, listKits, type ContentItem } from "./content";
import { ANSWER_KEYS } from "./redeem";

// The Teach screen (docs/TEACHER_AUDIT.md): a kit is a unit, its lessons in order (A.0 to A.5 for Luminol). Each
// lesson has one status per class: done (the teacher marked it taught), shared (students can open it) or not started.
// An online lab belongs to the lesson before it (the Luminol lab to A.3), so sharing a lesson shares its lab too.

export type LessonStatus = "done" | "shared" | "not_started";
export type UnitLesson = {
  id: string;
  slug: string;
  section: string | null;
  title: string;
  minutes: number | null;
  locked: boolean;
  /** Items shared and unshared with the lesson: its online lab. */
  extraIds: string[];
  status: LessonStatus;
  scheduledFor: string | null;
};
export type Unit = { kit: { id: string; slug: string; name: string }; lessons: UnitLesson[]; answerKeyId: string | null };

/** The kits a teacher's school can teach (owned, or every kit on a subscription), available ones first. */
export async function teachableKits(grants: Grants) {
  const kits = (await listKits()).filter((k) => k.status === "available"); // kits still in development aren't units yet
  const owned = kits.filter((k) => grants.subscription || grants.kitIds.has(k.id));
  return { owned, all: kits };
}

const ownsItem = (c: Pick<ContentItem, "kitId" | "requiredTier">, grants: Grants) =>
  c.requiredTier === "free" || grants.subscription || (c.kitId !== null && grants.kitIds.has(c.kitId));

/** The unit for one kit, in teaching order, with this class's status for each lesson. */
export async function unitFor(kit: { id: string; slug: string; name: string }, classId: string | null, grants: Grants): Promise<Unit> {
  const items = (await kitContent(kit.id)).filter((c) => isShipped(c) && !c.parentId).sort((a, b) => a.sortOrder - b.sortOrder);
  const lessons: UnitLesson[] = [];
  let answerKeyId: string | null = null;
  for (const c of items) {
    if (ANSWER_KEYS.has(c.slug)) {
      answerKeyId = c.id;
      continue;
    }
    if (c.type === "instructions") lessons.push({ id: c.id, slug: c.slug, section: c.section, title: c.title, minutes: c.minutes, locked: !ownsItem(c, grants), extraIds: [], status: "not_started", scheduledFor: null });
    else if (c.type === "lab" && lessons.length) lessons[lessons.length - 1].extraIds.push(c.id);
  }
  if (classId) {
    const d = await db();
    const ids = lessons.flatMap((l) => [l.id, ...l.extraIds]);
    const [shared, plan] = await Promise.all([
      ids.length ? d.select().from(classAssignments).where(and(eq(classAssignments.classId, classId), inArray(classAssignments.contentId, ids))) : [],
      d.select().from(classLessonPlan).where(eq(classLessonPlan.classId, classId)),
    ]);
    const on = new Set(shared.map((s) => s.contentId));
    const byLesson = new Map(plan.map((p) => [p.contentId, p]));
    for (const l of lessons) {
      const p = byLesson.get(l.id);
      l.scheduledFor = p?.scheduledFor ?? null;
      l.status = p?.taughtAt ? "done" : on.has(l.id) || l.extraIds.some((x) => on.has(x)) ? "shared" : "not_started";
    }
  }
  return { kit, lessons, answerKeyId };
}

/** The next lesson to teach: the first one not marked taught (a scheduled one wins if its date has come). */
export function upNext(unit: Unit, today = new Date().toISOString().slice(0, 10)) {
  const open = unit.lessons.filter((l) => l.status !== "done");
  return open.find((l) => l.scheduledFor && l.scheduledFor <= today) ?? open[0] ?? null;
}

/** Shares or unshares a lesson (and its online lab) with a class the teacher owns. */
export async function shareLesson(teacherId: string, classId: string, lessonId: string, on: boolean) {
  const target = await lessonInClass(teacherId, classId, lessonId);
  if (!target) return false;
  for (const id of [lessonId, ...target.extraIds]) await setAssigned(classId, id, on);
  return true;
}

/** Marks a lesson taught (or not) for a class the teacher owns. Teaching a lesson also shares it. */
export async function markTaught(teacherId: string, classId: string, lessonId: string, taught: boolean) {
  const target = await lessonInClass(teacherId, classId, lessonId);
  if (!target) return false;
  const d = await db();
  await d
    .insert(classLessonPlan)
    .values({ classId, contentId: lessonId, taughtAt: taught ? new Date() : null, updatedByTeacherId: teacherId })
    .onConflictDoUpdate({ target: [classLessonPlan.classId, classLessonPlan.contentId], set: { taughtAt: taught ? new Date() : null, updatedByTeacherId: teacherId, updatedAt: new Date() } });
  if (taught) for (const id of [lessonId, ...target.extraIds]) await setAssigned(classId, id, true);
  return true;
}

/** Puts a lesson on a class's plan for a date (YYYY-MM-DD), or clears it with null. */
export async function scheduleLesson(teacherId: string, classId: string, lessonId: string, date: string | null) {
  if (date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const target = await lessonInClass(teacherId, classId, lessonId);
  if (!target) return false;
  const d = await db();
  await d
    .insert(classLessonPlan)
    .values({ classId, contentId: lessonId, scheduledFor: date, updatedByTeacherId: teacherId })
    .onConflictDoUpdate({ target: [classLessonPlan.classId, classLessonPlan.contentId], set: { scheduledFor: date, updatedByTeacherId: teacherId, updatedAt: new Date() } });
  return true;
}

/**
 * Permission check every action goes through: the class is the teacher's own, and the lesson is a lesson (not an
 * answer key or a resource). Returns the lesson's online labs, which move with it.
 */
async function lessonInClass(teacherId: string, classId: string, lessonId: string) {
  const d = await db();
  const [c] = await d.select({ id: classes.id }).from(classes).where(and(eq(classes.id, classId), eq(classes.teacherId, teacherId)));
  if (!c) return null;
  const [lesson] = await d.select().from(contentItems).where(eq(contentItems.id, lessonId));
  if (!lesson?.kitId || lesson.type !== "instructions" || lesson.parentId || ANSWER_KEYS.has(lesson.slug)) return null;
  const siblings = (await kitContent(lesson.kitId)).filter((x) => isShipped(x) && !x.parentId).sort((a, b) => a.sortOrder - b.sortOrder);
  const extraIds: string[] = [];
  const at = siblings.findIndex((x) => x.id === lessonId);
  for (const x of siblings.slice(at + 1)) {
    if (x.type === "lab") extraIds.push(x.id);
    else break;
  }
  return { lesson, extraIds };
}

/** Shows (or hides) the unit's answer key, and with it the reveal in the online lab, for one class. */
export async function showAnswers(teacherId: string, classId: string, answerKeyId: string, on: boolean) {
  const d = await db();
  const [c] = await d.select({ id: classes.id }).from(classes).where(and(eq(classes.id, classId), eq(classes.teacherId, teacherId)));
  const [key] = await d.select().from(contentItems).where(eq(contentItems.id, answerKeyId));
  if (!c || !key || !ANSWER_KEYS.has(key.slug)) return false;
  await setAssigned(classId, answerKeyId, on);
  return true;
}

export type Cell = "done" | "started" | "not_started";

/** The results grid for a class: students down the side, lessons across, done / started / not started. */
export async function resultsGrid(classId: string, unit: Unit) {
  const d = await db();
  const students = await d.select({ id: studentSessions.id, nickname: studentSessions.nickname, displayName: studentSessions.displayName }).from(studentSessions).where(eq(studentSessions.classId, classId)).orderBy(asc(studentSessions.createdAt));
  const ids = unit.lessons.flatMap((l) => [l.id, ...l.extraIds]);
  const rows = ids.length ? await d.select().from(studentProgress).where(and(eq(studentProgress.classId, classId), inArray(studentProgress.contentId, ids))) : [];
  const state = new Map<string, Cell>();
  for (const r of rows) {
    const k = `${r.studentSessionId}:${r.contentId}`;
    if (state.get(k) !== "done") state.set(k, r.doneAt ? "done" : "started");
  }
  const cell = (sid: string, l: UnitLesson): Cell => {
    const all = [l.id, ...l.extraIds].map((id) => state.get(`${sid}:${id}`));
    return all.includes("done") ? "done" : all.includes("started") ? "started" : "not_started";
  };
  return {
    students,
    lessons: unit.lessons,
    cells: students.map((s) => unit.lessons.map((l) => cell(s.id, l))),
    /** Counts only, for Curie: no names. */
    counts: unit.lessons.map((l) => ({ lesson: l.section ?? l.title, done: students.filter((s) => cell(s.id, l) === "done").length, students: students.length })),
  };
}

/**
 * How many students each of a teacher's classes has, for materials: students who joined, else the number the
 * teacher gave Curie in "My teaching", else 30 (marked as assumed so the screen can say so).
 */
export async function classSizes(teacherId: string) {
  const d = await db();
  const [ctx] = await d.select({ n: teacherContext.classSize }).from(teacherContext).where(eq(teacherContext.teacherId, teacherId));
  const rows = await d.select({ id: classes.id, name: classes.name, createdAt: classes.createdAt }).from(classes).where(eq(classes.teacherId, teacherId)).orderBy(asc(classes.createdAt));
  const out: { classId: string; name: string; students: number; assumed: boolean }[] = [];
  for (const r of rows) {
    const joined = (await d.select({ id: studentSessions.id }).from(studentSessions).where(eq(studentSessions.classId, r.id))).length;
    out.push({ classId: r.id, name: r.name, students: joined || ctx?.n || 30, assumed: !joined });
  }
  return out;
}
