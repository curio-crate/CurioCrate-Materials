import "server-only";
import { and, asc, count, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { randomInt } from "node:crypto";
import { cache } from "react";
import { db } from "@/db";
import { classAssignments, classes, contentItems, labRuns, studentProgress, studentSessions, teachers } from "@/db/schema";
import { MAX_CLASSES_PER_TEACHER, MAX_STUDENTS_PER_CLASS } from "./class-limits";
import { newShortCode } from "./codes";
import { randomToken, sha256 } from "./crypto";
import { features } from "./features";
import { hiddenLabContentIds } from "./lab-studio/link";

// Classes and class-code student sessions. Students never create accounts to join a class. Joining stores a random
// token hash and a nickname picked from fixed word lists; when student names are switched on (features.studentNames)
// and the class isn't nicknames-only, it also stores the first name and last initial the student types.

export const STUDENT_COOKIE = "cc_student";
const ADJ = ["Bright", "Curious", "Swift", "Quiet", "Brave", "Clever", "Sunny", "Calm", "Bold", "Keen", "Lucky", "Merry"];
const NOUN = ["Comet", "Otter", "Falcon", "Nebula", "Quasar", "Heron", "Maple", "Pulsar", "Lynx", "Orbit", "Coral", "Atlas"];

export { MAX_CLASSES_PER_TEACHER, MAX_STUDENTS_PER_CLASS };

export const randomNickname = () => `${ADJ[randomInt(ADJ.length)]} ${NOUN[randomInt(NOUN.length)]}`;
/** True only for nicknames built from the fixed word lists, so a nickname can never carry a real name. */
export const isListNickname = (n: string) => {
  const [a, b, ...rest] = n.split(" ");
  return !rest.length && ADJ.includes(a) && NOUN.includes(b);
};

/**
 * "Maya R." from what a student typed, or null if it isn't a usable name. Letters, spaces, hyphens and apostrophes
 * only (no digits, symbols or addresses), a short first name and exactly one letter for the initial.
 */
export function cleanStudentName(first: string, initial: string) {
  const f = first.normalize("NFC").trim().replace(/\s+/g, " ");
  const i = initial.normalize("NFC").trim().replace(/\.$/, "");
  if (!/^\p{L}[\p{L} '’-]{0,19}$/u.test(f) || !/^\p{L}$/u.test(i)) return null;
  return `${f[0].toUpperCase()}${f.slice(1)} ${i.toUpperCase()}.`;
}

/** Whether this class asks students for a name at join and shows it to the teacher. */
export const classUsesNames = (c: { nicknamesOnly: boolean }) => features.studentNames && !c.nicknamesOnly;
/** What to call a student on screen: their name where the class uses names and they gave one, else the nickname. */
export const studentLabel = (s: { nickname: string; displayName?: string | null }, c: { nicknamesOnly: boolean }) => (classUsesNames(c) && s.displayName) || s.nickname;

export class ClassLimitError extends Error {}

/** Creates a class, refusing once the teacher already has MAX_CLASSES_PER_TEACHER (checked under a row lock). */
export async function createClass(teacherId: string, orgId: string, name: string) {
  const d = await db();
  return d.transaction(async (tx) => {
    await tx.select({ id: teachers.id }).from(teachers).where(eq(teachers.id, teacherId)).for("update");
    const [{ n }] = await tx.select({ n: count() }).from(classes).where(eq(classes.teacherId, teacherId));
    if (n >= MAX_CLASSES_PER_TEACHER) throw new ClassLimitError(`You can have up to ${MAX_CLASSES_PER_TEACHER} classes. Delete one to make room.`);
    const [c] = await tx.insert(classes).values({ teacherId, orgId, name: name.trim().slice(0, 60), classCode: newShortCode(6) }).returning();
    return c;
  });
}

export async function deleteClass(classId: string) {
  const d = await db();
  await d.delete(classes).where(eq(classes.id, classId));
}

/** A new code for the class (if the old one leaked). Students already in the class stay in it. */
export async function newClassCode(classId: string) {
  const d = await db();
  const [c] = await d.update(classes).set({ classCode: newShortCode(6) }).where(eq(classes.id, classId)).returning();
  return c;
}

/** Removes one student device from the class (frees a seat). Their lab results and chats go with it. */
export async function removeStudent(classId: string, studentSessionId: string) {
  const d = await db();
  await d.delete(studentSessions).where(and(eq(studentSessions.classId, classId), eq(studentSessions.id, studentSessionId)));
}

export async function classRoster(classId: string) {
  const d = await db();
  return d
    .select({ id: studentSessions.id, nickname: studentSessions.nickname, displayName: studentSessions.displayName, joinedAt: studentSessions.createdAt, lastSeenAt: studentSessions.lastSeenAt })
    .from(studentSessions)
    .where(eq(studentSessions.classId, classId))
    .orderBy(asc(studentSessions.createdAt));
}

export async function classesFor(teacherId: string) {
  const d = await db();
  return d
    .select({ c: classes, students: count(studentSessions.id) })
    .from(classes)
    .leftJoin(studentSessions, eq(studentSessions.classId, classes.id))
    .where(eq(classes.teacherId, teacherId))
    .groupBy(classes.id)
    .orderBy(desc(classes.createdAt));
}

export async function ownedClass(classId: string, teacherId: string) {
  const d = await db();
  const [c] = await d.select().from(classes).where(and(eq(classes.id, classId), eq(classes.teacherId, teacherId)));
  return c ?? null;
}

export async function assignments(classId: string) {
  const d = await db();
  const [rows, hidden] = await Promise.all([
    d.select({ item: contentItems }).from(classAssignments).innerJoin(contentItems, eq(contentItems.id, classAssignments.contentId)).where(eq(classAssignments.classId, classId)).orderBy(asc(contentItems.sortOrder)),
    hiddenLabContentIds(), // an unpublished Playground lab leaves the class pages; its switch and progress are kept
  ]);
  return hidden.size ? rows.filter((r) => !hidden.has(r.item.id)) : rows;
}

export async function setAssigned(classId: string, contentId: string, on: boolean) {
  const d = await db();
  if (on) await d.insert(classAssignments).values({ classId, contentId }).onConflictDoNothing();
  else await d.delete(classAssignments).where(and(eq(classAssignments.classId, classId), eq(classAssignments.contentId, contentId)));
}

export async function updateClass(classId: string, patch: Partial<Pick<typeof classes.$inferInsert, "name" | "curieEnabled" | "curieDailyLimit" | "nicknamesOnly" | "joinPaused">>) {
  const d = await db();
  await d.update(classes).set(patch).where(eq(classes.id, classId));
}

/**
 * Student joins with the class code. Returns the cookie token (only its hash is stored), null for an unknown code,
 * or { full: true } once the class has MAX_STUDENTS_PER_CLASS devices (also when the teacher paused joining: paused: true). The class row is locked while counting, so
 * simultaneous joins can't push a class past the limit.
 */
export async function joinClass(code: string, displayName: string | null = null) {
  const d = await db();
  return d.transaction(async (tx) => {
    const [c] = await tx.select().from(classes).where(eq(classes.classCode, normalizeClassCode(code))).for("update");
    if (!c) return null;
    if (c.joinPaused) return { full: true as const, paused: true as const }; // closed to new students
    const [{ n }] = await tx.select({ n: count() }).from(studentSessions).where(eq(studentSessions.classId, c.id));
    if (n >= MAX_STUDENTS_PER_CLASS) return { full: true as const, paused: false as const };
    const token = randomToken();
    const [s] = await tx.insert(studentSessions).values({ classId: c.id, tokenHash: sha256(token), nickname: randomNickname(), displayName: classUsesNames(c) ? displayName : null }).returning();
    return { full: false as const, token, session: s, cls: c };
  });
}

export const normalizeClassCode = (code: string) => code.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 8);

/** What the join screen shows before a student commits: the class and teacher behind a code, and whether there's room. */
export async function lookupClass(code: string) {
  const c0 = normalizeClassCode(code);
  if (c0.length < 6) return null;
  const d = await db();
  const [row] = await d.select({ c: classes, teacherName: teachers.name }).from(classes).innerJoin(teachers, eq(teachers.id, classes.teacherId)).where(eq(classes.classCode, c0));
  if (!row) return null;
  const n = await studentCount(row.c.id);
  return { id: row.c.id, name: row.c.name, code: row.c.classCode, teacherName: row.teacherName, full: n >= MAX_STUDENTS_PER_CLASS, paused: row.c.joinPaused, asksName: classUsesNames(row.c) };
}

export const currentStudent = cache(async () => {
  const token = (await cookies()).get(STUDENT_COOKIE)?.value;
  if (!token) return null;
  const d = await db();
  const [row] = await d
    .select({ s: studentSessions, c: classes, teacher: { id: teachers.id, name: teachers.name, orgId: teachers.orgId } })
    .from(studentSessions)
    .innerJoin(classes, eq(classes.id, studentSessions.classId))
    .innerJoin(teachers, eq(teachers.id, classes.teacherId))
    .where(eq(studentSessions.tokenHash, sha256(token)));
  if (!row) return null;
  await d.update(studentSessions).set({ lastSeenAt: new Date() }).where(eq(studentSessions.id, row.s.id));
  return row;
});

export async function saveLabRun(labSlug: string, data: Record<string, number | string | boolean | number[]>, who: { classId?: string | null; studentSessionId?: string | null; teacherId?: string | null }) {
  const d = await db();
  const [r] = await d.insert(labRuns).values({ labSlug, data, classId: who.classId ?? null, studentSessionId: who.studentSessionId ?? null, teacherId: who.teacherId ?? null }).returning();
  // A saved lab result finishes that lab for the student, if it's assigned to their class.
  if (who.classId && who.studentSessionId) {
    const labs = await d.select({ id: contentItems.id }).from(contentItems).innerJoin(classAssignments, and(eq(classAssignments.contentId, contentItems.id), eq(classAssignments.classId, who.classId))).where(eq(contentItems.labSlug, labSlug));
    for (const l of labs) await markProgress(who.studentSessionId, who.classId, l.id, true);
  }
  return r;
}

export async function classResults(classId: string) {
  const d = await db();
  return d
    .select({ run: labRuns, nickname: studentSessions.nickname, displayName: studentSessions.displayName, studentId: studentSessions.id })
    .from(labRuns)
    .leftJoin(studentSessions, eq(studentSessions.id, labRuns.studentSessionId))
    .where(eq(labRuns.classId, classId))
    .orderBy(desc(labRuns.createdAt))
    .limit(200);
}

export async function isAssigned(classId: string, contentIds: string[]) {
  if (!contentIds.length) return false;
  const d = await db();
  const [{ n }] = await d.select({ n: count() }).from(classAssignments).where(and(eq(classAssignments.classId, classId), inArray(classAssignments.contentId, contentIds)));
  return n > 0;
}

export async function studentCount(classId: string) {
  const d = await db();
  const [{ n }] = await d.select({ n: sql<number>`count(*)::int` }).from(studentSessions).where(eq(studentSessions.classId, classId));
  return n;
}

/** Number of items assigned to each of the given classes. */
export async function assignedCounts(classIds: string[]) {
  if (!classIds.length) return new Map<string, number>();
  const d = await db();
  const rows = await d.select({ classId: classAssignments.classId, n: count() }).from(classAssignments).where(inArray(classAssignments.classId, classIds)).groupBy(classAssignments.classId);
  return new Map(rows.map((r) => [r.classId, r.n]));
}

// ---------- Progress: where each class student is with each assigned item ----------

/** Records that a student opened an item (done = false) or finished it (done = true). Finishing is never undone by opening. */
export async function markProgress(studentSessionId: string, classId: string, contentId: string, done: boolean) {
  const d = await db();
  await d
    .insert(studentProgress)
    .values({ studentSessionId, classId, contentId, doneAt: done ? new Date() : null })
    .onConflictDoUpdate({ target: [studentProgress.studentSessionId, studentProgress.contentId], set: done ? { doneAt: sql`coalesce(${studentProgress.doneAt}, now())` } : { openedAt: sql`${studentProgress.openedAt}` } });
}

export async function unmarkDone(studentSessionId: string, contentId: string) {
  const d = await db();
  await d.update(studentProgress).set({ doneAt: null }).where(and(eq(studentProgress.studentSessionId, studentSessionId), eq(studentProgress.contentId, contentId)));
}

export type ProgressState = "todo" | "opened" | "done";

/** One student's state for every item they have touched: contentId → "opened" | "done". */
export async function progressFor(studentSessionId: string) {
  const d = await db();
  const rows = await d.select().from(studentProgress).where(eq(studentProgress.studentSessionId, studentSessionId));
  return new Map<string, ProgressState>(rows.map((r) => [r.contentId, r.doneAt ? "done" : "opened"]));
}

/** Every student's progress in a class, for the results grid: studentSessionId → (contentId → state). */
export async function classProgress(classId: string) {
  const d = await db();
  const rows = await d.select().from(studentProgress).where(eq(studentProgress.classId, classId));
  const map = new Map<string, Map<string, { state: ProgressState; at: Date }>>();
  for (const r of rows) {
    if (!map.has(r.studentSessionId)) map.set(r.studentSessionId, new Map());
    map.get(r.studentSessionId)!.set(r.contentId, { state: r.doneAt ? "done" : "opened", at: r.doneAt ?? r.openedAt });
  }
  return map;
}

/** For the dashboard's class cards: how many items students finished in each class since a given time. */
export async function recentDoneCounts(classIds: string[], since: Date) {
  if (!classIds.length) return new Map<string, number>();
  const d = await db();
  const rows = await d.select({ classId: studentProgress.classId, n: count() }).from(studentProgress).where(and(inArray(studentProgress.classId, classIds), gte(studentProgress.doneAt, since))).groupBy(studentProgress.classId);
  return new Map(rows.map((r) => [r.classId, r.n]));
}

/** For the teacher's home: lessons students finished in each class over the last 7 days. */
export const finishedThisWeek = (classIds: string[]) => recentDoneCounts(classIds, new Date(Date.now() - 7 * 86400_000));
