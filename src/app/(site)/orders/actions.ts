"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSchool } from "@/lib/auth/viewer";
import { env } from "@/lib/env";
import { addToCart, askForApproval, submitCart, updateCartLine } from "@/lib/school-orders";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const go = (q: Record<string, string>) => redirect(`/orders?${new URLSearchParams(q)}`);

export async function addLineAction(form: FormData) {
  const v = await requireSchool("/orders");
  const merge = s(form, "merge") === "add" ? "add" : s(form, "merge") === "larger" ? "larger" : undefined;
  const r = await addToCart(v.teacher.id, { skuKey: s(form, "sku"), quantity: Number(s(form, "qty")), note: s(form, "note"), source: "orders", merge });
  if (r.ok) go({ ok: r.merged ? `Added to the line already in the cart (now ${r.quantity}).` : "Added to the school cart." });
  if ("clash" in r) go({ clash: s(form, "sku"), have: String(r.clash.quantity), by: r.clash.by ?? "", want: s(form, "qty"), note: s(form, "note") });
  go({ err: "error" in r ? r.error : "Something went wrong." });
}

export async function updateLineAction(form: FormData) {
  const v = await requireSchool("/orders");
  await updateCartLine(v.teacher.id, s(form, "line"), s(form, "remove") ? 0 : Number(s(form, "qty")));
  revalidatePath("/orders");
}

export async function askAction() {
  const v = await requireSchool("/orders");
  const r = await askForApproval(v.teacher.id, env.appUrl());
  go(r.ok ? { ok: `Sent to ${r.admins} school admin${r.admins === 1 ? "" : "s"}.` } : { err: r.error });
}

export async function submitAction(form: FormData) {
  const v = await requireSchool("/orders");
  const r = await submitCart(v.teacher.id, s(form, "payment") === "card" ? "card" : "po");
  if (!r.ok) go({ err: r.error });
  if (r.ok && r.quotes.length === 1) redirect(`/quotes/${r.quotes[0].id}`);
  go({ ok: `Order sent: ${r.ok ? r.quotes.map((q) => q.number).join(", ") : ""}. Each quote has its PDF below.` });
}
