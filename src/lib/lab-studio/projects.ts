import "server-only";
import { and, asc, count, desc, eq, isNull, max, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, type Tx } from "@/db";
import { labCollaborators, labComments, labDesigners, labProjects, labProjectVersions, labPublications, labSubmissions, teachers } from "@/db/schema";
import { track } from "../events";
import { cleanNote, designerRow, fail, NO_PERMISSION, UUID, type Fail, type Q, type Result } from "./designers";
import { COLLABORATOR_ROLES, LIMITS_PER, type CollaboratorRole, type ProjectRole, type SubmissionKind, type SubmissionStatus } from "./rules";
import { emptySpec, MAX_SPEC_CHARS, parseSpec, type LabSpec } from "./spec";

// A designer's labs: drafts, versions, sharing and comments. Every function checks, on the server, that the person has
// the Playground turned on and what they may do with this lab. Two people saving at once: the second one is told.

export type SaveResult = { ok: true; rev: number } | (Fail & { conflict?: true; rev?: number; by?: string | null });
type Row = Omit<typeof labProjects.$inferSelect, "draft">;

const GONE = "That lab isn't available to you.";
const ARCHIVED = "This lab is archived. Restore it first.";
const CAN: Record<"view" | "comment" | "edit" | "own", readonly ProjectRole[]> = {
  view: ["owner", "editor", "commenter", "viewer"],
  comment: ["owner", "editor", "commenter"],
  edit: ["owner", "editor"],
  own: ["owner"],
};
const REFUSED = { view: GONE, comment: "You can view this lab, but not comment on it.", edit: "You can't change this lab. Ask its owner to make you an editor.", own: "Only the lab's owner can do that." };

const columns = { id: labProjects.id, ownerId: labProjects.ownerId, title: labProjects.title, rev: labProjects.rev, copiedFrom: labProjects.copiedFrom, updatedById: labProjects.updatedById, updatedAt: labProjects.updatedAt, archivedAt: labProjects.archivedAt, createdAt: labProjects.createdAt };

/** The lab and this person's role on it, or why not. `lock` holds the lab's row until the transaction ends. */
export async function openProject(q: Q, teacherId: string, id: string, need: keyof typeof CAN, opts: { lock?: boolean; archivedOk?: boolean } = {}): Promise<{ ok: true; project: Row; role: ProjectRole } | Fail> {
  if (!UUID.test(id)) return fail(GONE);
  if (!(await designerRow(q, teacherId))?.canDesign) return fail(NO_PERMISSION);
  const sel = q.select(columns).from(labProjects).where(eq(labProjects.id, id));
  const [project] = await (opts.lock ? sel.for("update") : sel);
  if (!project) return fail(GONE);
  let role: ProjectRole | null = project.ownerId === teacherId ? "owner" : null;
  if (!role) {
    const [c] = await q.select({ role: labCollaborators.role }).from(labCollaborators).where(and(eq(labCollaborators.projectId, id), eq(labCollaborators.teacherId, teacherId)));
    role = COLLABORATOR_ROLES.find((r) => r === c?.role) ?? null;
  }
  if (!role) return fail(GONE);
  if (!CAN[need].includes(role)) return fail(REFUSED[need]);
  if (project.archivedAt && need !== "view" && !opts.archivedOk) return fail(ARCHIVED);
  return { ok: true, project, role };
}

const draftOf = async (q: Q, id: string) => (await q.select({ draft: labProjects.draft }).from(labProjects).where(eq(labProjects.id, id)))[0].draft;
const cleanTitle = (t: unknown) => cleanNote(t, 100).replace(/\s+/g, " ");

async function insertProject(teacherId: string, spec: LabSpec, copiedFrom: string | null): Promise<Result<{ id: string }>> {
  const d = await db();
  const r = await d.transaction(async (tx): Promise<Result<{ id: string }>> => {
    if (!(await designerRow(tx, teacherId, true))?.canDesign) return fail(NO_PERMISSION);
    const [{ n }] = await tx.select({ n: count() }).from(labProjects).where(eq(labProjects.ownerId, teacherId));
    if (n >= LIMITS_PER.projects) return fail(`You can have up to ${LIMITS_PER.projects} labs, archived ones included.`);
    const [p] = await tx.insert(labProjects).values({ ownerId: teacherId, title: spec.title, draft: spec, copiedFrom, updatedById: teacherId }).returning({ id: labProjects.id });
    return { ok: true, id: p.id };
  });
  if (r.ok) await track("playground_lab_created", { teacherId }, { from: copiedFrom?.split(":")[0] ?? "blank" });
  return r;
}

