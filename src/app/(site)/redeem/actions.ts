"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth/viewer";
import { addKitToMyClasses, addKitToSchool, redeemCode, type RedeemResult } from "@/lib/redeem";
import { allow } from "@/lib/rate-limit";

export type RedeemState = (RedeemResult & { code: string }) | null;

export async function redeemAction(_: RedeemState, form: FormData): Promise<RedeemState> {
  const code = String(form.get("code") ?? "");
  const v = await getViewer();
  if (!v) redirect(`/signin?next=${encodeURIComponent(`/redeem?code=${code}`)}`);
  if (!v.org) redirect(`/onboarding?next=${encodeURIComponent(`/redeem?code=${code}`)}`);
  if (!(await allow("redeem"))) return { ok: false, error: "rate_limited", message: "Too many tries. Wait ten minutes and try again.", code };
  const result = await redeemCode(v.teacher.id, code);
  if (result.ok) revalidatePath("/", "layout");
  return { ...result, code };
}

export async function addToClassesAction(form: FormData) {
  const v = await getViewer();
  if (!v?.org) redirect("/redeem");
  const slug = String(form.get("kit") ?? "");
  const n = await addKitToMyClasses(v.teacher.id, slug);
  redirect(n ? `/classes?ok=${encodeURIComponent(`Switched on in ${n} ${n === 1 ? "class" : "classes"}.`)}` : `/classes?ok=${encodeURIComponent("Kit ready. Create a class, then switch its lessons on.")}#new`);
}

export async function addToSchoolAction(form: FormData) {
  const v = await getViewer();
  if (!v?.org) redirect("/redeem");
  const ok = await addKitToSchool(v.teacher.id, String(form.get("kit") ?? ""));
  revalidatePath("/", "layout");
  redirect(ok ? `/dashboard?ok=${encodeURIComponent("Every teacher at your school now has this kit.")}` : "/redeem");
}
