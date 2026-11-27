"use server";

import { redirect } from "next/navigation";
import { requireSchool } from "@/lib/auth/viewer";
import { addToCart, computeMaterials } from "@/lib/school-orders";
import { classSizes } from "@/lib/teach";

/**
 * Prep → "Add N refills to the school cart". The number is worked out here, from the classes and the school's stock,
 * never taken from the form. A clash with someone else's line comes back as a choice (add to it, or keep the larger).
 */
export async function addRefillsAction(form: FormData) {
  const v = await requireSchool("/teach");
  const slug = String(form.get("lesson") ?? "");
  const scope = String(form.get("scope") ?? "all");
  const back = String(form.get("back") ?? `/lessons/${slug}?tab=prep`);
  const merge = form.get("merge") === "add" ? "add" : form.get("merge") === "larger" ? "larger" : undefined;
  const sizes = await classSizes(v.teacher.id);
  const picked = scope === "all" ? sizes : sizes.filter((s) => s.classId === scope);
  const m = await computeMaterials(v.org.id, slug, picked.map((s) => s.students));
  const go = (q: Record<string, string>) => redirect(`${back}${back.includes("?") ? "&" : "?"}${new URLSearchParams(q)}#prep`);
  const order = m?.order;
  if (!order) go({ cart: "none" });
  // Who added it shows beside the line already; the note says what for.
  const note = scope === "all" ? `All my classes (${picked.length}) · ${m!.lesson.title.slice(0, 40)}` : `${picked[0]?.name ?? "One class"} · ${m!.lesson.title.slice(0, 40)}`;
  const r = await addToCart(v.teacher.id, { skuKey: order!.key, quantity: order!.quantity, note, source: "lesson", merge });
  const what = order!.item === "kit" ? "kits" : "refills";
  if (r.ok) go({ cart: "added", n: String(r.quantity), what, merged: r.merged ? "1" : "0" });
  if ("clash" in r) go({ cart: "clash", have: String(r.clash.quantity), by: r.clash.by ?? "", want: String(order!.quantity), what, scope });
  go({ cart: "error", msg: "error" in r ? r.error : "Something went wrong." });
}
