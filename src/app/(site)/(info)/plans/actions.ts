"use server";

import { redirect } from "next/navigation";
import { requireSchool } from "@/lib/auth/viewer";
import { createPlanQuote, startTrial } from "@/lib/plan-sales";
import type { PlanId } from "@/lib/plans";

export async function startTrialAction() {
  const v = await requireSchool("/plans");
  const t = await startTrial(v.teacher.id);
  redirect(t ? "/dashboard?ok=Your%2030-day%20Teacher%20trial%20is%20on.%20No%20card%20needed." : "/plans?plan=teacher&err=You%27ve%20already%20had%20a%20trial.");
}

export async function planQuoteAction(form: FormData) {
  const plan = String(form.get("plan") ?? "") as PlanId;
  const v = await requireSchool(`/plans?plan=${plan}`);
  if (!["teacher", "school", "district"].includes(plan)) redirect("/plans");
  const q = await createPlanQuote(v.teacher.id, plan, "po");
  redirect(`/quotes/${q.id}?new=1`);
}
