"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/viewer";
import { approveQuote, deliverQuote, packQuote, refundQuote, shipQuote } from "@/lib/store";

export async function approveQuoteAction(form: FormData) {
  const a = await requireAdmin("codes");
  const q = await approveQuote({ adminId: a.adminId, email: a.email }, String(form.get("id") ?? ""));
  redirect(q ? `/admin/quotes?ok=${encodeURIComponent(`${q.number} approved. The kit is attached to the school.`)}` : `/admin/quotes?err=${encodeURIComponent("That quote can't be approved.")}`);
}

export async function packAction(form: FormData) {
  const a = await requireAdmin("codes");
  const serials = String(form.get("serials") ?? "").split(/[\s,]+/);
  try {
    const r = await packQuote({ adminId: a.adminId, email: a.email }, String(form.get("id") ?? ""), serials);
    redirect(`/admin/quotes?ok=${encodeURIComponent(`Packed: ${r.linked} boxes linked.${r.missing.length ? ` Not found or not in stock: ${r.missing.join(", ")}` : ""}`)}`);
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("NEXT_")) throw e;
    redirect(`/admin/quotes?err=${encodeURIComponent(e instanceof Error ? e.message : "Couldn't pack.")}`);
  }
}

export async function shipAction(form: FormData) {
  const a = await requireAdmin("codes");
  const q = await shipQuote({ adminId: a.adminId, email: a.email }, String(form.get("id") ?? ""), String(form.get("carrier") ?? ""), String(form.get("tracking") ?? ""));
  redirect(q ? `/admin/quotes?ok=${encodeURIComponent(`${q.number} shipped. The teacher was emailed.`)}` : `/admin/quotes?err=${encodeURIComponent("Couldn't mark it shipped.")}`);
}

export async function deliverAction(form: FormData) {
  const a = await requireAdmin("codes");
  const q = await deliverQuote({ adminId: a.adminId, email: a.email }, String(form.get("id") ?? ""));
  redirect(q ? `/admin/quotes?ok=${encodeURIComponent(`${q.number} delivered.`)}` : `/admin/quotes?err=${encodeURIComponent("Couldn't mark it delivered.")}`);
}

export async function refundAction(form: FormData) {
  const a = await requireAdmin("codes");
  const r = await refundQuote({ adminId: a.adminId, email: a.email }, String(form.get("id") ?? ""), String(form.get("reason") ?? ""));
  redirect(r.ok ? `/admin/quotes?ok=${encodeURIComponent("Refunded through the seller's Stripe account.")}` : `/admin/quotes?err=${encodeURIComponent(r.error)}`);
}
