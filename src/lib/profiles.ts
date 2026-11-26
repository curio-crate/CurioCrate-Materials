import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { teacherProfiles } from "@/db/schema";

/** The roles the sign-up page offers, and the kind of organization each one belongs to. */
export const ROLES = [
  { id: "teacher", label: "Teacher", kind: "school" },
  { id: "principal", label: "Principal or school leader", kind: "school" },
  { id: "district", label: "District staff or board member", kind: "district" },
  { id: "afterschool", label: "After-school program", kind: "afterschool" },
  { id: "other", label: "Other organization", kind: "other" },
] as const;
export type RoleId = (typeof ROLES)[number]["id"];
export const isRole = (v: string): v is RoleId => ROLES.some((r) => r.id === v);

export async function getProfile(teacherId: string) {
  const d = await db();
  const [row] = await d.select().from(teacherProfiles).where(eq(teacherProfiles.teacherId, teacherId));
  return row ?? null;
}

export async function saveProfile(teacherId: string, role: RoleId, orgName: string | null) {
  const r = ROLES.find((x) => x.id === role)!;
  const name = r.kind === "afterschool" || r.kind === "other" ? orgName?.trim().slice(0, 160) || null : null;
  const d = await db();
  await d
    .insert(teacherProfiles)
    .values({ teacherId, role, orgKind: r.kind, orgName: name })
    .onConflictDoUpdate({ target: teacherProfiles.teacherId, set: { role, orgKind: r.kind, orgName: name, updatedAt: new Date() } });
}
