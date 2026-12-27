import { and, eq, sql } from "drizzle-orm";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import * as s from "@/db/schema";
import { STUDIO_ROLES, can, type StudioRole } from "@/lib/auth/roles";
import { createClass, assignments, progressFor, setAssigned, STUDENT_COOKIE } from "@/lib/classes";
import { getContent, listAllContent } from "@/lib/content";
import { gateContent } from "@/lib/guard";
import { LABS } from "@/lib/labs";
import { certifyDesigner, designerHistory, listDesigners, revokeCertification, setCanDesign, setCanDesignByEmail } from "@/lib/lab-studio/designers";
import { loadEditorData, projectState } from "@/lib/lab-studio/editor-data";
import * as p from "@/lib/lab-studio/projects";
import { getLiveLab, labTitles, unpublish } from "@/lib/lab-studio/publications";
import { clampRun, scoreSummary } from "@/lib/lab-studio/rules";
import { emptySpec, MAX_SPEC_CHARS, type Issue, type LabSpec } from "@/lib/lab-studio/spec";
import { decide, reviewQueue, saveReview, submissionDetail, submissionsFor, submitLab, withdrawSubmission } from "@/lib/lab-studio/submissions";
import { moveLesson } from "@/lib/review";
import type { StudioActor } from "@/lib/studio-audit";
import { trashContent } from "@/lib/team/trash";
import { joinOrFail } from "./helpers/classes";
import { freshDb } from "./helpers/db";
import { kit, makeTeacher } from "./helpers/factory";

// The real checks run, unless a test sets its own answer (null = the real one).
const sim = vi.hoisted(() => ({ issues: null as unknown[] | null, throws: false, cookie: undefined as string | undefined }));
vi.mock("@/lib/lab-sim", async (original) => {
  const real = await original<typeof import("@/lib/lab-sim")>();
  return {
    ...real,
    validateLab: (spec: Parameters<typeof real.validateLab>[0]) => {
      if (sim.throws) throw new Error("boom");
      return sim.issues ?? real.validateLab(spec);
    },
  };
});
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (sim.cookie && n === STUDENT_COOKIE ? { value: sim.cookie } : undefined) }), headers: async () => new Headers() }));

const staff = {} as Record<StudioRole, StudioActor>;
const ERROR: Issue = { level: "error", area: "hazard", code: "bad-mix", message: "Bleach and acid make chlorine gas." };
const WARNING: Issue = { level: "warning", area: "teach", code: "no-questions", message: "This lab has no questions." };

beforeAll(async () => {
  process.env.EMAIL_OUTBOX_DIR = path.join(os.tmpdir(), "cc-lab-outbox");
  await freshDb();
  const d = await db();
  for (const role of STUDIO_ROLES) {
    const [u] = await d.insert(s.adminUsers).values({ username: `${role}@curiocrate.test`, email: `${role}@curiocrate.test`, name: role, role, passwordHash: "x" }).returning();
    staff[role] = { adminId: u.id, role, email: u.username };
  }
});
beforeEach(() => {
  sim.issues = null;
  sim.throws = false;
  sim.cookie = undefined;
});