/** A new lab, blank or from a template (already loaded by the caller). */
export async function createProject(teacherId: string, opts: { title?: string; template?: { id: string; spec: unknown } } = {}) {
  const title = cleanTitle(opts.title);
  if (!opts.template) return insertProject(teacherId, emptySpec(title || undefined), null);
  const p = parseSpec(opts.template.spec);
  if (!p.ok) return fail("That template couldn't be opened.");
  return insertProject(teacherId, title ? { ...p.spec, title } : p.spec, `template:${opts.template.id}`);
}

export async function duplicateProject(teacherId: string, id: string): Promise<Result<{ id: string }>> {
  const d = await db();
  const a = await openProject(d, teacherId, id, "edit", { archivedOk: true });
  if (!a.ok) return a;
  const spec = await draftOf(d, id);
  return insertProject(teacherId, { ...spec, title: `${spec.title.slice(0, 92)} (copy)` }, `lab:${id}`);
}

/** Writes a new draft on top of the current one and moves the revision on. The caller holds the lab's lock. */
async function writeDraft(tx: Tx, id: string, teacherId: string, spec: LabSpec) {
  const [r] = await tx
    .update(labProjects)
    .set({ draft: spec, title: spec.title, rev: sql`${labProjects.rev} + 1`, updatedById: teacherId, updatedAt: new Date() })
    .where(eq(labProjects.id, id))
    .returning({ rev: labProjects.rev });
  return r.rev;
}

export async function saveDraft(teacherId: string, id: string, raw: unknown, rev: number): Promise<SaveResult> {
  let size = 0;
  try {
    size = JSON.stringify(raw)?.length ?? 0;
  } catch {
    return fail("This lab couldn't be read.");
  }
  if (size > MAX_SPEC_CHARS) return fail("This lab is too large to save. Use fewer or smaller images.");
  const p = parseSpec(raw);
  if (!p.ok) return fail(`Not saved. ${p.problems[0]}`);
  const d = await db();
  return d.transaction(async (tx): Promise<SaveResult> => {
    const a = await openProject(tx, teacherId, id, "edit", { lock: true });
    if (!a.ok) return a;
    if (a.project.rev !== rev) {
      const [who] = a.project.updatedById ? await tx.select({ name: teachers.name }).from(teachers).where(eq(teachers.id, a.project.updatedById)) : [];
      return { ok: false, conflict: true, rev: a.project.rev, by: who?.name ?? null, error: `${a.project.updatedById === teacherId ? "You" : (who?.name ?? "Someone")} saved this lab somewhere else after you opened it.` };
    }
    return { ok: true, rev: await writeDraft(tx, id, teacherId, p.spec) };
  });
}

export async function renameProject(teacherId: string, id: string, raw: string): Promise<Result<{ rev: number; title: string }>> {
  const title = cleanTitle(raw);
  if (!title) return fail("Name your lab.");
  const d = await db();
  return d.transaction(async (tx): Promise<Result<{ rev: number; title: string }>> => {
    const a = await openProject(tx, teacherId, id, "edit", { lock: true });
    if (!a.ok) return a;
    return { ok: true, title, rev: await writeDraft(tx, id, teacherId, { ...(await draftOf(tx, id)), title }) };
  });
}

/** Archiving hides a lab from the owner's list. Nothing is deleted, and a published version stays live. */
export async function setArchived(teacherId: string, id: string, on: boolean): Promise<Result> {
  const d = await db();
  return d.transaction(async (tx): Promise<Result> => {
    const a = await openProject(tx, teacherId, id, "own", { lock: true, archivedOk: true });
    if (!a.ok) return a;
    if (on && (await openSubmission(tx, id))) return fail("This lab is waiting for review. Withdraw it first.");
    await tx.update(labProjects).set({ archivedAt: on ? new Date() : null }).where(eq(labProjects.id, id));
    return { ok: true };
  });
}

