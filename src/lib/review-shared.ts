// Curriculum development (Phase 4): the lesson editor's sections and the review workflow. No database here, so the
// Studio pages and tests share it.

import type { Block } from "@/db/schema";
import { tierOf, type StudioRole } from "./auth/roles";

export const LESSON_STATES = ["draft", "review", "approved", "published"] as const;
export type LessonState = (typeof LESSON_STATES)[number];
export const asLessonState = (v: unknown): LessonState => (LESSON_STATES.includes(v as LessonState) ? (v as LessonState) : "published");
export const STATE_LABEL: Record<LessonState, string> = { draft: "Draft", review: "In review", approved: "Approved", published: "Published" };

/** The lesson editor's structured sections, in order. `extra` is free text after them (the old lesson text). */
export const SECTIONS = [
  ["objectives", "Objectives", "One per line: what students will be able to do."],
  ["materials", "Materials", "One per line."],
  ["procedure", "Procedure", "One step per line."],
  ["assessment", "Assessment", "Questions, rubric or exit ticket. One per line."],
  ["teacherNotes", "Teacher notes", "Only teachers see these (never students)."],
] as const;
export type SectionKey = (typeof SECTIONS)[number][0] | "extra";
export type Sections = Partial<Record<SectionKey, string>>;

const lines = (t: string | undefined) =>
  (t ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);

/**
 * Turns the sections into the lesson body teachers see, using the site's existing lesson blocks (so the teacher page
 * and the preview render them the same way). Teacher notes become a "teacher" callout, which student views drop.
 */
export function compileSections(s: Sections, parseExtra: (text: string) => Block[]): Block[] {
  const out: Block[] = [];
  const obj = lines(s.objectives);
  if (obj.length) out.push({ type: "h", text: "Objectives" }, { type: "list", items: obj });
  const mats = lines(s.materials);
  if (mats.length) out.push({ type: "materials", items: mats });
  const steps = lines(s.procedure);
  if (steps.length) out.push({ type: "h", text: "Procedure" }, { type: "steps", items: steps });
  const assess = lines(s.assessment);
  if (assess.length) out.push({ type: "h", text: "Assessment" }, { type: "list", items: assess });
  const notes = (s.teacherNotes ?? "").trim();
  if (notes) out.push({ type: "callout", tone: "teacher", title: "Teacher notes", text: notes });
  if ((s.extra ?? "").trim()) out.push(...parseExtra(s.extra!));
  return out;
}

export const cleanSections = (raw: Record<string, unknown>): Sections =>
  Object.fromEntries(
    [...SECTIONS.map(([k]) => k), "extra" as const]
      .map((k) => [k, String(raw[k] ?? "").slice(0, 20000)] as const)
      .filter(([, v]) => v.trim()),
  );

/** Staff (heads) and Admins review, approve and publish. */
export const isReviewer = (role: StudioRole) => {
  const t = tierOf(role);
  return t === "admin" || t === "staff";
};

/** The moves each state allows. `self` = the person who sent it for review. */
export function allowedMoves(state: LessonState, role: StudioRole, self: boolean): LessonState[] {
  if (role === "viewer") return [];
  const reviewer = isReviewer(role);
  switch (state) {
    case "draft":
      return ["review"];
    case "review":
      return reviewer ? (self ? ["draft"] : ["approved", "draft"]) : self ? ["draft"] : [];
    case "approved":
      return reviewer ? ["published", "draft"] : [];
    case "published":
      return reviewer ? ["draft"] : [];
  }
}

export const MOVE_LABEL: Record<string, string> = {
  "draft>review": "Send for review",
  "review>approved": "Approve",
  "review>draft": "Request changes",
  "approved>published": "Publish to teachers",
  "approved>draft": "Back to draft",
  "published>draft": "Unpublish",
};
