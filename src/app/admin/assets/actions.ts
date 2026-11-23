"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/viewer";
import { deleteAsset, updateAsset } from "@/lib/assets";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function back(r: { ok: boolean; error?: string }, ok: string): never {
  revalidatePath("/admin/assets");
  redirect(`/admin/assets?${new URLSearchParams({ [r.ok ? "ok" : "err"]: r.ok ? ok : (r.error ?? "Something went wrong.") })}`);
}

export async function updateAssetAction(f: FormData) {
  const actor = await requireAdmin();
  back(await updateAsset(actor, s(f, "id"), { name: s(f, "name"), alt: s(f, "alt"), tags: s(f, "tags").split(",") }), "Saved.");
}

export async function deleteAssetAction(f: FormData) {
  const actor = await requireAdmin();
  const r = await deleteAsset(actor, s(f, "id"));
  back(r, r.ok ? `Deleted “${r.name}”.` : "");
}