export async function openSubmission(q: Q, projectId: string) {
  const [s] = await q.select({ id: labSubmissions.id }).from(labSubmissions).where(and(eq(labSubmissions.projectId, projectId), eq(labSubmissions.status, "submitted"))).limit(1);
  return s ?? null;
}

// ---------- Versions ----------

/** Freezes a lab as its next version. The caller holds the lab's lock, so numbers never repeat. */
export async function addVersion(tx: Tx, projectId: string, authorId: string, spec: LabSpec, note: string) {
  const [{ n }] = await tx.select({ n: max(labProjectVersions.number) }).from(labProjectVersions).where(eq(labProjectVersions.projectId, projectId));
  const [v] = await tx.insert(labProjectVersions).values({ projectId, number: (n ?? 0) + 1, spec, note, authorId }).returning({ id: labProjectVersions.id, number: labProjectVersions.number });
  return v;
}

const tooManyVersions = async (tx: Tx, id: string) => (await tx.select({ n: count() }).from(labProjectVersions).where(eq(labProjectVersions.projectId, id)))[0].n >= LIMITS_PER.versions;

/** Keeps the saved draft as a numbered version. */
export async function saveVersion(teacherId: string, id: string, note: string): Promise<Result<{ number: number }>> {
  const d = await db();
  return d.transaction(async (tx): Promise<Result<{ number: number }>> => {
    const a = await openProject(tx, teacherId, id, "edit", { lock: true });
    if (!a.ok) return a;
    if (await tooManyVersions(tx, id)) return fail(`A lab can have up to ${LIMITS_PER.versions} versions. Duplicate it to keep going.`);
    const v = await addVersion(tx, id, teacherId, await draftOf(tx, id), cleanNote(note, 300));
    return { ok: true, number: v.number };
  });
}

export async function getVersion(teacherId: string, id: string, number: number): Promise<Result<{ spec: LabSpec }>> {
  const d = await db();
  const a = await openProject(d, teacherId, id, "view");
  if (!a.ok) return a;
  const spec = Number.isInteger(number) ? await versionSpec(d, id, number) : null;
  return spec ? { ok: true, spec } : fail("That version doesn't exist.");
}
async function versionSpec(q: Q, id: string, number: number) {
  const [v] = await q.select({ spec: labProjectVersions.spec }).from(labProjectVersions).where(and(eq(labProjectVersions.projectId, id), eq(labProjectVersions.number, number)));
  return v?.spec ?? null;
}

/** Puts an old version back as the draft. What was in the draft is kept as a version first, so nothing is lost. */
export async function restoreVersion(teacherId: string, id: string, number: number): Promise<Result<{ rev: number; spec: LabSpec }>> {
  const d = await db();
  return d.transaction(async (tx): Promise<Result<{ rev: number; spec: LabSpec }>> => {
    const a = await openProject(tx, teacherId, id, "edit", { lock: true });
    if (!a.ok) return a;
    const spec = Number.isInteger(number) ? await versionSpec(tx, id, number) : null;
    if (!spec) return fail("That version doesn't exist.");
    if (await tooManyVersions(tx, id)) return fail(`A lab can have up to ${LIMITS_PER.versions} versions. Duplicate it to keep going.`);
    await addVersion(tx, id, teacherId, await draftOf(tx, id), `Before going back to version ${number}`);
    return { ok: true, spec, rev: await writeDraft(tx, id, teacherId, spec) };
  });
}

// ---------- Sharing ----------

export type Person = { teacherId: string; name: string; email: string; role: CollaboratorRole };
const asRole = (r: unknown) => COLLABORATOR_ROLES.find((x) => x === r) ?? null;

/** The same answer whether the address has no account or an account without the Playground. */
export const CANT_ADD = "That person can't be added. They need the Playground turned on for their account.";

