"use server";

import { redirect } from "next/navigation";
import { confirmMfa, disableMfa, startMfaSetup } from "@/lib/auth/admin";
import { requireAdmin } from "@/lib/auth/viewer";

export async function startMfaAction() {
  const a = await requireAdmin();
  await startMfaSetup(a.adminId, a.email);
  redirect("/admin/account?mfa=setup#mfa");
}

export async function confirmMfaAction(form: FormData) {
  const a = await requireAdmin();
  const ok = await confirmMfa(a.adminId, String(form.get("code") ?? ""));
  redirect(ok ? "/admin/account?ok=Two-step%20sign-in%20is%20on.#mfa" : "/admin/account?mfa=setup&err=That%20code%20didn%27t%20match.%20Try%20the%20newest%20one.#mfa");
}

export async function disableMfaAction(form: FormData) {
  const a = await requireAdmin();
  const ok = await disableMfa(a.adminId, String(form.get("password") ?? ""));
  redirect(ok ? "/admin/account?ok=Two-step%20sign-in%20is%20off.#mfa" : "/admin/account?err=Wrong%20password.#mfa");
}
