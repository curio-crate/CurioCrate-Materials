"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { auditLog, priceBookPrices, skus } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/viewer";

/** Edits a product: its name, what one unit serves (student / group / class set), whether it's for sale, and prices. */
export async function saveProductAction(form: FormData) {
  const a = await requireAdmin("kits");
  const id = String(form.get("id") ?? "");
  const serves = ["student", "group", "class_set"].includes(String(form.get("serves"))) ? String(form.get("serves")) : "student";
  const size = Math.floor(Number(form.get("size")));
  const set = {
    name: String(form.get("name") ?? "").trim().slice(0, 120) || "Product",
    serves,
    servesSize: serves === "student" || !(size > 0) ? null : Math.min(500, size),
    active: form.get("active") === "on",
  };
  const d = await db();
  await d.update(skus).set(set).where(eq(skus.id, id));
  const prices: Record<string, number> = {};
  for (const [k, v] of form.entries()) {
    if (!k.startsWith("price:")) continue;
    const cents = Math.round(Number(String(v).replace(/[$,\s]/g, "")) * 100);
    if (!Number.isFinite(cents) || cents < 0) continue;
    const book = k.slice(6);
    await d.update(priceBookPrices).set({ unitCents: cents }).where(and(eq(priceBookPrices.skuId, id), eq(priceBookPrices.priceBookId, book)));
    prices[book] = cents;
  }
  await d.insert(auditLog).values({ actorAdminId: a.adminId, actorEmail: a.email, action: "sku.update", targetType: "sku", targetId: id, details: { ...set, prices } });
  redirect("/admin/products?ok=Saved.%20New%20quotes%20use%20it%20right%20away%3B%20existing%20quotes%20keep%20their%20prices.");
}
