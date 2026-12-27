import "server-only";
import { and, count, desc, eq, exists, ilike, inArray, or, sql } from "drizzle-orm";
import { cache } from "react";
import { db, type DB, type Tx } from "@/db";
import { adminUsers, auditLog, labDesigners, labProjects, labPublications, labReviews, labSubmissions, organizations, teachers } from "@/db/schema";
import { can } from "../auth/roles";
import type { StudioActor } from "../studio-audit";
import { sendEmail } from "../team/email";
import { env } from "../env";
import type { Certification } from "./rules";

// Who may design labs, and who is certified. Both are switched on and off in Studio by Admin, Head of Production and
// Product Officers (the "labs_approve" permission). Only teacher accounts can have a row here, never students.

export type Fail = { ok: false; error: string };
export type Result<T = object> = ({ ok: true } & T) | Fail;
export type Q = DB | Tx;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const fail = (error: string): Fail => ({ ok: false, error });
export const NO_PERMISSION = "The Playground isn't turned on for your account.";
export const cleanNote = (s: unknown, max = 2000) => (typeof s === "string" ? s : "").trim().slice(0, max);

/** One audit row for something a Studio account did, inside the same transaction. */
export async function logStaff(q: Q, actor: StudioActor, action: string, targetType: string, targetId: string, details: Record<string, unknown> = {}) {
  await q.insert(auditLog).values({ actorEmail: actor.email, actorAdminId: actor.adminId, action, targetType, targetId, details });
}
/** One audit row for something a designer did. */
export async function logDesigner(q: Q, teacherId: string, action: string, targetType: string, targetId: string, details: Record<string, unknown> = {}) {
  await q.insert(auditLog).values({ actorTeacherId: teacherId, action, targetType, targetId, details });
}

export async function designerRow(q: Q, teacherId: string, lock = false) {
  if (!UUID.test(teacherId)) return null;
  const sel = q.select().from(labDesigners).where(eq(labDesigners.teacherId, teacherId));
  const [r] = await (lock ? sel.for("update") : sel);
  return r ?? null;
}

/** Cached per request: the header, the page and the lab all ask. */
export const designerFor = cache(async (teacherId: string) => designerRow(await db(), teacherId));
export const canDesign = async (teacherId: string) => !!(await designerFor(teacherId))?.canDesign;

/** Tells a designer about a decision. Best effort: the same news is on their Playground pages. */
export async function emailDesigner(teacherId: string, subject: string, text: string, path = "/playground") {
  try {
    const d = await db();
    const [t] = await d.select({ email: teachers.email }).from(teachers).where(eq(teachers.id, teacherId));
    if (t) await sendEmail({ to: t.email, subject, text: `${text}\n\n${env.appUrl()}${path}` });
  } catch (e) {
    console.error("designer email failed", e);
  }
}

/** The "can design labs" switch. Turning it off keeps their labs and locks the Playground. */
export async function setCanDesign(actor: StudioActor, teacherId: string, on: boolean, note = ""): Promise<Result> {
  if (!can(actor.role, "labs_approve")) return fail("Your role can't change who designs labs.");
  if (!UUID.test(teacherId)) return fail("That teacher account no longer exists.");
  const why = cleanNote(note, 500);
  const d = await db();
  const r = await d.transaction(async (tx): Promise<Result<{ changed: boolean }>> => {
    const [t] = await tx.select({ id: teachers.id }).from(teachers).where(eq(teachers.id, teacherId));
    if (!t) return fail("That teacher account no longer exists.");
    // The designer row is the one lock for a person: this, submitting, certifying and approving all take it first.
    if (on) await tx.insert(labDesigners).values({ teacherId }).onConflictDoNothing();
    const before = await designerRow(tx, teacherId, true);
    if ((before?.canDesign ?? false) === on) return { ok: true, changed: false };
    await tx.update(labDesigners).set({ canDesign: on, canDesignById: actor.adminId, canDesignAt: new Date(), canDesignNote: why }).where(eq(labDesigners.teacherId, teacherId));
    await logStaff(tx, actor, on ? "labs.permission_on" : "labs.permission_off", "lab_designer", teacherId, why ? { note: why } : {});
    return { ok: true, changed: true };
  });
  if (r.ok && r.changed && on) await emailDesigner(teacherId, "You can now design labs on Curiocrate", "The Lab Playground is turned on for your account. Open it to start a lab.");
  return r.ok ? { ok: true } : r;
}

/** The same switch, by email address (Studio staff only, so it may say that no account uses the address). */
export async function setCanDesignByEmail(actor: StudioActor, email: string, on: boolean, note = ""): Promise<Result<{ teacherId: string }>> {
  if (!can(actor.role, "labs_approve")) return fail("Your role can't change who designs labs.");
  const e = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return fail("Type the teacher's full email address.");
  const d = await db();
  const [t] = await d.select({ id: teachers.id }).from(teachers).where(sql`lower(${teachers.email}) = ${e}`);
  if (!t) return fail("No teacher account uses that email. They need to sign up first.");
  const r = await setCanDesign(actor, t.id, on, note);
  return r.ok ? { ok: true, teacherId: t.id } : r;
}

export async function setCertification(tx: Tx, actor: StudioActor, teacherId: string, to: Certification, note: string) {
  await tx.update(labDesigners).set({ certification: to, certificationById: actor.adminId, certificationAt: new Date(), certificationNote: note }).where(eq(labDesigners.teacherId, teacherId));
  await logStaff(tx, actor, to === "certified" ? "labs.certified" : "labs.certification_revoked", "lab_designer", teacherId, note ? { note } : {});
}

