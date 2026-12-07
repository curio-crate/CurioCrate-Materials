"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/viewer";
import { createCatalogKit, retireCatalogKit, setRoleSwitch, updateCatalogKit, type CatalogInput } from "@/lib/curie-ai/catalog-admin";

// Curie.AI in Studio: the kit catalog editor (permission "kits") and the per-role kill switches ("security", Admins).
// The library functions validate, write and audit-log; these only read the form and redirect with ?ok= / ?err=.

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

const CATALOG_FORM_FIELDS = ["kitRef", "name", "summary", "subject", "course", "ngssPe", "topics", "keywords", "classPeriods", "groupSize", "unitsPerKit", "prerequisites", "safetyLevel", "safetyNotes", "onlineLabUrl", "teacherGuideUrl", "leadTimeDays", "status"] as const;

const formInput = (f: FormData): CatalogInput => Object.fromEntries(CATALOG_FORM_FIELDS.map((k) => [k, s(f, k)]));

function go(path: string, params: Record<string, string>): never {
  redirect(`${path}?${new URLSearchParams(params)}`);
}

export async function createCatalogKitAction(form: FormData) {
  const actor = await requireAdmin("kits");
  const input = { ...formInput(form), kitId: s(form, "kitId") };
  const r = await createCatalogKit(actor, input);
  if (!r.ok) {
    // Send the typed values back so nothing is lost (short fields only; long text is re-typed rarely).
    const keep = Object.fromEntries(Object.entries(input).map(([k, v]) => [k, String(v ?? "").slice(0, 300)]));
    go("/admin/curie-ai/catalog", { err: r.error, ...keep });
  }
  revalidatePath("/admin/curie-ai", "layout");
  go(`/admin/curie-ai/catalog/${encodeURIComponent(r.value.kitId)}`, { ok: "Added to the catalog." });
}

export async function updateCatalogKitAction(form: FormData) {
  const actor = await requireAdmin("kits");
  const kitId = s(form, "kitId");
  const r = await updateCatalogKit(actor, kitId, formInput(form));
  if (!r.ok && r.notFound) go("/admin/curie-ai/catalog", { err: "That kit_id is not in the catalog." });
  const back = `/admin/curie-ai/catalog/${encodeURIComponent(kitId)}`;
  if (!r.ok) go(back, { err: r.error });
  revalidatePath("/admin/curie-ai", "layout");
  go(back, { ok: "Saved." });
}

export async function retireCatalogKitAction(form: FormData) {
  const actor = await requireAdmin("kits");
  const kitId = s(form, "kitId");
  const r = await retireCatalogKit(actor, kitId);
  if (!r.ok) go("/admin/curie-ai/catalog", { err: r.error });
  revalidatePath("/admin/curie-ai", "layout");
  go("/admin/curie-ai/catalog", { ok: `${kitId} retired. Curie.AI will no longer recommend it.` });
}

export async function setRoleSwitchAction(form: FormData) {
  const actor = await requireAdmin("security");
  const enabled = s(form, "enabled") === "on";
  const r = await setRoleSwitch(actor, s(form, "role"), enabled, s(form, "reason"));
  if (!r.ok) go("/admin/curie-ai", { err: r.error });
  revalidatePath("/admin/curie-ai");
  go("/admin/curie-ai", { ok: enabled ? `${s(form, "role")} is back on.` : `${s(form, "role")} is switched off for everyone.` });
}
