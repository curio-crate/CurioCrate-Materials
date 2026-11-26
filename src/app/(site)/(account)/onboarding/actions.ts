"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/ui/FormMessage";
import { safeNext } from "@/lib/auth/flow";
import { getViewer } from "@/lib/auth/viewer";
import { isRole, saveProfile } from "@/lib/profiles";
import { acceptTeacherTerms, createSchoolForTeacher, joinSchoolWithCode } from "@/lib/teachers";

const TERMS_ERROR = { error: "Please agree to the Terms of Use and Privacy Policy." };

export async function createSchoolAction(_: FormState, form: FormData): Promise<FormState> {
  const v = await getViewer();
  if (!v) redirect("/signin");
  const name = String(form.get("name") ?? "").trim();
  if (name.length < 3) return { error: "Enter your school's full name." };
  if (form.get("agree") !== "on") return TERMS_ERROR;
  await createSchoolForTeacher(v.teacher.id, {
    name,
    city: String(form.get("city") ?? ""),
    state: String(form.get("state") ?? ""),
    claimDomain: form.get("claimDomain") === "on",
  });
  await acceptTeacherTerms(v.teacher.id);
  revalidatePath("/", "layout"); // the header (in the layout) now knows the teacher has a school
  redirect(safeNext(String(form.get("next") ?? "")));
}

export async function joinSchoolAction(_: FormState, form: FormData): Promise<FormState> {
  const v = await getViewer();
  if (!v) redirect("/signin");
  if (form.get("agree") !== "on") return TERMS_ERROR;
  const r = await joinSchoolWithCode(v.teacher.id, String(form.get("code") ?? ""));
  if (!r.ok) return { error: r.error };
  await acceptTeacherTerms(v.teacher.id);
  revalidatePath("/", "layout"); // the header (in the layout) now knows the teacher has a school
  redirect(safeNext(String(form.get("next") ?? "")));
}

/** Step 1 of sign-up: who you are. Then the page moves on to your school, district or program. */
export async function saveProfileAction(_: FormState, form: FormData): Promise<FormState> {
  const v = await getViewer();
  if (!v) redirect("/signin");
  const role = String(form.get("role") ?? "");
  if (!isRole(role)) return { error: "Choose what describes you best." };
  const orgName = String(form.get("orgName") ?? "");
  if ((role === "afterschool" || role === "other") && orgName.trim().length < 2) return { error: "Type the name of your program or organization." };
  await saveProfile(v.teacher.id, role, orgName);
  redirect(`/onboarding?next=${encodeURIComponent(safeNext(String(form.get("next") ?? "")))}`);
}
