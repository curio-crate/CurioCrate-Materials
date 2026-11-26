import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, notInArray, asc } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, organizations, programSchools, programs } from "@/db/schema";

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

export async function addSchoolToProgram(admin: { adminId: string; email: string }, programId: string, orgId: string) {
  const d = await db();
  const [p] = await d.select().from(programs).where(eq(programs.id, programId));
  if (!p) throw new Error("Unknown program.");
  const [row] = await d.insert(programSchools).values({ programId, orgId, inviteCode: inviteCode(), freeUnits: p.freePerSchool }).onConflictDoNothing().returning();
  if (row) await d.insert(auditLog).values({ actorAdminId: admin.adminId, actorEmail: admin.email, action: "program.add_school", targetType: "program", targetId: programId, orgId, details: { program: p.key } });
  return row ?? null;
}
