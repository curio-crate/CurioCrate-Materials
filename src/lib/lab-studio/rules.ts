// Lab Playground rules shared by the server, the designer pages and Studio. No database here.
import type { LabSpec } from "./spec";

export const CRITERIA = ["accuracy", "safety", "learning", "usability"] as const;
export type Criterion = (typeof CRITERIA)[number];
export const CRITERION: Record<Criterion, { label: string; ask: string }> = {
  accuracy: { label: "Scientific accuracy", ask: "Are the chemistry, quantities and results right, and are the model's limits stated?" },
  safety: { label: "Safety", ask: "Are hazards, PPE and warnings right for the grade? Would you let a class do this?" },
  learning: { label: "Learning value", ask: "Do the steps and questions build the idea and match the standards listed?" },
  usability: { label: "Usability", ask: "Can a student finish it alone, on a small screen, without getting stuck?" },
};
export type Scores = Record<Criterion, number>;
export type Feedback = Record<Criterion | "overall", string>;

export const KINDS = ["certification", "publish"] as const;
export type SubmissionKind = (typeof KINDS)[number];
export const KIND_LABEL: Record<SubmissionKind, string> = { certification: "Certification", publish: "Publishing" };

export type SubmissionStatus = "submitted" | "changes_requested" | "approved" | "rejected" | "withdrawn";
export const STATUS_LABEL: Record<SubmissionStatus, string> = {
  submitted: "In review",
  changes_requested: "Changes requested",
  approved: "Approved",
  rejected: "Not approved",
  withdrawn: "Withdrawn",
};

export const RECOMMENDATIONS = ["approve", "changes", "reject"] as const;
export type Recommendation = (typeof RECOMMENDATIONS)[number];
export const RECOMMENDATION_LABEL: Record<Recommendation, string> = { approve: "Approve it", changes: "Ask for changes", reject: "Don't approve it" };

export type Certification = "none" | "certified" | "revoked";
export type ProjectRole = "owner" | "editor" | "commenter" | "viewer";
export type CollaboratorRole = Exclude<ProjectRole, "owner">;
export const COLLABORATOR_ROLES: readonly CollaboratorRole[] = ["editor", "commenter", "viewer"];

/** What a lab needs to be approved without a written reason, averaged over every review. */
export const BAR = { average: 3.5, floor: 3, strict: 4, strictOn: ["accuracy", "safety"] as readonly Criterion[] };
export const BAR_TEXT = `An average of ${BAR.average} or more, nothing under ${BAR.floor}, and at least ${BAR.strict} for scientific accuracy and safety.`;

const round = (n: number) => Math.round(n * 100) / 100;

/** The averages over all reviews, and which parts of the bar they miss. */
export function scoreSummary(reviews: Scores[]) {
  if (!reviews.length) return { n: 0, averages: null, overall: null, meets: false, misses: ["No review yet"] };
  const averages = Object.fromEntries(CRITERIA.map((c) => [c, round(reviews.reduce((s, r) => s + r[c], 0) / reviews.length)])) as Scores;
  const overall = round(CRITERIA.reduce((s, c) => s + averages[c], 0) / CRITERIA.length);
  const misses: string[] = [];
  if (overall < BAR.average) misses.push(`Average ${overall}, needs ${BAR.average}`);
  for (const c of CRITERIA) {
    const min = BAR.strictOn.includes(c) ? BAR.strict : BAR.floor;
    if (averages[c] < min) misses.push(`${CRITERION[c].label} ${averages[c]}, needs ${min}`);
  }
  return { n: reviews.length, averages, overall, meets: !misses.length, misses };
}

export const LIMITS_PER = { projects: 200, versions: 200, collaborators: 20, comments: 500 };

/**
 * What a finished lab may store about a run. The numbers come from the sandboxed frame, so nothing is trusted: counts
 * are held inside what the lab really has, answers are kept only for its own questions, and never as text.
 */
export function clampRun(spec: Pick<LabSpec, "mode" | "steps" | "questions">, raw: unknown): Record<string, number | string> {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const count = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0);
  // A lab written in code doesn't always declare its steps or questions, so those counts only get a ceiling.
  const code = spec.mode === "code";
  const steps = count(r.steps, code && !spec.steps.length ? 100 : spec.steps.length);
  const asked = count(r.asked, code && !spec.questions.length ? 50 : spec.questions.length);
  const out: Record<string, number | string> = { steps, asked, correct: count(r.correct, asked) };
  const answers = (r.answers && typeof r.answers === "object" ? r.answers : {}) as Record<string, unknown>;
  spec.questions.forEach((q, i) => {
    const a = Object.hasOwn(answers, q.id) ? answers[q.id] : undefined;
    if (typeof a === "boolean") out[`q${i + 1}`] = a ? "right" : "wrong";
    else if (typeof a !== "number" || !Number.isFinite(a)) return;
    else if (q.kind === "choice") {
      if (Number.isInteger(a) && q.options[a]) out[`q${i + 1}`] = String.fromCharCode(65 + a);
    } else out[`q${i + 1}`] = Number(Math.max(-1e12, Math.min(1e12, a)).toPrecision(6));
  });
  return out;
}