/** Takes certification away. Their live labs stay live; waiting publish submissions can no longer be approved. */
export async function revokeCertification(actor: StudioActor, teacherId: string, reason: string): Promise<Result> {
  if (!can(actor.role, "labs_approve")) return fail("Your role can't revoke certification.");
  const why = cleanNote(reason);
  if (why.length < 3) return fail("Write the reason. The designer sees it.");
  const d = await db();
  const r = await d.transaction(async (tx): Promise<Result> => {
    const g = await designerRow(tx, teacherId, true);
    if (!g || g.certification !== "certified") return fail("They aren't certified.");
    await setCertification(tx, actor, teacherId, "revoked", why);
    return { ok: true };
  });
  if (r.ok) await emailDesigner(teacherId, "Your lab designer certification was revoked", `Reason: ${why}\n\nYou can still use the Playground and submit a lab to get certified again.`);
  return r;
}

/**
 * Certifies someone outside a waiting submission: to undo a revoke, or to overturn an earlier decision. It still
 * takes a lab of theirs that was submitted for certification and reviewed, and a written reason.
 */
export async function certifyDesigner(actor: StudioActor, teacherId: string, reason: string): Promise<Result> {
  if (!can(actor.role, "labs_approve")) return fail("Your role can't certify designers.");
  const why = cleanNote(reason);
  if (why.length < 3) return fail("Write the reason.");
  const d = await db();
  const r = await d.transaction(async (tx): Promise<Result> => {
    const g = await designerRow(tx, teacherId, true);
    if (!g?.canDesign) return fail("Turn on lab design for them first.");
    if (g.certification === "certified") return fail("They are already certified.");
    if (await isSelf(tx, actor.adminId, teacherId)) return fail("You can't certify yourself.");
    const subs = await tx.select({ id: labSubmissions.id, status: labSubmissions.status }).from(labSubmissions).where(and(eq(labSubmissions.submittedById, teacherId), eq(labSubmissions.kind, "certification")));
    if (subs.some((s) => s.status === "submitted")) return fail("Their certification lab is waiting. Decide it on its page.");
    const [{ n }] = subs.length ? await tx.select({ n: count() }).from(labReviews).where(inArray(labReviews.submissionId, subs.map((s) => s.id))) : [{ n: 0 }];
    if (!n) return fail("They need to submit a lab for certification, and it needs a review first.");
    await setCertification(tx, actor, teacherId, "certified", why);
    return { ok: true };
  });
  if (r.ok) await emailDesigner(teacherId, "You are a certified lab designer", "You can now submit your labs for publishing.");
  return r;
}

/** Is this Studio account the same person as this teacher account (same email)? Nobody reviews their own lab. */
export async function isSelf(q: Q, adminId: string, teacherId: string) {
  const [[a], [t]] = [await q.select({ email: adminUsers.email, username: adminUsers.username }).from(adminUsers).where(eq(adminUsers.id, adminId)), await q.select({ email: teachers.email }).from(teachers).where(eq(teachers.id, teacherId))];
  const mail = t?.email.trim().toLowerCase();
  return !!mail && [a?.email, a?.username].some((x) => x?.trim().toLowerCase() === mail);
}

// ---------- Studio lists ----------

const like = (s: string) => `%${s.replace(/[%_\\]/g, "\\$&")}%`;

/** Everyone with a designer record, plus any teacher that matches the search. */
export async function listDesigners(search = "") {
  const d = await db();
  const s = search.trim().slice(0, 80);
  const known = exists(d.select({ x: sql`1` }).from(labDesigners).where(eq(labDesigners.teacherId, teachers.id)));
  const rows = await d
    .select({ id: teachers.id, name: teachers.name, email: teachers.email, school: organizations.name, g: labDesigners })
    .from(teachers)
    .leftJoin(labDesigners, eq(labDesigners.teacherId, teachers.id))
    .leftJoin(organizations, eq(organizations.id, teachers.orgId))
    .where(s ? or(ilike(teachers.name, like(s)), ilike(teachers.email, like(s)), ilike(organizations.name, like(s))) : known)
    .orderBy(sql`${labDesigners.canDesign} desc nulls last`, teachers.name)
    .limit(50);
  const ids = rows.filter((r) => r.g).map((r) => r.id);
  const [labs, live] = ids.length
    ? await Promise.all([
        d.select({ id: labProjects.ownerId, n: count() }).from(labProjects).where(inArray(labProjects.ownerId, ids)).groupBy(labProjects.ownerId),
        d.select({ id: labPublications.designerId, n: count() }).from(labPublications).where(and(inArray(labPublications.designerId, ids), eq(labPublications.live, true))).groupBy(labPublications.designerId),
      ])
    : [[], []];
  const nLabs = new Map(labs.map((r) => [r.id, r.n]));
  const nLive = new Map(live.map((r) => [r.id, r.n]));
  return rows.map((r) => ({ id: r.id, name: r.name, email: r.email, school: r.school, canDesign: r.g?.canDesign ?? false, certification: (r.g?.certification ?? "none") as Certification, note: r.g?.certificationNote ?? "", labs: nLabs.get(r.id) ?? 0, live: nLive.get(r.id) ?? 0 }));
}

/** Every permission and certification change for one person, newest first (from the audit log). */
export async function designerHistory(teacherId: string) {
  const d = await db();
  return d
    .select({ id: auditLog.id, action: auditLog.action, details: auditLog.details, at: auditLog.createdAt, by: adminUsers.name })
    .from(auditLog)
    .leftJoin(adminUsers, eq(adminUsers.id, auditLog.actorAdminId))
    .where(and(eq(auditLog.targetType, "lab_designer"), eq(auditLog.targetId, teacherId)))
    .orderBy(desc(auditLog.createdAt))
    .limit(50);
}
