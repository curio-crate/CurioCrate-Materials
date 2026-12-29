import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, eq, isNull, notInArray } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, entitlements, organizations, programSchools, programs, skus, teachers } from "@/db/schema";
import { acceptTeacherTerms } from "./teachers";
import { track } from "./events";

/** Random, unguessable, easy to read aloud: no 0/O/1/I. */
export function inviteCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(randomBytes(10), (b) => A[b % A.length]).join("");
}

export async function listPrograms() {
  const d = await db();
  const rows = await d.select().from(programs).orderBy(asc(programs.startsAt));
  const schools = await d.select({ ps: programSchools, org: organizations }).from(programSchools).innerJoin(organizations, eq(programSchools.orgId, organizations.id));
  return rows.map((p) => ({ program: p, schools: schools.filter((s) => s.ps.programId === p.id) }));
}

export async function schoolsNotIn(programId: string) {
  const d = await db();
  const inIt = (await d.select({ id: programSchools.orgId }).from(programSchools).where(eq(programSchools.programId, programId))).map((r) => r.id);
  return d.select({ id: organizations.id, name: organizations.name }).from(organizations).where(and(eq(organizations.type, "school"), inIt.length ? notInArray(organizations.id, inIt) : undefined)).orderBy(asc(organizations.name));
}

export async function addSchoolToProgram(admin: { adminId: string | null; email: string }, programId: string, orgId: string) {
  const d = await db();
  const [p] = await d.select().from(programs).where(eq(programs.id, programId));
  if (!p) throw new Error("Unknown program.");
  const [row] = await d.insert(programSchools).values({ programId, orgId, inviteCode: inviteCode(), freeUnits: p.freePerSchool }).onConflictDoNothing().returning();
  if (!row) return null;
  // The school owns the kit from day one (no codes to type) and gets the program's plan until it ends.
  const [sku] = await d.select().from(skus).where(eq(skus.id, p.skuId));
  const grants = [];
  if (sku?.kitId) grants.push({ orgId, teacherId: null, kind: "kit" as const, kitId: sku.kitId, source: "program", sourceRef: `program:${p.id}:${orgId}:kit`, endsAt: null });
  if (p.planGrant) grants.push({ orgId, teacherId: null, kind: "subscription" as const, plan: p.planGrant, source: "program", sourceRef: `program:${p.id}:${orgId}:plan`, endsAt: p.planUntil ?? p.endsAt });
  if (grants.length) await d.insert(entitlements).values(grants).onConflictDoNothing();
  await track("school_license_added", { orgId }, { source: "program", program: p.key });
  await d.insert(auditLog).values({ actorAdminId: admin.adminId, actorEmail: admin.email, action: "program.add_school", targetType: "program", targetId: programId, orgId, details: { program: p.key } });
  return row;
}

/** The pilot a school is in (if any), with its counts. */
export async function pilotForOrg(orgId: string) {
  const d = await db();
  const [row] = await d.select({ program: programs, school: programSchools }).from(programSchools).innerJoin(programs, eq(programSchools.programId, programs.id)).where(eq(programSchools.orgId, orgId));
  return row ?? null;
}

export async function schoolByInvite(code: string) {
  const d = await db();
  const [row] = await d
    .select({ program: programs, school: programSchools, org: organizations })
    .from(programSchools)
    .innerJoin(programs, eq(programSchools.programId, programs.id))
    .innerJoin(organizations, eq(programSchools.orgId, organizations.id))
    .where(eq(programSchools.inviteCode, code.trim().toUpperCase()));
  return row ?? null;
}

/** Pilot schools a teacher can pick from, because their email is on a pilot district's domain. */
export async function pilotSchoolsForEmail(email: string) {
  const domain = email.split("@")[1]?.toLowerCase();
  if (!domain) return [];
  const d = await db();
  return d
    .select({ code: programSchools.inviteCode, name: organizations.name, program: programs.name })
    .from(programSchools)
    .innerJoin(programs, eq(programSchools.programId, programs.id))
    .innerJoin(organizations, eq(programSchools.orgId, organizations.id))
    .where(eq(programs.emailDomain, domain))
    .orderBy(asc(organizations.name));
}

/**
 * Joins a teacher to a pilot school through its invite (link, or picked by district domain). The invite is the
 * proof, so membership is active straight away. Teachers already at another school are refused, not moved.
 */
export async function joinViaInvite(teacherId: string, code: string) {
  const hit = await schoolByInvite(code);
  if (!hit) return { ok: false as const, error: "That invite link isn't valid." };
  const d = await db();
  const [t] = await d.select().from(teachers).where(eq(teachers.id, teacherId));
  if (!t) return { ok: false as const, error: "Sign in first." };
  if (t.orgId && t.orgId !== hit.org.id) return { ok: false as const, error: "Your account already belongs to another school. Ask us to move it." };
  if (!t.orgId) await d.update(teachers).set({ orgId: hit.org.id, membership: "active" }).where(and(eq(teachers.id, teacherId), isNull(teachers.orgId)));
  await acceptTeacherTerms(teacherId);
  await track("pilot_invite_accepted", { teacherId, orgId: hit.org.id }, { program: hit.program.key });
  await d.insert(auditLog).values({ actorTeacherId: teacherId, actorEmail: t.email, action: "pilot_invite_accepted", targetType: "program", targetId: hit.program.id, orgId: hit.org.id, details: { code: hit.school.inviteCode } });
  return { ok: true as const, org: hit.org, program: hit.program };
}

export async function setProgramDomain(admin: { adminId: string | null; email: string }, programId: string, domain: string) {
  const clean = domain.trim().toLowerCase().replace(/^@/, "") || null;
  const d = await db();
  await d.update(programs).set({ emailDomain: clean }).where(eq(programs.id, programId));
  await d.insert(auditLog).values({ actorAdminId: admin.adminId, actorEmail: admin.email, action: "program.set_domain", targetType: "program", targetId: programId, details: { domain: clean } });
}
