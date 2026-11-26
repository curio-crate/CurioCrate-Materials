"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/viewer";
import { approveQuote } from "@/lib/store";

export async function approveQuoteAction(form: FormData) {
  const a = await requireAdmin("codes");
  const q = await approveQuote({ adminId: a.adminId, email: a.email }, String(form.get("id") ?? ""));
  redirect(q ? `/admin/quotes?ok=${encodeURIComponent(`${q.number} approved. The kit is attached to the school.`)}` : `/admin/quotes?err=${encodeURIComponent("That quote can't be approved.")}`);
}