export async function addCollaborator(teacherId: string, id: string, email: string, role: string): Promise<Result<{ collaborator: Person }>> {
  const r = asRole(role);
  if (!r) return fail("Choose what they can do.");
  const e = cleanNote(email, 200).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return fail("Type their full email address.");
  const d = await db();
  return d.transaction(async (tx): Promise<Result<{ collaborator: Person }>> => {
    const a = await openProject(tx, teacherId, id, "own", { lock: true });
    if (!a.ok) return a;
    const [t] = await tx
      .select({ id: teachers.id, name: teachers.name, email: teachers.email })
      .from(teachers)
      .innerJoin(labDesigners, and(eq(labDesigners.teacherId, teachers.id), eq(labDesigners.canDesign, true)))
      .where(sql`lower(${teachers.email}) = ${e}`);
    if (!t) return fail(CANT_ADD);
    if (t.id === teacherId) return fail("This is your lab already.");
    const [{ n }] = await tx.select({ n: count() }).from(labCollaborators).where(eq(labCollaborators.projectId, id));
    if (n >= LIMITS_PER.collaborators) return fail(`You can share a lab with up to ${LIMITS_PER.collaborators} people.`);
    await tx.insert(labCollaborators).values({ projectId: id, teacherId: t.id, role: r }).onConflictDoUpdate({ target: [labCollaborators.projectId, labCollaborators.teacherId], set: { role: r } });
    return { ok: true, collaborator: { teacherId: t.id, name: t.name, email: t.email, role: r } };
  });
}

export async function setCollaboratorRole(teacherId: string, id: string, otherId: string, role: string): Promise<Result> {
  const r = asRole(role);
  if (!r || !UUID.test(otherId)) return fail("Choose what they can do.");
  const d = await db();
  const a = await openProject(d, teacherId, id, "own");
  if (!a.ok) return a;
  const done = await d.update(labCollaborators).set({ role: r }).where(and(eq(labCollaborators.projectId, id), eq(labCollaborators.teacherId, otherId))).returning({ x: labCollaborators.teacherId });
  return done.length ? { ok: true } : fail("They no longer have access to this lab.");
}

/** The owner removes someone, or someone removes themselves. */
export async function removeCollaborator(teacherId: string, id: string, otherId: string): Promise<Result> {
  if (!UUID.test(otherId)) return fail("They no longer have access to this lab.");
  const d = await db();
  const a = await openProject(d, teacherId, id, otherId === teacherId ? "view" : "own", { archivedOk: true });
  if (!a.ok) return a;
  await d.delete(labCollaborators).where(and(eq(labCollaborators.projectId, id), eq(labCollaborators.teacherId, otherId)));
  return { ok: true };
}

export async function collaboratorsOf(q: Q, id: string): Promise<Person[]> {
  const rows = await q
    .select({ teacherId: teachers.id, name: teachers.name, email: teachers.email, role: labCollaborators.role })
    .from(labCollaborators)
    .innerJoin(teachers, eq(teachers.id, labCollaborators.teacherId))
    .where(eq(labCollaborators.projectId, id))
    .orderBy(asc(labCollaborators.createdAt));
  return rows.map((r) => ({ ...r, role: asRole(r.role) ?? "viewer" }));
}

// ---------- Comments ----------

export type CommentDTO = { id: string; author: string; text: string; anchor: string | null; resolved: boolean; createdAt: string };

export async function addComment(teacherId: string, id: string, raw: string, anchor?: string): Promise<Result<{ comment: CommentDTO }>> {
  const text = cleanNote(raw, 1000);
  if (!text) return fail("Write something first.");
  const at = typeof anchor === "string" && /^[\w:.-]{1,80}$/.test(anchor) ? anchor : null;
  const d = await db();
  const a = await openProject(d, teacherId, id, "comment");
  if (!a.ok) return a;
  const [{ n }] = await d.select({ n: count() }).from(labComments).where(eq(labComments.projectId, id));
  if (n >= LIMITS_PER.comments) return fail("This lab has too many comments to add another.");
  const [me] = await d.select({ name: teachers.name }).from(teachers).where(eq(teachers.id, teacherId));
  const [c] = await d.insert(labComments).values({ projectId: id, authorId: teacherId, text, anchor: at }).returning();
  return { ok: true, comment: { id: c.id, author: me.name, text, anchor: at, resolved: false, createdAt: c.createdAt.toISOString() } };
}

