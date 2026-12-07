import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { teacherProfiles } from "@/db/schema";
import { getCompanyAdmin } from "@/lib/auth/admin";
import { getViewer } from "@/lib/auth/viewer";
import { currentStudent } from "@/lib/classes";
import { hmac } from "@/lib/crypto";
import { currentLearner } from "@/lib/students";
import type { Actor } from "./policy";

/** Profile roles that run a school or district rather than teach a class (sign-up step 1). */
const NON_TEACHING = new Set(["principal", "district"]);

/**
 * The account type behind this request, read from the session cookies only. Order: an adult (teacher) session,
 * then a Studio session, then a class-code session, then a 13+ student account, then a guest.
 */
export async function currentActor(): Promise<Actor> {
  const v = await getViewer();
  if (v) {
    const d = await db();
    const [profile] = await d.select({ role: teacherProfiles.role }).from(teacherProfiles).where(eq(teacherProfiles.teacherId, v.teacher.id));
    const isOrgAdmin = v.teacher.isOrgAdmin || v.isDistrictAdmin;
    const type = isOrgAdmin && profile && NON_TEACHING.has(profile.role) ? "school_admin" : "teacher";
    return { type, key: `t:${v.teacher.id}`, orgId: v.org?.id ?? null, teacherId: v.teacher.id, isOrgAdmin };
  }
  const admin = await getCompanyAdmin();
  if (admin) return { type: "staff", key: `s:${admin.id}`, orgId: null, staffId: admin.id };
  const st = await currentStudent();
  if (st) return { type: "student", key: `l:${hmac(`curie-session:${st.s.id}`)}`, orgId: st.c.orgId, classId: st.c.id, sessionId: st.s.id };
  const learner = await currentLearner();
  if (learner) return { type: "student", key: `l:${hmac(`curie-account:${learner.id}`)}`, orgId: null };
  return { type: "guest", key: "guest", orgId: null };
}

/**
 * The anonymous id a model may see for a learner (plan: "an anonymous student ID, never a name, email or school").
 * Stable per class session, unlinkable without SESSION_SECRET.
 */
export function anonymousId(a: Actor) {
  return `anon-${hmac(`curie-anon:${a.key}`).slice(0, 12)}`;
}
