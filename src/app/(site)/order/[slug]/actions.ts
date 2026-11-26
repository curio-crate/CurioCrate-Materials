"use server";

import { redirect } from "next/navigation";
import { brand } from "@/config/brand";
import { KITS } from "@/content/kits";
import { requireTeacher } from "@/lib/auth/viewer";
import { sendEmail } from "@/lib/team/email";

/**
 * A kit order request. There is no online kit store yet (PLAN.md, Phase 1), so the request goes to the sales inbox,
 * which replies with a quote. Nothing is stored and nobody is charged.
 */
export async function requestOrderAction(form: FormData) {
  const slug = String(form.get("slug") ?? "");
  const kit = KITS.find((k) => k.slug === slug && k.status === "available");
  const v = await requireTeacher(`/order/${slug}`);
  if (!kit) redirect("/#kits");
  const qty = Math.max(1, Math.min(5000, Math.floor(Number(form.get("qty")) || 0)));
  const pay = form.get("pay") === "card" ? "Card" : "Purchase order";
  const school = String(form.get("school") ?? "").trim().slice(0, 160) || v.org?.name || "(not given)";
  const notes = String(form.get("notes") ?? "").trim().slice(0, 1000);
  const r = await sendEmail({
    to: brand.supportEmail,
    subject: `Kit order request: ${qty} × ${kit.shortName} (${school})`,
    text: [`Kit: ${kit.name}`, `Quantity: ${qty}`, `Pay by: ${pay}`, `School: ${school}`, `Teacher: ${v.teacher.name} <${v.teacher.email}>`, notes && `Notes: ${notes}`].filter(Boolean).join("\n"),
  });
  redirect(`/order/${slug}?sent=${r.ok ? "1" : "0"}&qty=${qty}`);
}