/** Owners and editors resolve any comment; commenters resolve their own. */
export async function resolveComment(teacherId: string, commentId: string, resolved = true): Promise<Result> {
  if (!UUID.test(commentId)) return fail("That comment is gone.");
  const d = await db();
  const [c] = await d.select().from(labComments).where(eq(labComments.id, commentId));
  if (!c) return fail("That comment is gone.");
  const a = await openProject(d, teacherId, c.projectId, "comment");
  if (!a.ok) return fail("That comment is gone.");
  if (a.role === "commenter" && c.authorId !== teacherId) return fail("You can resolve your own comments.");
  await d.update(labComments).set({ resolvedAt: resolved ? new Date() : null }).where(eq(labComments.id, commentId));
  return { ok: true };
}

export async function commentsOf(q: Q, id: string): Promise<CommentDTO[]> {
  const rows = await q
    .select({ c: labComments, name: teachers.name })
    .from(labComments)
    .leftJoin(teachers, eq(teachers.id, labComments.authorId))
    .where(eq(labComments.projectId, id))
    .orderBy(asc(labComments.createdAt));
  return rows.map(({ c, name }) => ({ id: c.id, author: name ?? "Former designer", text: c.text, anchor: c.anchor, resolved: !!c.resolvedAt, createdAt: c.createdAt.toISOString() }));
}

// ---------- The designer's list ----------

export type LabCard = {
  id: string;
  title: string;
  role: ProjectRole;
  owner: string;
  updatedAt: string;
  archived: boolean;
  submission: { kind: SubmissionKind; status: SubmissionStatus } | null;
  live: { slug: string; version: number } | null;
};

/** Labs this person owns and labs shared with them, last changed first. */
export async function listProjects(teacherId: string): Promise<LabCard[]> {
  if (!UUID.test(teacherId)) return [];
  const d = await db();
  const owner = alias(teachers, "owner");
  const pick = { id: labProjects.id, title: labProjects.title, updatedAt: labProjects.updatedAt, archivedAt: labProjects.archivedAt, owner: owner.name };
  const [mine, shared] = await Promise.all([
    d.select(pick).from(labProjects).innerJoin(owner, eq(owner.id, labProjects.ownerId)).where(eq(labProjects.ownerId, teacherId)).orderBy(desc(labProjects.updatedAt)),
    d
      .select({ ...pick, role: labCollaborators.role })
      .from(labCollaborators)
      .innerJoin(labProjects, eq(labProjects.id, labCollaborators.projectId))
      .innerJoin(owner, eq(owner.id, labProjects.ownerId))
      .where(and(eq(labCollaborators.teacherId, teacherId), isNull(labProjects.archivedAt)))
      .orderBy(desc(labProjects.updatedAt)),
  ]);
  const rows = [...mine.map((r) => ({ ...r, role: "owner" as ProjectRole })), ...shared.map((r) => ({ ...r, role: (asRole(r.role) ?? "viewer") as ProjectRole }))];
  const [subs, pubs] = await Promise.all([
    d
      .select({ projectId: labSubmissions.projectId, kind: labSubmissions.kind, status: labSubmissions.status })
      .from(labSubmissions)
      .innerJoin(labProjects, eq(labProjects.id, labSubmissions.projectId))
      .where(eq(labProjects.ownerId, teacherId))
      .orderBy(asc(labSubmissions.createdAt)),
    d.select({ projectId: labPublications.projectId, slug: labPublications.slug, version: labPublications.version }).from(labPublications).where(and(eq(labPublications.designerId, teacherId), eq(labPublications.live, true))),
  ]);
  const lastSub = new Map(subs.map((s) => [s.projectId, { kind: s.kind as SubmissionKind, status: s.status as SubmissionStatus }]));
  const live = new Map(pubs.map((p) => [p.projectId, { slug: p.slug, version: p.version }]));
  return rows.map((r) => ({ id: r.id, title: r.title, role: r.role, owner: r.owner, updatedAt: r.updatedAt.toISOString(), archived: !!r.archivedAt, submission: lastSub.get(r.id) ?? null, live: live.get(r.id) ?? null }));
}
