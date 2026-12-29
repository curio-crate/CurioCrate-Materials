"use server";

import { getViewer } from "@/lib/auth/viewer";
import type { Result } from "@/lib/lab-studio/designers";
import * as projects from "@/lib/lab-studio/projects";
import type { CommentDTO, Person, SaveResult } from "@/lib/lab-studio/projects";
import type { CollaboratorRole, SubmissionKind } from "@/lib/lab-studio/rules";
import type { Issue, LabSpec } from "@/lib/lab-studio/spec";
import * as submissions from "@/lib/lab-studio/submissions";
import { loadTemplate } from "@/lib/lab-studio/template-source";
import { allow, type Bucket } from "@/lib/rate-limit";

// What the Playground pages and the lab editor can ask the server to do. Each action finds out who is asking, limits
// how often, and hands over to src/lib/lab-studio, which checks the permission and every rule. Results come back as
// { ok: true, ... } or { ok: false, error } with an error a designer can act on.

type Failed = { ok: false; error: string; conflict?: true };

/** Runs `work` as the signed-in teacher. */
async function as<T extends { ok: boolean }>(bucket: Bucket | null, work: (teacherId: string) => Promise<T>): Promise<T | Failed> {
  const v = await getViewer();
  if (!v) return { ok: false, error: "You're signed out. Sign in again in another tab, then try again." };
  if (bucket && !(await allow(bucket, v.teacher.id))) return { ok: false, error: "Too many changes at once. Wait a minute, then try again." };
  return work(v.teacher.id);
}

export async function createLab(input: { templateId?: string; title?: string }): Promise<Result<{ id: string }>> {
  return as("labWrite", async (me) => {
    if (!input.templateId) return projects.createProject(me, { title: input.title });
    const spec = await loadTemplate(String(input.templateId));
    if (!spec) return { ok: false, error: "That template no longer exists." };
    return projects.createProject(me, { title: input.title, template: { id: String(input.templateId), spec } });
  });
}

export async function saveDraft(input: { id: string; spec: LabSpec; rev: number }): Promise<SaveResult> {
  return as("labSave", (me) => projects.saveDraft(me, input.id, input.spec, input.rev));
}

export async function renameLab(input: { id: string; title: string }): Promise<Result<{ rev: number; title: string }>> {
  return as("labWrite", (me) => projects.renameProject(me, input.id, input.title));
}

export async function duplicateLab(input: { id: string }): Promise<Result<{ id: string }>> {
  return as("labWrite", (me) => projects.duplicateProject(me, input.id));
}

export async function archiveLab(input: { id: string }): Promise<Result> {
  return as("labWrite", (me) => projects.setArchived(me, input.id, true));
}

export async function restoreLab(input: { id: string }): Promise<Result> {
  return as("labWrite", (me) => projects.setArchived(me, input.id, false));
}

/** Keeps the saved draft as a numbered version. Save first: what is only on screen isn't included. */
export async function saveVersion(input: { id: string; note: string }): Promise<Result<{ number: number }>> {
  return as("labWrite", (me) => projects.saveVersion(me, input.id, input.note));
}

export async function restoreVersion(input: { id: string; number: number }): Promise<Result<{ rev: number; spec: LabSpec }>> {
  return as("labWrite", (me) => projects.restoreVersion(me, input.id, input.number));
}

export async function getVersion(input: { id: string; number: number }): Promise<Result<{ spec: LabSpec }>> {
  return as(null, (me) => projects.getVersion(me, input.id, input.number));
}

export async function addCollaborator(input: { id: string; email: string; role: CollaboratorRole }): Promise<Result<{ collaborator: Person }>> {
  return as("labInvite", (me) => projects.addCollaborator(me, input.id, input.email, input.role));
}

export async function setCollaboratorRole(input: { id: string; teacherId: string; role: CollaboratorRole }): Promise<Result> {
  return as("labWrite", (me) => projects.setCollaboratorRole(me, input.id, input.teacherId, input.role));
}

export async function removeCollaborator(input: { id: string; teacherId: string }): Promise<Result> {
  return as("labWrite", (me) => projects.removeCollaborator(me, input.id, input.teacherId));
}

export async function addComment(input: { id: string; text: string; anchor?: string }): Promise<Result<{ comment: CommentDTO }>> {
  return as("labWrite", (me) => projects.addComment(me, input.id, input.text, input.anchor));
}

/** Resolves a comment, or opens it again with resolved: false. */
export async function resolveComment(input: { commentId: string; id?: string; resolved?: boolean }): Promise<Result> {
  return as("labWrite", (me) => projects.resolveComment(me, input.commentId, input.resolved !== false));
}

/** Freezes the saved draft and sends it to Curiocrate. When the checks find errors nothing is sent and `issues` says why. */
export async function submitLab(input: { id: string; kind: SubmissionKind }): Promise<{ ok: true; submissionId: string; version: number; issues?: Issue[] } | (Failed & { issues?: Issue[] })> {
  return as("labWrite", (me) => submissions.submitLab(me, input.id, input.kind));
}

export async function withdrawSubmission(input: { submissionId: string }): Promise<Result> {
  return as("labWrite", (me) => submissions.withdrawSubmission(me, input.submissionId));
}
