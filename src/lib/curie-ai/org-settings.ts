import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, curieAiOrgSettings, organizations } from "@/db/schema";

/*
 * A school or district turning every Curie.AI feature off (docs/curie-ai/plan.pdf: "Districts can turn off all AI
 * features for their schools"). Only the organisation's own admin (a teacher with is_org_admin) changes it, and only
 * for their own organisation: a school admin for their school, a district admin for their district. A district's
 * row covers all its schools (gateway.orgAiEnabled), so a school can't turn AI back on under a district that has it
 * off. No row means on.
 */

/** The parts of the signed-in teacher this needs (TeacherViewer from getViewer() fits). */
export type OrgAdminViewer = {
  teacher: { id: string; email: string; isOrgAdmin: boolean };
  org: { id: string; name: string; type: string; parentId: string | null } | null;
};

export type OrgAiState = {
  orgId: string;
  orgName: string;
  scope: "school" | "district";
  /** This organisation's own setting. */
  aiEnabled: boolean;
  /** The parent district has turned AI off (only for schools). */
  districtOff: boolean;
  /** What the gateway enforces: own setting AND the district's. */
  effective: boolean;
  /** The viewer may change aiEnabled. */
  canChange: boolean;
  updatedAt: string | null;
};

export async function orgAiState(v: OrgAdminViewer): Promise<OrgAiState | null> {
  if (!v.org) return null;
  const d = await db();
  const parentId = v.org.type === "district" ? null : v.org.parentId;
  const rows = await d
    .select()
    .from(curieAiOrgSettings)
    .where(inArray(curieAiOrgSettings.orgId, [v.org.id, ...(parentId ? [parentId] : [])]));
  const own = rows.find((r) => r.orgId === v.org!.id);
  const parent = parentId ? rows.find((r) => r.orgId === parentId) : undefined;
  const aiEnabled = own?.aiEnabled ?? true;
  const districtOff = parent ? !parent.aiEnabled : false;
  return {
    orgId: v.org.id,
    orgName: v.org.name,
    scope: v.org.type === "district" ? "district" : "school",
    aiEnabled,
    districtOff,
    effective: aiEnabled && !districtOff,
    canChange: v.teacher.isOrgAdmin,
    updatedAt: own?.updatedAt.toISOString() ?? null,
  };
}

export type SetOrgAiResult = { ok: true; state: OrgAiState } | { ok: false; error: "no_org" | "not_admin" };

/** Turns Curie.AI on or off for the viewer's own school or district. Audit-logged. */
export async function setOrgAi(v: OrgAdminViewer, enabled: boolean): Promise<SetOrgAiResult> {
  if (!v.org) return { ok: false, error: "no_org" };
  if (!v.teacher.isOrgAdmin) return { ok: false, error: "not_admin" };
  const d = await db();
  // The org must still exist (the session's copy could be stale).
  const [org] = await d.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, v.org.id));
  if (!org) return { ok: false, error: "no_org" };
  const now = new Date();
  const by = `t:${v.teacher.id}`;
  await d
    .insert(curieAiOrgSettings)
    .values({ orgId: org.id, aiEnabled: enabled, updatedBy: by, updatedAt: now })
    .onConflictDoUpdate({ target: curieAiOrgSettings.orgId, set: { aiEnabled: enabled, updatedBy: by, updatedAt: now } });
  await d.insert(auditLog).values({ actorTeacherId: v.teacher.id, actorEmail: v.teacher.email, action: enabled ? "curie_ai.org_on" : "curie_ai.org_off", targetType: "organization", targetId: org.id, orgId: org.id, details: { scope: v.org.type === "district" ? "district" : "school" } });
  return { ok: true, state: (await orgAiState(v))! };
}
