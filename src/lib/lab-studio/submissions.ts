import "server-only";
import { and, asc, count, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { adminUsers, contentItems, labDesigners, labProjects, labProjectVersions, labPublications, labReviews, labSubmissions, organizations, teachers } from "@/db/schema";
import { asRole, can, type StudioPerm } from "../auth/roles";
import { track } from "../events";
import type { StudioActor } from "../studio-audit";
import { notify } from "../team/notify";
import { cleanNote, designerRow, emailDesigner, fail, isSelf, logDesigner, logStaff, NO_PERMISSION, setCertification, UUID, type Fail, type Q, type Result } from "./designers";
import { addVersion, openProject } from "./projects";
import { putLive, type PublishOptions } from "./publications";
import { BAR_TEXT, CRITERIA, CRITERION, KIND_LABEL, KINDS, RECOMMENDATIONS, scoreSummary, type Feedback, type Recommendation, type Scores, type SubmissionKind, type SubmissionStatus } from "./rules";
import { parseSpec, type Issue } from "./spec";
import { validateLab } from "@/lib/lab-sim";

// Submitting a lab, reviewing it and deciding. The rules (docs/lab-playground.md) are checked here, inside
// transactions, whatever the pages show. Lock order everywhere: submission, then designer, then lab.

/** Runs the simulation's checks on the server. A lab the checks can't get through counts as having an error. */
function check(spec: Parameters<typeof validateLab>[0]): Issue[] {
  try {
    return validateLab(spec);
  } catch (e) {
    console.error("lab check failed", e);
    return [{ level: "error", area: "invalid", code: "check-failed", message: "The checks couldn't run on this lab." }];
  }
}
const errorsIn = (issues: Issue[]) => issues.filter((i) => i.level === "error");

async function staffWith(perm: StudioPerm, except?: string) {
  const d = await db();
  const team = await d.select({ id: adminUsers.id, role: adminUsers.role }).from(adminUsers).where(eq(adminUsers.active, true));
  return team.filter((u) => can(asRole(u.role), perm) && u.id !== except).map((u) => u.id);
}

export async function submitLab(teacherId: string, projectId: string, kind: SubmissionKind): Promise<Result<{ submissionId: string; version: number; issues: Issue[] }> | (Fail & { issues?: Issue[] })> {
  if (!KINDS.includes(kind)) return fail("Choose what to submit it for.");
  const d = await db();
  const r = await d.transaction(async (tx) => {
    const g = await designerRow(tx, teacherId, true); // one submission at a time per person
    if (!g?.canDesign) return fail(NO_PERMISSION);
    if (kind === "certification" && g.certification === "certified") return fail("You're already certified. Submit it for publishing instead.");
    if (kind === "publish" && g.certification !== "certified") return fail("Only certified designers can submit a lab for publishing. Get certified first.");
    const a = await openProject(tx, teacherId, projectId, "own", { lock: true });
    if (!a.ok) return a;
    const waiting = await tx
      .select({ kind: labSubmissions.kind, projectId: labSubmissions.projectId })
      .from(labSubmissions)
      .where(and(eq(labSubmissions.submittedById, teacherId), eq(labSubmissions.status, "submitted")));
    if (kind === "certification" && waiting.some((w) => w.kind === "certification")) return fail("You already have a lab waiting for certification. Withdraw it to send a different one.");
    if (waiting.some((w) => w.projectId === projectId)) return fail("This lab is already waiting for review.");
    const [{ draft }] = await tx.select({ draft: labProjects.draft }).from(labProjects).where(eq(labProjects.id, projectId));
    const p = parseSpec(draft);
    if (!p.ok) return fail(`This lab can't be submitted yet. ${p.problems[0]}`);
    const issues = check(p.spec);
    const errors = errorsIn(issues);
    if (errors.length) return { ...fail(errors.length === 1 ? "Fix 1 problem before you submit." : `Fix ${errors.length} problems before you submit.`), issues };
    const v = await addVersion(tx, projectId, teacherId, p.spec, kind === "publish" ? "Submitted for publishing" : "Submitted for certification");
    const [s] = await tx.insert(labSubmissions).values({ kind, projectId, versionId: v.id, submittedById: teacherId, report: issues }).returning({ id: labSubmissions.id });
    await logDesigner(tx, teacherId, "labs.submitted", "lab_submission", s.id, { kind, title: p.spec.title, version: v.number });
    return { ok: true as const, submissionId: s.id, version: v.number, issues, title: p.spec.title };
  });
  if (!r.ok) return r;
  await notify(await staffWith("labs_review"), { kind: "review", title: `Lab to review: ${r.title}`, body: `Submitted for ${KIND_LABEL[kind].toLowerCase()}.`, link: `/admin/labs/${r.submissionId}` });
  await track("playground_lab_submitted", { teacherId }, { kind });
  return { ok: true, submissionId: r.submissionId, version: r.version, issues: r.issues };
}

export async function withdrawSubmission(teacherId: string, submissionId: string): Promise<Result> {
  if (!UUID.test(submissionId)) return fail("That submission no longer exists.");
  const d = await db();
  return d.transaction(async (tx): Promise<Result> => {
    const [s] = await tx.select().from(labSubmissions).where(eq(labSubmissions.id, submissionId)).for("update");
    if (!s || s.submittedById !== teacherId) return fail("That submission no longer exists.");
    if (!(await designerRow(tx, teacherId))?.canDesign) return fail(NO_PERMISSION);
    if (s.status !== "submitted") return fail("It has already been decided.");
    await tx.update(labSubmissions).set({ status: "withdrawn", decidedAt: new Date() }).where(eq(labSubmissions.id, submissionId));
    await logDesigner(tx, teacherId, "labs.withdrawn", "lab_submission", submissionId);
    return { ok: true };
  });
}

// ---------- Studio: reviews and decisions ----------

export type ReviewInput = { scores: Record<string, unknown>; feedback: Record<string, unknown>; recommendation: string };

/** Saves this reviewer's scores and feedback (or their changes to them). All four scores and all feedback are needed. */
export async function saveReview(actor: StudioActor, submissionId: string, input: ReviewInput): Promise<Result> {
  if (!can(actor.role, "labs_review")) return fail("Your role can't review labs.");
  if (!UUID.test(submissionId)) return fail("That submission no longer exists.");
  const scores = {} as Scores;
  const feedback = { overall: cleanNote(input.feedback.overall) } as Feedback;
  for (const c of CRITERIA) {
    const n = Number(input.scores[c]);
    if (!Number.isInteger(n) || n < 1 || n > 5) return fail(`Give ${CRITERION[c].label.toLowerCase()} a score from 1 to 5.`);
    scores[c] = n;
    feedback[c] = cleanNote(input.feedback[c]);
    if (feedback[c].length < 3) return fail(`Write feedback on ${CRITERION[c].label.toLowerCase()}. The designer reads it.`);
  }
  if (feedback.overall.length < 3) return fail("Write the overall feedback. The designer reads it.");
  const recommendation = RECOMMENDATIONS.find((r) => r === input.recommendation);
  if (!recommendation) return fail("Choose what you recommend.");
  const d = await db();
  const r = await d.transaction(async (tx) => {
    const [s] = await tx.select().from(labSubmissions).where(eq(labSubmissions.id, submissionId)).for("update");
    if (!s) return fail("That submission no longer exists.");
    if (s.status !== "submitted") return fail("This submission has been decided, so reviews are closed.");
    if (await isSelf(tx, actor.adminId, s.submittedById)) return fail("You can't review your own lab.");
    const values = { ...scores, feedback, recommendation };
    await tx.insert(labReviews).values({ submissionId, reviewerId: actor.adminId, ...values }).onConflictDoUpdate({ target: [labReviews.submissionId, labReviews.reviewerId], set: { ...values, updatedAt: new Date() } });
    await logStaff(tx, actor, "labs.reviewed", "lab_submission", submissionId, { ...scores, recommendation });
    const [{ n }] = await tx.select({ n: count() }).from(labReviews).where(eq(labReviews.submissionId, submissionId));
    const [{ title }] = await tx.select({ title: labProjects.title }).from(labProjects).where(eq(labProjects.id, s.projectId));
    return { ok: true as const, first: n === 1, title };
  });
  if (!r.ok) return r;
  if (r.first) await notify(await staffWith("labs_approve", actor.adminId), { kind: "approval", title: `Ready for a decision: ${r.title}`, body: "It has its first review.", link: `/admin/labs/${submissionId}` });
  return { ok: true };
}

export type Decision = "approve" | "changes" | "reject";

/**
 * The decision on a submission. Approving certifies the designer, or makes exactly the submitted version live. Every
 * condition is checked again here, because the designer's standing may have changed since they submitted.
 */
export async function decide(actor: StudioActor, submissionId: string, input: { decision: string; note?: string } & PublishOptions): Promise<Result<{ slug?: string }>> {
  if (!can(actor.role, "labs_approve")) return fail("Only an Admin, the Head of Production or a Product Officer can decide.");
  const decision = (["approve", "changes", "reject"] as const).find((x) => x === input.decision);
  if (!decision || !UUID.test(submissionId)) return fail("Choose a decision.");
  const note = cleanNote(input.note);
  if (decision !== "approve" && note.length < 3) return fail("Write a note for the designer: what to change, or why not.");
  const d = await db();
  const r = await d.transaction(async (tx) => {
    const [s] = await tx.select().from(labSubmissions).where(eq(labSubmissions.id, submissionId)).for("update");
    if (!s) return fail("That submission no longer exists.");
    if (s.status !== "submitted") return fail(s.status === "withdrawn" ? "The designer withdrew it." : "It has already been decided.");
    if (await isSelf(tx, actor.adminId, s.submittedById)) return fail("You can't decide on your own lab.");
    const kind = s.kind as SubmissionKind;
    const [v] = await tx.select().from(labProjectVersions).where(eq(labProjectVersions.id, s.versionId));
    const reviews = await tx.select().from(labReviews).where(eq(labReviews.submissionId, submissionId));
    let slug: string | undefined;
    if (decision === "approve") {
      if (!reviews.length) return fail("It needs at least one review first.");
      const sum = scoreSummary(reviews);
      if (!sum.meets && note.length < 3) return fail(`The scores are under the bar (${sum.misses.join("; ")}). Write why you are approving it anyway.`);
      const g = await designerRow(tx, s.submittedById, true);
      if (!g?.canDesign) return fail("Lab design is turned off for this person. Turn it on again first.");
      if (kind === "certification") {
        if (g.certification !== "certified") await setCertification(tx, actor, s.submittedById, "certified", note);
      } else {
        if (g.certification !== "certified") return fail("This designer isn't certified any more, so the lab can't go live.");
        const p = parseSpec(v.spec);
        const errors = p.ok ? errorsIn(check(p.spec)) : [];
        if (!p.ok || errors.length) return fail(`The lab has problems that block publishing: ${p.ok ? errors[0].message : p.problems[0]}`);
        const live = await putLive(tx, actor, { projectId: s.projectId, designerId: s.submittedById, submissionId, version: v.number, spec: v.spec }, { tier: input.tier, kitId: input.kitId });
        if (!live.ok) return live;
        slug = live.slug;
      }
    }
    const status: SubmissionStatus = decision === "approve" ? "approved" : decision === "changes" ? "changes_requested" : "rejected";
    await tx.update(labSubmissions).set({ status, decidedById: actor.adminId, decidedAt: new Date(), decisionNote: note }).where(eq(labSubmissions.id, submissionId));
    await logStaff(tx, actor, `labs.${status}`, "lab_submission", submissionId, { kind, title: v.spec.title, version: v.number, ...(note ? { note } : {}), ...(slug ? { slug } : {}) });
    return { ok: true as const, kind, slug, title: v.spec.title, version: v.number, projectId: s.projectId, designerId: s.submittedById, reviewers: reviews.map((x) => x.reviewerId) };
  });
  if (!r.ok) return r;
  const said = note ? `\n\nNote: ${note}` : "";
  const path = `/playground/${r.projectId}`;
  if (decision === "approve" && r.kind === "certification") await emailDesigner(r.designerId, "You are a certified lab designer", `“${r.title}” was approved. You can now submit your labs for publishing.${said}`);
  else if (decision === "approve") await emailDesigner(r.designerId, `“${r.title}” is live`, `Teachers can find it in the Library and switch it on for their classes.${said}`, `/labs/${r.slug}`);
  else await emailDesigner(r.designerId, decision === "changes" ? `Changes requested: ${r.title}` : `Not approved: ${r.title}`, `The scores and feedback are in the Playground.${said}`, path);
  await notify(r.reviewers.filter((x) => x !== actor.adminId), { kind: "review", title: `“${r.title}”: ${decision === "approve" ? "approved" : decision === "changes" ? "changes requested" : "not approved"}`, body: note, link: `/admin/labs/${submissionId}` });
  if (r.slug) await track("playground_lab_published", { teacherId: r.designerId }, { lab: r.slug, version: r.version });
  return { ok: true, ...(r.slug ? { slug: r.slug } : {}) };
}

// ---------- Reading ----------

export type ReviewDTO = { scores: Scores; feedback: Feedback; createdAt: string };
export type SubmissionDTO = { id: string; kind: SubmissionKind; status: SubmissionStatus; version: number; createdAt: string; decisionNote: string; reviews: ReviewDTO[] };

/**
 * A designer's view of submissions, newest first. Reviews are shown once there is a decision, without the reviewer's
 * name, so a half-finished review never reaches the designer.
 */
export async function submissionsFor(q: Q, where: { projectId: string } | { teacherId: string; kind: SubmissionKind }): Promise<(SubmissionDTO & { projectId: string; title: string })[]> {
  const rows = await q
    .select({ s: labSubmissions, version: labProjectVersions.number, title: labProjects.title })
    .from(labSubmissions)
    .innerJoin(labProjectVersions, eq(labProjectVersions.id, labSubmissions.versionId))
    .innerJoin(labProjects, eq(labProjects.id, labSubmissions.projectId))
    .where("projectId" in where ? eq(labSubmissions.projectId, where.projectId) : and(eq(labSubmissions.submittedById, where.teacherId), eq(labSubmissions.kind, where.kind)))
    .orderBy(desc(labSubmissions.createdAt))
    .limit(50);
  const decided = rows.filter((r) => ["approved", "changes_requested", "rejected"].includes(r.s.status)).map((r) => r.s.id);
  const reviews = decided.length ? await q.select().from(labReviews).where(inArray(labReviews.submissionId, decided)).orderBy(asc(labReviews.createdAt)) : [];
  return rows.map(({ s, version, title }) => ({
    id: s.id,
    projectId: s.projectId,
    title,
    kind: s.kind as SubmissionKind,
    status: s.status as SubmissionStatus,
    version,
    createdAt: s.createdAt.toISOString(),
    decisionNote: s.decisionNote,
    reviews: reviews.filter((r) => r.submissionId === s.id).map((r) => ({ scores: { accuracy: r.accuracy, safety: r.safety, learning: r.learning, usability: r.usability }, feedback: r.feedback, createdAt: r.createdAt.toISOString() })),
  }));
}

export type QueueRow = { id: string; kind: SubmissionKind; status: SubmissionStatus; title: string; designer: string; version: number; createdAt: Date; decidedAt: Date | null; decidedBy: string | null; reviews: number; overall: number | null; mine: boolean };

/** Studio's queue: waiting for a review, waiting for a decision, and the last 50 decided. */
export async function reviewQueue(actor: StudioActor) {
  const empty = { review: [] as QueueRow[], decision: [] as QueueRow[], decided: [] as QueueRow[] };
  if (!can(actor.role, "labs_review")) return empty;
  const d = await db();
  const base = () =>
    d
      .select({ s: labSubmissions, title: labProjects.title, designer: teachers.name, version: labProjectVersions.number, decidedBy: adminUsers.name })
      .from(labSubmissions)
      .innerJoin(labProjects, eq(labProjects.id, labSubmissions.projectId))
      .innerJoin(labProjectVersions, eq(labProjectVersions.id, labSubmissions.versionId))
      .innerJoin(teachers, eq(teachers.id, labSubmissions.submittedById))
      .leftJoin(adminUsers, eq(adminUsers.id, labSubmissions.decidedById))
      .$dynamic();
  const [open, decided] = await Promise.all([
    base().where(eq(labSubmissions.status, "submitted")).orderBy(asc(labSubmissions.createdAt)),
    base().where(and(ne(labSubmissions.status, "submitted"), ne(labSubmissions.status, "withdrawn"))).orderBy(desc(labSubmissions.decidedAt)).limit(50),
  ]);
  const ids = [...open, ...decided].map((r) => r.s.id);
  const reviews = ids.length ? await d.select().from(labReviews).where(inArray(labReviews.submissionId, ids)) : [];
  const row = (r: (typeof open)[number]): QueueRow => {
    const mine = reviews.filter((x) => x.submissionId === r.s.id);
    return { id: r.s.id, kind: r.s.kind as SubmissionKind, status: r.s.status as SubmissionStatus, title: r.title, designer: r.designer, version: r.version, createdAt: r.s.createdAt, decidedAt: r.s.decidedAt, decidedBy: r.decidedBy, reviews: mine.length, overall: scoreSummary(mine).overall, mine: mine.some((x) => x.reviewerId === actor.adminId) };
  };
  const rows = open.map(row);
  return { review: rows.filter((r) => !r.reviews), decision: rows.filter((r) => r.reviews), decided: decided.map(row) };
}

/** Everything Studio's submission page shows: the frozen version, the checks, reviews, and what is live now. */
export async function submissionDetail(actor: StudioActor, id: string) {
  if (!can(actor.role, "labs_review") || !UUID.test(id)) return null;
  const d = await db();
  const [r] = await d
    .select({ s: labSubmissions, v: labProjectVersions, designer: { id: teachers.id, name: teachers.name, email: teachers.email }, school: organizations.name, g: labDesigners, decidedBy: adminUsers.name })
    .from(labSubmissions)
    .innerJoin(labProjectVersions, eq(labProjectVersions.id, labSubmissions.versionId))
    .innerJoin(teachers, eq(teachers.id, labSubmissions.submittedById))
    .leftJoin(organizations, eq(organizations.id, teachers.orgId))
    .leftJoin(labDesigners, eq(labDesigners.teacherId, teachers.id))
    .leftJoin(adminUsers, eq(adminUsers.id, labSubmissions.decidedById))
    .where(eq(labSubmissions.id, id));
  if (!r) return null;
  const [reviews, [live], self] = await Promise.all([
    d.select({ r: labReviews, reviewer: adminUsers.name }).from(labReviews).leftJoin(adminUsers, eq(adminUsers.id, labReviews.reviewerId)).where(eq(labReviews.submissionId, id)).orderBy(asc(labReviews.createdAt)),
    d
      .select({ slug: labPublications.slug, version: labPublications.version, live: labPublications.live, tier: contentItems.requiredTier, kitId: contentItems.kitId })
      .from(labPublications)
      .leftJoin(contentItems, eq(contentItems.id, labPublications.contentId))
      .where(eq(labPublications.projectId, r.s.projectId)),
    isSelf(d, actor.adminId, r.designer.id),
  ]);
  return {
    id,
    kind: r.s.kind as SubmissionKind,
    status: r.s.status as SubmissionStatus,
    createdAt: r.s.createdAt,
    decidedAt: r.s.decidedAt,
    decidedBy: r.decidedBy,
    decisionNote: r.s.decisionNote,
    version: r.v.number,
    spec: r.v.spec,
    issues: r.s.status === "submitted" ? check(r.v.spec) : r.s.report, // open: what the checks say today
    designer: { ...r.designer, school: r.school, canDesign: r.g?.canDesign ?? false, certification: (r.g?.certification ?? "none") as "none" | "certified" | "revoked" },
    reviews: reviews.map(({ r: x, reviewer }) => ({ id: x.id, reviewerId: x.reviewerId, reviewer: reviewer ?? "Former reviewer", scores: { accuracy: x.accuracy, safety: x.safety, learning: x.learning, usability: x.usability } as Scores, feedback: x.feedback as Feedback, recommendation: x.recommendation as Recommendation, updatedAt: x.updatedAt })),
    summary: scoreSummary(reviews.map((x) => x.r)),
    barText: BAR_TEXT,
    live: live ?? null,
    self,
  };
}
