"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/viewer";
import { runSeparation } from "@/lib/separation";

export async function separationAction(form: FormData) {
  const a = await requireAdmin("security");
  const real = form.get("mode") === "run" && form.get("confirm") === "SEPARATE";
  const r = await runSeparation({ adminId: a.adminId, email: a.email }, !real);
  redirect(`/admin/separation?${r.ran ? "ok=Done.%20New%20sales%20now%20go%20to%20the%20company." : real ? "err=Not%20run%3A%20fix%20the%20problems%20listed%20first." : "ok=Dry%20run%20recorded%20in%20the%20audit%20log.%20Nothing%20changed."}`);
}
