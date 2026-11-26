"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/viewer";
import { addSchoolToProgram } from "@/lib/pilot";

export async function addSchoolAction(form: FormData) {
  const a = await requireAdmin("schools");
  const row = await addSchoolToProgram({ adminId: a.adminId, email: a.email }, String(form.get("program") ?? ""), String(form.get("org") ?? ""));
  redirect(row ? `/admin/pilot?ok=${encodeURIComponent("School added to the pilot.")}` : `/admin/pilot?err=${encodeURIComponent("That school is already in the pilot.")}`);
}
