"use server";

import { redirect } from "next/navigation";
import { requireTeacher } from "@/lib/auth/viewer";
import { createQuote } from "@/lib/store";

/** Makes a quote for the teacher's school and opens it. Nothing is charged; the school pays by PO or card later. */
export async function createQuoteAction(form: FormData) {
  const slug = String(form.get("slug") ?? "");
  const v = await requireTeacher(`/order/${slug}`);
  if (!v.org) redirect(`/onboarding?next=${encodeURIComponent(`/order/${slug}`)}`);
  const qty = Math.max(1, Math.min(5000, Math.floor(Number(form.get("qty")) || 0)));
  const payment = form.get("pay") === "card" ? "card" : "po";
  const item = form.get("item") === "refill" ? "refill" : "kit";
  let id: string;
  try {
    id = (await createQuote(v.teacher.id, slug, qty, payment, item)).id;
  } catch (e) {
    redirect(`/order/${slug}?item=${item}&error=${encodeURIComponent(e instanceof Error ? e.message : "Something went wrong.")}`);
  }
  redirect(`/quotes/${id}?new=1`);
}
