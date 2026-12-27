import "server-only";
import { and, count, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { labComments, labProjects, labProjectVersions, labPublications, labSubmissions, teachers } from "@/db/schema";
import type { TeacherViewer } from "../auth/viewer";
import { designerFor, UUID } from "./designers";
import { collaboratorsOf, commentsOf, openProject, type CommentDTO, type Person } from "./projects";
import type { Certification, ProjectRole, SubmissionKind, SubmissionStatus } from "./rules";
import type { LabSpec } from "./spec";
import { submissionsFor, type ReviewDTO } from "./submissions";

/** Everything the lab editor starts with. JSON-safe: dates are ISO strings. */
export type EditorData = {
  project: { id: string; title: string; rev: number; role: ProjectRole; updatedAt: string };
  spec: LabSpec;
  versions: { number: number; note: string; author: string; createdAt: string }[];
  collaborators: Person[];
  comments: CommentDTO[];
  submissions: { id: string; kind: SubmissionKind; status: SubmissionStatus; version: number; createdAt: string; decisionNote: string; reviews: ReviewDTO[] }[];
  designer: { certification: Certification };
  live: { slug: string; version: number } | null;
};

/** Null when the person can't open this lab, it doesn't exist, or it is archived. */
export async function loadEditorData(viewer: Pick<TeacherViewer, "teacher">, id: string): Promise<EditorData | null> {
  const me = viewer.teacher.id;
  const d = await db();
  const a = await openProject(d, me, id, "view");
  if (!a.ok || a.project.archivedAt) return null;
  const [[draft], versions, collaborators, comments, submissions, designer, [live]] = await Promise.all([
    d.select({ spec: labProjects.draft, rev: labProjects.rev, updatedAt: labProjects.updatedAt }).from(labProjects).where(eq(labProjects.id, id)),
    d
      .select({ number: labProjectVersions.number, note: labProjectVersions.note, author: teachers.name, createdAt: labProjectVersions.createdAt })
      .from(labProjectVersions)
      .leftJoin(teachers, eq(teachers.id, labProjectVersions.authorId))
      .where(eq(labProjectVersions.projectId, id))
      .orderBy(desc(labProjectVersions.number)),
    collaboratorsOf(d, id),
    commentsOf(d, id),
    submissionsFor(d, { projectId: id }),
    designerFor(me),
    d.select({ slug: labPublications.slug, version: labPublications.version }).from(labPublications).where(and(eq(labPublications.projectId, id), eq(labPublications.live, true))),
  ]);
  return {
    // rev and spec come from the same read, so a save in between can't pair an old lab with a new revision.
    project: { id, title: draft.spec.title, rev: draft.rev, role: a.role, updatedAt: draft.updatedAt.toISOString() },
    spec: draft.spec,
    versions: versions.map((v) => ({ ...v, author: v.author ?? "Former designer", createdAt: v.createdAt.toISOString() })),
    collaborators,
    comments,
    submissions: submissions.map(({ id: sid, kind, status, version, createdAt, decisionNote, reviews }) => ({ id: sid, kind, status, version, createdAt, decisionNote, reviews })),
    designer: { certification: (designer?.certification ?? "none") as Certification },
    live: live ?? null,
  };
}

/** What the editor polls while a lab is open: has someone else saved, commented, or decided? */
export async function projectState(teacherId: string, id: string) {
  if (!UUID.test(id)) return null;
  const d = await db();
  const a = await openProject(d, teacherId, id, "view");
  if (!a.ok) return null;
  const [[who], [comments], [submission]] = await Promise.all([
    a.project.updatedById ? d.select({ name: teachers.name }).from(teachers).where(eq(teachers.id, a.project.updatedById)) : Promise.resolve([]),
    d.select({ n: count(), resolved: count(labComments.resolvedAt) }).from(labComments).where(eq(labComments.projectId, id)),
    d.select({ id: labSubmissions.id, kind: labSubmissions.kind }).from(labSubmissions).where(and(eq(labSubmissions.projectId, id), eq(labSubmissions.status, "submitted"))),
  ]);
  return {
    rev: a.project.rev,
    updatedAt: a.project.updatedAt.toISOString(),
    updatedBy: { name: who?.name ?? "Someone", you: a.project.updatedById === teacherId },
    comments: comments.n,
    resolved: comments.resolved,
    submission: submission ?? null, // the one waiting for a decision, if any
  };
}
