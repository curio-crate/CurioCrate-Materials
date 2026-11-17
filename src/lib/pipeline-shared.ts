// Kit development pipeline: stages and gate rules. Shared by the server and the Studio pages (no database here).
//
// A kit moves forward one stage at a time through a gate. The gate at the end of a stage needs one approval:
// Staff (the heads) or an Admin approve every gate except the final one (Production-ready -> Launched), which only an
// Admin can approve. Moving back is always allowed for whoever may move the kit, and voids the approvals of the stages
// it re-enters.

import { can, tierOf, type StudioRole } from "./auth/roles";

export const STAGES = ["idea", "spec", "prototype", "pilot", "production_ready", "launched"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABEL: Record<Stage, string> = {
  idea: "Idea",
  spec: "Spec",
  prototype: "Prototype",
  pilot: "Pilot",
  production_ready: "Production-ready",
  launched: "Launched",
};

export const asStage = (v: unknown): Stage => (STAGES.includes(v as Stage) ? (v as Stage) : "idea");
export const stageIndex = (s: Stage) => STAGES.indexOf(s);
export const nextStage = (s: Stage): Stage | null => STAGES[stageIndex(s) + 1] ?? null;

/** The gate at the end of this stage is the final one (into Launched). */
export const isFinalGate = (s: Stage) => nextStage(s) === "launched";

/** Who can approve the gate at the end of `stage`: Admin for the final gate; Staff or Admin otherwise. */
export function canApproveGate(role: StudioRole, stage: Stage) {
  if (!nextStage(stage)) return false;
  if (isFinalGate(stage)) return role === "admin";
  const t = tierOf(role);
  return t === "admin" || t === "staff";
}

/** Who moves a kit between stages: Production (the "kits" permission) and Admins, or the current stage's owner. */
export const canMoveKit = (role: StudioRole, isStageOwner: boolean) => role !== "viewer" && (can(role, "kits") || isStageOwner);

/** The kit's spec, in this order. */
export const SPEC_SECTIONS = [
  ["overview", "Overview", "What the kit is and who it is for."],
  ["goals", "Learning goals", "What students should be able to do afterwards."],
  ["requirements", "Requirements", "Must-haves: parts, durability, cost target, classroom constraints."],
  ["safety", "Safety", "Hazards, age limits, required warnings and testing."],
  ["packaging", "Packaging", "Box, inserts, labels, what ships per classroom."],
  ["notes", "Open questions", "Anything still to decide."],
] as const;
export type SpecKey = (typeof SPEC_SECTIONS)[number][0];