async function designer(certified = false) {
  const t = await makeTeacher();
  expect(await setCanDesign(staff.admin, t.id, true)).toEqual({ ok: true });
  if (certified) {
    const d = await db();
    await d.update(s.labDesigners).set({ certification: "certified" }).where(eq(s.labDesigners.teacherId, t.id));
  }
  return t;
}
const lab = (title = "Acid and base"): LabSpec => ({
  ...emptySpec(title),
  summary: "Find the endpoint.",
  steps: [{ id: "s1", say: "Put on goggles", done: { when: "next" } }],
  standards: [{ framework: "NGSS", code: "HS-PS1-2", title: "" }, { framework: "AP", code: "4.6", title: "" }],
  questions: [
    { id: "q1", kind: "choice", ask: "Which?", options: [{ text: "Acid", ok: true, why: "" }, { text: "Base", ok: false, why: "" }] },
    { id: "q2", kind: "number", ask: "pH?", answer: 7, tolPct: 5, unit: "", why: "" },
  ],
});
async function project(teacherId: string, spec = lab()) {
  const r = await p.createProject(teacherId);
  if (!r.ok) throw new Error(r.error);
  const saved = await p.saveDraft(teacherId, r.id, spec, 1);
  expect(saved).toEqual({ ok: true, rev: 2 });
  return r.id;
}
const review = (over: Partial<Record<"accuracy" | "safety" | "learning" | "usability", number>> = {}) => ({
  scores: { accuracy: 4, safety: 5, learning: 4, usability: 3, ...over },
  feedback: { accuracy: "Right.", safety: "Safe.", learning: "Clear.", usability: "Works.", overall: "Good lab." },
  recommendation: "approve",
});
async function submitted(teacherId: string, id: string, kind: "certification" | "publish") {
  const r = await submitLab(teacherId, id, kind);
  if (!r.ok) throw new Error(r.error);
  return r.submissionId;
}
/** A certified designer's lab, reviewed and live. */
async function liveLab(title: string, opts: { tier?: string; kitId?: string } = {}) {
  const t = await designer(true);
  const id = await project(t.id, lab(title));
  const sub = await submitted(t.id, id, "publish");
  expect(await saveReview(staff.director_curriculum, sub, review())).toEqual({ ok: true });
  const r = await decide(staff.product, sub, { decision: "approve", ...opts });
  if (!r.ok) throw new Error(r.error);
  return { t, id, sub, slug: r.slug! };
}
const no = (r: { ok: boolean; error?: string }, text?: RegExp) => {
  expect(r.ok).toBe(false);
  if (text) expect(r.error).toMatch(text);
};

