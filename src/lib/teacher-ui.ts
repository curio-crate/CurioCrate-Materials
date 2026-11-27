import "server-only";
import { cookies } from "next/headers";
import type { TeacherViewer } from "./auth/viewer";
import { pilotForOrg } from "./pilot";

/*
 * teacher_v2: the simple teacher side (Teach · Orders · Curie). TEACHER_V2 = all (default) | pilot | off.
 * For two weeks after launch a teacher can switch back with "Use the old view" (cookie cc_ui=old); after
 * TEACHER_V2_OLD_UNTIL the old view is gone and the link disappears.
 */
export const OLD_VIEW_COOKIE = "cc_ui";
/** The class a teacher last opened on Teach (set in the browser by RememberClass). */
export const LAST_CLASS_COOKIE = "cc_last_class";
export const OLD_VIEW_UNTIL = process.env.TEACHER_V2_OLD_UNTIL?.trim() || "2026-12-11";
export const oldViewOffered = (now = new Date()) => now.toISOString().slice(0, 10) < OLD_VIEW_UNTIL;

export async function teacherV2(v: TeacherViewer | null) {
  if (!v) return false;
  const mode = (process.env.TEACHER_V2 ?? "all").trim().toLowerCase();
  if (mode === "off") return false;
  const jar = await cookies();
  if (oldViewOffered() && jar.get(OLD_VIEW_COOKIE)?.value === "old") return false;
  if (mode === "pilot") return !!(v.org && (await pilotForOrg(v.org.id)));
  return true;
}
