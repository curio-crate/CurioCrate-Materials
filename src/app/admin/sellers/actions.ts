"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { auditLog, entities } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/viewer";

const FIELDS = ["legalName", "displayName", "address", "ein", "supportEmail", "signerName", "signerTitle", "termsVersion", "privacyVersion", "stripeKeyEnv", "stripeWebhookEnv"] as const;

/** Edits a seller's details (what prints on quotes and invoices). Being the default seller changes only on separation day. */
export async function saveSellerAction(form: FormData) {
  const a = await requireAdmin("security");
  const id = String(form.get("id") ?? "");
  const set = Object.fromEntries(FIELDS.map((f) => [f, String(form.get(f) ?? "").trim().slice(0, f === "address" ? 400 : 160)]));
  if (!set.legalName) redirect("/admin/sellers?err=The%20legal%20name%20is%20required.");
  const d = await db();
  await d.update(entities).set(set).where(eq(entities.id, id));
  await d.insert(auditLog).values({ actorAdminId: a.adminId, actorEmail: a.email, action: "entity.update", targetType: "entity", targetId: id, details: set });
  redirect("/admin/sellers?ok=Saved.");
}
