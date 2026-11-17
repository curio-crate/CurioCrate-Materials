"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/viewer";
import { addLink, removeLink } from "@/lib/pipeline";
import { moveLesson, saveSections, setStandards } from "@/lib/review";
import { asLessonState, SECTIONS } from "@/lib/review-shared";
import { addComment, resolveComment } from "@/lib/team/comments";

// The lesson workspace on /admin/content/[id] (Phase 4): sections, standards, review moves, comments, linked files.

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function back(f: FormData, r: { ok: boolean; error?: string }, ok: string, hash = ""): never {
  revalidatePath("/", "layout");
  const qs = new URLSearchParams({ [r.ok ? "ok" : "err"]: r.ok ? ok : (r.error ?? "Something went wrong.") });
  redirect(`/admin/content/${s(f, "id")}?${qs}${hash}`);
}

export async function saveSectionsAction(f: FormData) {
  const actor = await requireAdmin("lessons");
  const raw = Object.fromEntries([...SECTIONS.map(([k]) => k), "extra"].map((k) => [k, String(f.get(k) ?? "")]));
  back(f, await saveSections(actor, s(f, "id"), raw), "Sections saved. The preview below shows what teachers will see.", "#sections");
}

export async function saveStandardsAction(f: FormData) {
  const actor = await requireAdmin("lessons");
  const other = s(f, "other").split(/[,\s]+/).filter(Boolean);
  back(f, await setStandards(actor, s(f, "id"), [...f.getAll("code").map(String), ...other]), "Standards saved.", "#standards");
}

export async function moveLessonAction(f: FormData) {
  const actor = await requireAdmin();
  const to = asLessonState(s(f, "to"));
  const words: Record<string, string> = { review: "Sent for review. Reviewers have been notified.", approved: "Approved. A head or admin can publish it now.", published: "Published. Teachers can open it now.", draft: "Moved back to draft." };
  back(f, await moveLesson(actor, s(f, "id"), to, { note: s(f, "note"), tier: s(f, "tier") }), words[to], "#review");
}

export async function lessonCommentAction(f: FormData) {
  const actor = await requireAdmin();
  back(f, await addComment(actor, "lesson", s(f, "id"), s(f, "body"), s(f, "anchor") || null), "Comment added.", "#comments");
}

export async function resolveLessonCommentAction(f: FormData) {
  const actor = await requireAdmin();
  back(f, await resolveComment(actor, s(f, "commentId"), s(f, "resolved") === "1"), "Updated.", "#comments");
}

export async function addLessonLinkAction(f: FormData) {
  const actor = await requireAdmin("lessons");
  back(f, await addLink(actor, "lesson", s(f, "id"), { title: s(f, "title"), url: s(f, "url"), assetId: s(f, "assetId") || undefined }), "Linked.", "#files");
}

export async function removeLessonLinkAction(f: FormData) {
  const actor = await requireAdmin("lessons");
  back(f, await removeLink(actor, s(f, "linkId")), "Link removed.", "#files");
}