describe("the permission table", () => {
  it("Studio roles: everyone but viewers reviews; Admin, Head of Production and Product Officer approve", () => {
    const table = Object.fromEntries(STUDIO_ROLES.map((r) => [r, [can(r, "labs_review"), can(r, "labs_approve")]]));
    expect(table).toEqual({ admin: [true, true], head_production: [true, true], product: [true, true], head_curriculum: [true, false], director_curriculum: [true, false], viewer: [false, false] });
  });

  it("a teacher without the permission can do nothing in the Playground", async () => {
    const owner = await designer();
    const id = await project(owner.id);
    const t = await makeTeacher();
    no(await p.createProject(t.id), /isn't turned on/);
    no(await p.saveDraft(t.id, id, lab(), 2), /isn't turned on/);
    no(await submitLab(t.id, id, "certification"), /isn't turned on/);
    expect(await loadEditorData({ teacher: t }, id)).toBeNull();
    expect(await projectState(t.id, id)).toBeNull();
  });

  it("only labs_approve roles switch the permission, by id or email", async () => {
    const t = await makeTeacher();
    for (const role of ["head_curriculum", "director_curriculum", "viewer"] as const) {
      no(await setCanDesign(staff[role], t.id, true), /role/);
      no(await setCanDesignByEmail(staff[role], t.email, true), /role/);
    }
    no(await setCanDesignByEmail(staff.product, "nobody@nowhere.test", true), /No teacher account/);
    expect(await setCanDesignByEmail(staff.product, t.email.toUpperCase(), true)).toMatchObject({ ok: true, teacherId: t.id });
    expect((await p.createProject(t.id)).ok).toBe(true);
    expect((await listDesigners(t.email)).map((x) => [x.id, x.canDesign])).toEqual([[t.id, true]]);
  });

  it("turning the permission off locks the Playground and keeps the labs", async () => {
    const t = await designer();
    const id = await project(t.id);
    await setCanDesign(staff.head_production, t.id, false, "Left the team");
    no(await p.saveDraft(t.id, id, lab("Changed"), 2), /isn't turned on/);
    expect(await loadEditorData({ teacher: t }, id)).toBeNull();
    await setCanDesign(staff.head_production, t.id, true);
    expect((await loadEditorData({ teacher: t }, id))?.spec.title).toBe("Acid and base");
    expect((await designerHistory(t.id)).map((h) => [h.action, h.by])).toEqual([["labs.permission_on", "head_production"], ["labs.permission_off", "head_production"], ["labs.permission_on", "admin"]]);
  });

  it("student accounts can't hold the permission: it is keyed to a teacher account", async () => {
    no(await setCanDesign(staff.admin, "11111111-1111-4111-8111-111111111111", true), /no longer exists/);
  });
});

describe("drafts, versions and sharing", () => {
  it("a stale save is refused, says who saved, and overwrites nothing", async () => {
    const t = await designer();
    const id = await project(t.id);
    const other = await designer();
    expect((await p.addCollaborator(t.id, id, other.email, "editor")).ok).toBe(true);
    expect(await p.saveDraft(other.id, id, lab("Theirs"), 2)).toEqual({ ok: true, rev: 3 });
    expect(await p.saveDraft(t.id, id, lab("Mine"), 2)).toMatchObject({ ok: false, conflict: true, rev: 3, by: other.name });
    expect((await loadEditorData({ teacher: t }, id))?.spec.title).toBe("Theirs");
    const both = await Promise.all([p.saveDraft(t.id, id, lab("A"), 3), p.saveDraft(other.id, id, lab("B"), 3)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
  });

  it("bad and oversized labs aren't saved", async () => {
    const t = await designer();
    const id = await project(t.id);
    no(await p.saveDraft(t.id, id, { ...lab(), steps: [{ id: "1 bad id" }] }, 2), /Not saved/);
    no(await p.saveDraft(t.id, id, { ...lab(), junk: "x".repeat(MAX_SPEC_CHARS) }, 2), /too large/);
    no(await p.saveDraft(t.id, id, undefined, 2), /Not saved/);
  });

  it("versions are numbered and fixed, and restoring keeps the current draft first", async () => {
    const t = await designer();
    const id = await project(t.id, lab("One"));
    expect(await p.saveVersion(t.id, id, "first")).toEqual({ ok: true, number: 1 });
    await p.saveDraft(t.id, id, lab("Two"), 2);
    const r = await p.restoreVersion(t.id, id, 1);
    expect(r).toMatchObject({ ok: true, rev: 4, spec: { title: "One" } });
    expect(await p.getVersion(t.id, id, 2)).toMatchObject({ ok: true, spec: { title: "Two" } });
    expect((await loadEditorData({ teacher: t }, id))!.versions.map((v) => v.number)).toEqual([2, 1]);
    no(await p.getVersion(t.id, id, 9));
  });

  it("each role can do its part and no more", async () => {
    const t = await designer();
    const id = await project(t.id);
    const [editor, commenter, viewer, stranger] = [await designer(), await designer(), await designer(), await designer()];
    await p.addCollaborator(t.id, id, editor.email, "editor");
    await p.addCollaborator(t.id, id, commenter.email, "commenter");
    await p.addCollaborator(t.id, id, viewer.email, "viewer");
    for (const x of [commenter, viewer]) {
      no(await p.saveDraft(x.id, id, lab(), 2), /can't change/);
      no(await p.renameProject(x.id, id, "Mine now"));
      no(await p.restoreVersion(x.id, id, 1));
      no(await p.duplicateProject(x.id, id));
    }
    const c = await p.addComment(commenter.id, id, "Label the burette", "object:buret1");
    expect(c.ok).toBe(true);
    no(await p.addComment(viewer.id, id, "Hi"), /not comment/);
    no(await p.addComment(stranger.id, id, "Hi"), /isn't available/);
    if (c.ok) {
      no(await p.resolveComment(viewer.id, c.comment.id));
      no(await p.resolveComment(stranger.id, c.comment.id), /gone/);
      expect(await p.resolveComment(editor.id, c.comment.id)).toEqual({ ok: true });
    }
    for (const x of [editor, commenter, viewer]) {
      no(await p.setArchived(x.id, id, true), /owner/);
      no(await p.addCollaborator(x.id, id, stranger.email, "editor"), /owner/);
      no(await p.setCollaboratorRole(x.id, id, x.id, "editor"), /owner/);
      no(await submitLab(x.id, id, "certification"), /owner/);
    }
    expect(await loadEditorData({ teacher: stranger }, id)).toBeNull();
    expect((await loadEditorData({ teacher: viewer }, id))?.project.role).toBe("viewer");
    expect(await p.removeCollaborator(viewer.id, id, viewer.id)).toEqual({ ok: true }); // leaving is fine
    expect(await loadEditorData({ teacher: viewer }, id)).toBeNull();
  });

  it("sharing doesn't reveal whether an address has an account", async () => {
    const t = await designer();
    const id = await project(t.id);
    const plain = await makeTeacher();
    const a = await p.addCollaborator(t.id, id, plain.email, "editor");
    const b = await p.addCollaborator(t.id, id, "nobody@nowhere.test", "editor");
    no(a);
    expect(a).toEqual(b);
  });

  it("copies, archives and restores", async () => {
    const t = await designer();
    const id = await project(t.id);
    const copy = await p.duplicateProject(t.id, id);
    expect(copy.ok).toBe(true);
    await p.setArchived(t.id, id, true);
    no(await p.saveDraft(t.id, id, lab(), 2), /archived/);
    expect((await p.listProjects(t.id)).map((l) => [l.title, l.archived]).sort()).toEqual([["Acid and base (copy)", false], ["Acid and base", true]]);
    await p.setArchived(t.id, id, false);
    expect((await p.saveDraft(t.id, id, lab(), 2)).ok).toBe(true);
  });
});

describe("certification", () => {
  it("one open submission per person, even when two arrive together", async () => {
    const t = await designer();
    const [a, b] = [await project(t.id, lab("First")), await project(t.id, lab("Second"))];
    const r = await Promise.all([submitLab(t.id, a, "certification"), submitLab(t.id, b, "certification")]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    no(await submitLab(t.id, b, "certification"), /already/);
    const [open] = await submissionsFor(await db(), { teacherId: t.id, kind: "certification" });
    no(await withdrawSubmission((await designer()).id, open.id));
    expect(await withdrawSubmission(t.id, open.id)).toEqual({ ok: true });
    expect((await submitLab(t.id, b, "certification")).ok).toBe(true);
    // The database refuses a second open one by itself, too.
    const d = await db();
    const [row] = await d.select().from(s.labSubmissions).where(and(eq(s.labSubmissions.submittedById, t.id), eq(s.labSubmissions.status, "submitted")));
    await expect(d.insert(s.labSubmissions).values({ kind: "certification", projectId: a, versionId: row.versionId, submittedById: t.id })).rejects.toThrow();
  });

  it("the server runs the checks itself: errors stop a submission, warnings go in the report", async () => {
    const t = await designer();
    const id = await project(t.id);
    sim.issues = [ERROR, WARNING];
    expect(await submitLab(t.id, id, "certification")).toMatchObject({ ok: false, error: "Fix 1 problem before you submit.", issues: [ERROR, WARNING] });
    sim.throws = true;
    no(await submitLab(t.id, id, "certification"));
    sim.throws = false;
    sim.issues = [WARNING];
    const sub = await submitted(t.id, id, "certification");
    expect((await submissionDetail(staff.viewer, sub))).toBeNull();
    expect((await submissionDetail(staff.director_curriculum, sub))?.issues).toEqual([WARNING]);
  });

  it("uses the simulation's real checks", async () => {
    const t = await designer(true);
    const bad = lab("No right answer");
    bad.questions = [{ id: "q1", kind: "choice", ask: "Which?", options: [{ text: "Acid", ok: false, why: "" }, { text: "Base", ok: false, why: "" }] }];
    const r = await submitLab(t.id, await project(t.id, bad), "publish");
    expect(r).toMatchObject({ ok: false, issues: expect.arrayContaining([expect.objectContaining({ level: "error", code: "no-right-answer" })]) });
  });

  it("needs a complete review, then a decision by a role that may approve", async () => {
    const t = await designer();
    const sub = await submitted(t.id, await project(t.id), "certification");
    no(await saveReview(staff.viewer, sub, review()), /role/);
    no(await saveReview(staff.head_curriculum, sub, review({ safety: 6 })), /score/);
    no(await saveReview(staff.head_curriculum, sub, { ...review(), feedback: { ...review().feedback, safety: "" } }), /feedback/i);
    no(await decide(staff.admin, sub, { decision: "approve" }), /review first/);
    expect((await reviewQueue(staff.admin)).review.some((q) => q.id === sub)).toBe(true);
    expect(await saveReview(staff.director_curriculum, sub, review())).toEqual({ ok: true });
    expect(await saveReview(staff.director_curriculum, sub, review({ learning: 5 }))).toEqual({ ok: true }); // the same reviewer changes theirs
    expect((await submissionDetail(staff.admin, sub))?.reviews).toHaveLength(1);
    expect((await reviewQueue(staff.admin)).decision.some((q) => q.id === sub)).toBe(true);
    for (const role of ["head_curriculum", "director_curriculum", "viewer"] as const) no(await decide(staff[role], sub, { decision: "approve" }), /Only an Admin/);
    // The designer doesn't see a review before the decision.
    expect((await submissionsFor(await db(), { teacherId: t.id, kind: "certification" }))[0].reviews).toEqual([]);
    expect(await decide(staff.head_production, sub, { decision: "approve" })).toEqual({ ok: true });
    expect((await listDesigners(t.email))[0].certification).toBe("certified");
    expect((await submissionsFor(await db(), { teacherId: t.id, kind: "certification" }))[0]).toMatchObject({ status: "approved", reviews: [{ scores: { learning: 5 } }] });
    no(await saveReview(staff.head_curriculum, sub, review()), /closed/);
    no(await decide(staff.admin, sub, { decision: "reject", note: "Changed my mind" }), /already/);
    no(await submitLab(t.id, await project(t.id), "certification"), /already certified/);
  });

  it("under the bar needs a written reason; changes and rejections need a note", async () => {
    const t = await designer();
    const id = await project(t.id);
    const sub = await submitted(t.id, id, "certification");
    await saveReview(staff.head_curriculum, sub, review({ safety: 3 }));
    no(await decide(staff.admin, sub, { decision: "approve" }), /under the bar/);
    no(await decide(staff.admin, sub, { decision: "changes" }), /note/);
    no(await decide(staff.admin, sub, { decision: "reject", note: " " }), /note/);
    expect(await decide(staff.admin, sub, { decision: "changes", note: "Add an eye wash warning." })).toEqual({ ok: true });
    expect((await submissionsFor(await db(), { projectId: id }))[0]).toMatchObject({ status: "changes_requested", decisionNote: "Add an eye wash warning." });
    const again = await submitted(t.id, id, "certification");
    await saveReview(staff.head_curriculum, again, review({ safety: 3 }));
    expect(await decide(staff.admin, again, { decision: "approve", note: "Fixed with them in a call." })).toEqual({ ok: true });
  });

  it("scoring: averages every review and names what misses", () => {
    const r = (a: number, b: number, c: number, d: number) => ({ accuracy: a, safety: b, learning: c, usability: d });
    expect(scoreSummary([r(4, 4, 3, 3)])).toMatchObject({ overall: 3.5, meets: true });
    expect(scoreSummary([r(5, 5, 5, 2)])).toMatchObject({ meets: false, misses: ["Usability 2, needs 3"] });
    expect(scoreSummary([r(3, 5, 5, 5)]).meets).toBe(false);
    expect(scoreSummary([r(3, 5, 5, 5), r(5, 5, 5, 5)])).toMatchObject({ meets: true, averages: { accuracy: 4 } });
    expect(scoreSummary([]).meets).toBe(false);
  });

  it("nobody reviews or decides on their own lab", async () => {
    const d = await db();
    const t = await designer();
    await d.update(s.teachers).set({ email: "product@curiocrate.test" }).where(eq(s.teachers.id, t.id));
    const sub = await submitted(t.id, await project(t.id), "certification");
    no(await saveReview(staff.product, sub, review()), /own lab/);
    await saveReview(staff.head_curriculum, sub, review());
    no(await decide(staff.product, sub, { decision: "approve" }), /own lab/);
    expect((await decide(staff.admin, sub, { decision: "approve" })).ok).toBe(true);
  });

  it("revoking needs a reason and a role; certifying again needs an earlier reviewed lab", async () => {
    const t = await designer();
    no(await certifyDesigner(staff.admin, t.id, "I know them"), /submit a lab/);
    const sub = await submitted(t.id, await project(t.id), "certification");
    no(await certifyDesigner(staff.admin, t.id, "I know them"), /waiting/);
    await saveReview(staff.head_curriculum, sub, review());
    await decide(staff.admin, sub, { decision: "approve" });
    no(await revokeCertification(staff.head_curriculum, t.id, "Unsafe lab"), /role/);
    no(await revokeCertification(staff.product, t.id, ""), /reason/);
    expect(await revokeCertification(staff.product, t.id, "Unsafe lab")).toEqual({ ok: true });
    expect((await listDesigners(t.email))[0]).toMatchObject({ certification: "revoked", note: "Unsafe lab" });
    expect(await certifyDesigner(staff.product, t.id, "Sorted out")).toEqual({ ok: true });
  });
});

describe("publishing", () => {
  it("uncertified and revoked designers can't submit for publishing", async () => {
    const t = await designer();
    const id = await project(t.id);
    no(await submitLab(t.id, id, "publish"), /certified/);
    const c = await designer(true);
    const cid = await project(c.id);
    await revokeCertification(staff.admin, c.id, "Unsafe lab");
    no(await submitLab(c.id, cid, "publish"), /certified/);
  });

  it("revoking, or turning design off, between submitting and approving blocks approval", async () => {
    const t = await designer(true);
    const sub = await submitted(t.id, await project(t.id, lab("Blocked lab")), "publish");
    await saveReview(staff.head_curriculum, sub, review());
    await setCanDesign(staff.admin, t.id, false);
    no(await decide(staff.admin, sub, { decision: "approve" }), /turned off/);
    await setCanDesign(staff.admin, t.id, true);
    await revokeCertification(staff.admin, t.id, "Unsafe lab");
    no(await decide(staff.admin, sub, { decision: "approve" }), /isn't certified/);
    expect(await getLiveLab("blocked-lab")).toBeNull();
    expect((await decide(staff.admin, sub, { decision: "reject", note: "Certification revoked." })).ok).toBe(true);
  });

  it("approval runs the checks again and needs zero errors", async () => {
    const t = await designer(true);
    const sub = await submitted(t.id, await project(t.id), "publish");
    await saveReview(staff.head_curriculum, sub, review());
    sim.issues = [ERROR];
    no(await decide(staff.admin, sub, { decision: "approve", note: "Do it anyway" }), /chlorine/);
    sim.issues = [WARNING];
    expect((await decide(staff.admin, sub, { decision: "approve" })).ok).toBe(true);
  });

  it("exactly the submitted version goes live, whatever the draft says by then", async () => {
    const t = await designer(true);
    const id = await project(t.id, lab("Frozen lab"));
    const sub = await submitted(t.id, id, "publish");
    await p.saveDraft(t.id, id, { ...lab("Edited later"), summary: "Not reviewed" }, 2);
    expect((await submissionDetail(staff.admin, sub))?.spec.title).toBe("Frozen lab");
    await saveReview(staff.head_curriculum, sub, review());
    const r = await decide(staff.admin, sub, { decision: "approve" });
    expect(r).toEqual({ ok: true, slug: "frozen-lab" });
    expect((await getLiveLab("frozen-lab"))?.spec).toMatchObject({ title: "Frozen lab", summary: "Find the endpoint." });
    const item = await getContent("frozen-lab");
    expect(item).toMatchObject({ type: "lab", labSlug: "frozen-lab", kitId: null, requiredTier: "free", state: "published", ngss: ["HS-PS1-2"], minutes: 30 });
    expect((await listAllContent()).some((c) => c.id === item!.id)).toBe(true);
  });

  it("republishing swaps the version only on approval and keeps the address, switches and library item", async () => {
    const { t, id, slug } = await liveLab("Steady address");
    const before = (await getContent(slug))!;
    await p.saveDraft(t.id, id, lab("New title"), 2);
    const sub = await submitted(t.id, id, "publish");
    no(await submitLab(t.id, id, "publish"), /already waiting/);
    expect((await getLiveLab(slug))?.version).toBe(1);
    await saveReview(staff.head_curriculum, sub, review());
    await decide(staff.admin, sub, { decision: "changes", note: "One more fix." });
    expect((await getLiveLab(slug))?.version).toBe(1);
    const again = await submitted(t.id, id, "publish");
    await saveReview(staff.head_curriculum, again, review());
    expect(await decide(staff.admin, again, { decision: "approve" })).toEqual({ ok: true, slug });
    expect(await getLiveLab(slug)).toMatchObject({ version: 3, spec: { title: "New title" } });
    expect(await getContent(slug)).toMatchObject({ id: before.id, title: "New title" });
  });

  it("addresses never collide with built-in labs, library items or each other", async () => {
    const a = await liveLab("Circuit Sandbox"); // slugifies to a built-in lab's address
    expect(LABS.map((l) => l.slug as string)).not.toContain(a.slug);
    const b = await liveLab("Luminol limit lab"); // a built-in lab's library item
    expect(b.slug).toBe("luminol-limit-lab-2");
    const [c, e] = [await liveLab("Same name"), await liveLab("Same name")];
    expect([c.slug, e.slug]).toEqual(["same-name", "same-name-2"]);
    expect((await liveLab("酸と塩基")).slug).toMatch(/^[a-z0-9-]+$/);
  });

  it("the approver picks who can open it; kit owners only with a kit", async () => {
    const t = await designer(true);
    const sub = await submitted(t.id, await project(t.id, lab("Kit lab")), "publish");
    await saveReview(staff.head_curriculum, sub, review());
    no(await decide(staff.admin, sub, { decision: "approve", tier: "kit_owner" }), /kit/);
    no(await decide(staff.admin, sub, { decision: "approve", tier: "everyone" }), /who can open/);
    const k = await kit("luminol");
    expect((await decide(staff.admin, sub, { decision: "approve", tier: "kit_owner", kitId: k.id })).ok).toBe(true);
    expect(await getContent("kit-lab")).toMatchObject({ kitId: k.id, requiredTier: "kit_owner" });
  });

  it("deleting the designer's account keeps the published lab working", async () => {
    const { t, slug } = await liveLab("Outlives its designer");
    await (await db()).delete(s.teachers).where(eq(s.teachers.id, t.id));
    expect((await getLiveLab(slug))?.spec.title).toBe("Outlives its designer");
  });
});

describe("in a class", () => {
  it("opens for a student whose class has it on, not for others; unpublishing hides it and keeps progress", async () => {
    const { slug } = await liveLab("Class lab");
    const item = (await getContent(slug))!;
    const teacher = await makeTeacher();
    const [on, off] = [await createClass(teacher.id, teacher.orgId!, "On"), await createClass(teacher.id, teacher.orgId!, "Off")];
    await setAssigned(on.id, item.id, true);
    const [a, b] = [await joinOrFail(on.classCode), await joinOrFail(off.classCode)];
    const { POST } = await import("@/app/api/labs/[slug]/runs/route");
    const post = (body: unknown) => POST(new NextRequest(`http://localhost:3000/api/labs/${slug}/runs`, { method: "POST", body: JSON.stringify(body), headers: { origin: "http://localhost:3000", host: "localhost:3000" } }), { params: Promise.resolve({ slug }) });
    const result = { steps: 99, asked: 2, correct: 7, answers: { q1: 0, q2: 7.1234567, evil: "<script>" }, name: "Maya" };

    expect((await gateContent(slug)).ok).toBe(false); // signed out
    expect((await post(result)).status).toBe(401);
    sim.cookie = b.token;
    expect(await gateContent(slug)).toMatchObject({ ok: false, status: 403, reason: "not_assigned" });
    expect((await post(result)).status).toBe(403);
    sim.cookie = a.token;
    expect((await gateContent(slug)).ok).toBe(true);
    expect((await post(result)).status).toBe(200);

    const d = await db();
    const runs = await d.select().from(s.labRuns).where(eq(s.labRuns.labSlug, slug));
    expect(runs.map((r) => [r.studentSessionId, r.data])).toEqual([[a.session.id, { steps: 1, asked: 2, correct: 2, q1: "A", q2: 7.12346 }]]);
    expect((await progressFor(a.session.id)).get(item.id)).toBe("done");
    expect((await labTitles([slug, "luminol-limit"])).get(slug)).toBe("Class lab");

    const [pub] = await d.select().from(s.labPublications).where(eq(s.labPublications.slug, slug));
    no(await unpublish(staff.head_curriculum, pub.id, "Wrong"), /role/);
    no(await unpublish(staff.product, pub.id, ""), /reason/);
    expect((await unpublish(staff.product, pub.id, "Wrong indicator colour")).ok).toBe(true);
    expect(await getLiveLab(slug)).toBeNull();
    expect(await getContent(slug)).toBeNull();
    expect((await listAllContent()).some((c) => c.id === item.id)).toBe(false);
    expect((await assignments(on.id)).length).toBe(0);
    expect((await gateContent(slug)).ok).toBe(false);
    expect((await post(result)).status).toBe(400);
    expect((await progressFor(a.session.id)).get(item.id)).toBe("done");
    // Even if someone marks the library item published again, the lab stays hidden.
    await d.update(s.contentItems).set({ state: "published" }).where(eq(s.contentItems.id, item.id));
    expect(await getContent(slug)).toBeNull();
  });

  it("Studio's lesson tools can't publish, unpublish or delete a Playground lab around Labs", async () => {
    const { slug } = await liveLab("Guarded lab");
    const item = (await getContent(slug))!;
    no(await moveLesson(staff.head_curriculum, item.id, "draft"), /in Labs/);
    no(await trashContent(staff.admin, item.id), /in Labs/);
    expect(await getContent(slug)).not.toBeNull();
  });

  it("clamps results from the frame", () => {
    const l = lab();
    expect(clampRun(l, { steps: -4, asked: 1e9, correct: Infinity, answers: { q1: 9, q2: NaN } })).toEqual({ steps: 0, asked: 2, correct: 0 });
    expect(clampRun(l, { steps: 1.9, asked: 1, correct: 2, answers: { q1: 1, q2: 1e99, __proto__: 3 } })).toEqual({ steps: 1, asked: 1, correct: 1, q1: "B", q2: 1e12 });
    expect(clampRun(l, { answers: { q1: "text", q2: true } })).toEqual({ steps: 0, asked: 0, correct: 0, q2: "right" });
    for (const junk of [null, "x", 4, [], { answers: "no" }]) expect(clampRun(l, junk)).toEqual({ steps: 0, asked: 0, correct: 0 });
    expect(clampRun({ mode: "code", steps: [], questions: [] }, { steps: 12, asked: 400, correct: 3 })).toEqual({ steps: 12, asked: 50, correct: 3 });
  });
});

describe("records", () => {
  it("every decision is in the audit log with who did it, and staff are told", async () => {
    const { sub } = await liveLab("Audited lab");
    const d = await db();
    const log = await d.select().from(s.auditLog).where(eq(s.auditLog.targetId, sub));
    expect(log.map((r) => r.action).sort()).toEqual(["labs.approved", "labs.reviewed", "labs.submitted"]);
    expect(log.find((r) => r.action === "labs.approved")).toMatchObject({ actorAdminId: staff.product.adminId, details: { slug: "audited-lab", version: 1 } });
    const told = await d.select({ role: s.adminUsers.role, kind: s.notifications.kind }).from(s.notifications).innerJoin(s.adminUsers, eq(s.adminUsers.id, s.notifications.recipientId)).where(eq(s.notifications.link, `/admin/labs/${sub}`));
    expect(told.some((r) => r.role === "viewer")).toBe(false);
    expect(told.filter((r) => r.kind === "approval" && !can(r.role as StudioRole, "labs_approve"))).toEqual([]);
    expect(told.some((r) => r.role === "director_curriculum" && r.kind === "review")).toBe(true);
  });

  it("migration 0024 only adds: new lab_ tables, their keys and indexes", async () => {
    const sqlText = fs.readFileSync(path.join(process.cwd(), "drizzle", "0024_lab_playground.sql"), "utf8").replace(/^--.*\r?\n/gm, "");
    const statements = sqlText.split("--> statement-breakpoint").map((x) => x.trim()).filter(Boolean);
    for (const st of statements) expect(st).toMatch(/^(CREATE TABLE IF NOT EXISTS "lab_|CREATE (UNIQUE )?INDEX IF NOT EXISTS "lab_\w+" ON "lab_|DO \$\$ BEGIN ALTER TABLE "lab_\w+" ADD CONSTRAINT "lab_)/);
    expect(sqlText).not.toMatch(/\b(DROP|RENAME|TRUNCATE|DELETE FROM|UPDATE "|ALTER COLUMN|ALTER TYPE|CREATE TYPE)\b/i);
    const d = await db();
    const made = await d.execute(sql`select count(*)::int as n from information_schema.tables where table_name like 'lab\\_%' and table_name <> 'lab_runs'`);
    expect((made as unknown as { rows: { n: number }[] }).rows[0].n).toBe(8);
  });
});
