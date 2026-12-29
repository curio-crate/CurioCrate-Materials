"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireTeacher } from "@/lib/auth/viewer";
import { joinViaInvite } from "@/lib/pilot";

export async function joinPilotAction(form: FormData) {
  const code = String(form.get("code") ?? "");
  const v = await requireTeacher(`/pilot/${code}`);
  if (form.get("agree") !== "on") redirect(`/pilot/${code}?error=${encodeURIComponent("Please agree to the Terms of Use and Privacy Policy.")}`);
  const r = await joinViaInvite(v.teacher.id, code);
  if (!r.ok) redirect(`/pilot/${code}?error=${encodeURIComponent(r.error)}`);
  revalidatePath("/", "layout");
  redirect("/dashboard?pilot=1");
}
