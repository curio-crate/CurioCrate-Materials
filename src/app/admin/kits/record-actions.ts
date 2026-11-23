"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/viewer";
import { addLink, approveGate, cutVersion, moveKit, removeLink, requestApproval, saveSpec, setOnlineKit, setStagePlan, withdrawApproval } from "@/lib/pipeline";
import { asStage, SPEC_SECTIONS } from "@/lib/pipeline-shared";
import { addComment, resolveComment } from "@/lib/team/comments";

// The kit record (Phase 3). Every action checks its own rule in src/lib/pipeline.ts and comes back to the kit's tab.

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function back(f: FormData, r: { ok: boolean; error?: string }, ok: string): never {
  const id = s(f, "kitId");
  const from = s(f, "from");
  revalidatePath("/admin", "layout");
  const qs = new URLSearchParams({ ...(s(f, "tab") ? { tab: s(f, "tab") } : {}), [r.ok ? "ok" : "err"]: r.ok ? ok : (r.error ?? "Something went wrong.") });
  redirect(from === "pipeline" ? `/admin/pipeline?${qs}` : `/admin/kits/${id}?${qs}`);
}

export async function moveKitAction(f: FormData) {
  const actor = await requireAdmin();
  const to = asStage(s(f, "to"));
  back(f, await moveKit(actor, s(f, "kitId"), to, s(f, "note")), "Kit moved.");
}

export async function approveGateAction(f: FormData) {
  const actor = await requireAdmin();
  back(f, await approveGate(actor, s(f, "kitId"), s(f, "note")), "Gate approved. The kit can move to the next stage.");
}

export async function withdrawApprovalAction(f: FormData) {
  const actor = await requireAdmin();
  back(f, await withdrawApproval(actor, s(f, "kitId")), "Approval withdrawn.");
}

export async function requestApprovalAction(f: FormData) {
  const actor = await requireAdmin();
  const r = await requestApproval(actor, s(f, "kitId"));
  back(f, r, r.ok ? `Asked ${r.sent} approver${r.sent === 1 ? "" : "s"}.` : "");
}

export async function stagePlanAction(f: FormData) {
  const actor = await requireAdmin();
  back(f, await setStagePlan(actor, s(f, "kitId"), asStage(s(f, "stage")), s(f, "owner") || null, s(f, "due") || null), "Stage plan saved.");
}

export async function saveSpecAction(f: FormData) {
  const actor = await requireAdmin();
  back(f, await saveSpec(actor, s(f, "kitId"), Object.fromEntries(SPEC_SECTIONS.map(([k]) => [k, String(f.get(k) ?? "")]))), "Spec saved.");
}

export async function cutVersionAction(f: FormData) {
  const actor = await requireAdmin();
  back(f, await cutVersion(actor, s(f, "kitId"), s(f, "version"), s(f, "notes")), `Version ${s(f, "version")} saved with today's bill of materials.`);
}

export async function onlineKitAction(f: FormData) {
  const actor = await requireAdmin();
  back(f, await setOnlineKit(actor, s(f, "kitId"), s(f, "onlineKitId") || null), "Online version saved.");
}

export async function addKitLinkAction(f: FormData) {
  const actor = await requireAdmin();
  back(f, await addLink(actor, "kit", s(f, "kitId"), { title: s(f, "title"), url: s(f, "url"), assetId: s(f, "assetId") || undefined }), "Linked.");
}

export async function removeKitLinkAction(f: FormData) {
  const actor = await requireAdmin();
  back(f, await removeLink(actor, s(f, "id")), "Link removed.");
}

export async function kitCommentAction(f: FormData) {
  const actor = await requireAdmin();
  back(f, await addComment(actor, "kit", s(f, "kitId"), s(f, "body")), "Posted.");
}

export async function resolveKitCommentAction(f: FormData) {
  const actor = await requireAdmin();
  back(f, await resolveComment(actor, s(f, "id"), s(f, "resolved") === "1"), s(f, "resolved") === "1" ? "Resolved." : "Reopened.");
}
