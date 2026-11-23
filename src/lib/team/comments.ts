import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { adminUsers, comments } from "@/db/schema";
import { studioAudit, type StudioActor } from "../studio-audit";

// Discussion threads on kits, and inline review comments on lessons (anchored to a section). Everyone in Studio can
// read and post, Viewers included (the workspace lets them comment on reviews). Authors and Admins resolve.

export type CommentTarget = "kit" | "lesson";
const UUID = /^[0-9a-f-]{36}$/i;

export async function listComments(targetType: CommentTarget, targetId: string) {
  if (!UUID.test(targetId)) return [];
  const d = await db();
  const rows = await d
    .select({ c: comments, name: adminUsers.name, avatarKey: adminUsers.avatarKey })
    .from(comments)
    .leftJoin(adminUsers, eq(adminUsers.id, comments.authorId))
    .where(and(eq(comments.targetType, targetType), eq(comments.targetId, targetId)))
    .orderBy(asc(comments.createdAt));
  return rows.map((r) => ({ ...r.c, author: { id: r.c.authorId ?? "", name: r.name ?? "Former member", avatarKey: r.avatarKey } }));
}

export async function addComment(actor: StudioActor, targetType: CommentTarget, targetId: string, body: string, anchor: string | null = null) {
  const text = body.trim().slice(0, 4000);
  if (!text) return { ok: false as const, error: "Write a comment first." };
  if (!UUID.test(targetId)) return { ok: false as const, error: "Not found." };
  const d = await db();
  const [row] = await d.insert(comments).values({ targetType, targetId, anchor: anchor?.slice(0, 60) || null, authorId: actor.adminId, body: text }).returning();
  await studioAudit(actor, "comment.add", targetType, targetId, { anchor });
  return { ok: true as const, id: row.id };
}

export async function resolveComment(actor: StudioActor, id: string, resolved: boolean) {
  if (!UUID.test(id)) return { ok: false as const, error: "Not found." };
  const d = await db();
  const [c] = await d.select().from(comments).where(eq(comments.id, id));
  if (!c) return { ok: false as const, error: "That comment no longer exists." };
  if (c.authorId !== actor.adminId && actor.role !== "admin" && actor.role !== "head_curriculum" && actor.role !== "head_production") return { ok: false as const, error: "Only the author, a head or an admin can resolve it." };
  await d.update(comments).set({ resolvedAt: resolved ? new Date() : null }).where(eq(comments.id, id));
  return { ok: true as const, target: { type: c.targetType, id: c.targetId } };
}

/** Number of open (unresolved) comments per target, for lists. */
export async function openCommentCounts(targetType: CommentTarget, ids: string[]) {
  const ok = ids.filter((i) => UUID.test(i));
  const out = new Map<string, number>();
  if (!ok.length) return out;
  const d = await db();
  const rows = await d.select({ id: comments.targetId, resolvedAt: comments.resolvedAt }).from(comments).where(and(eq(comments.targetType, targetType), inArray(comments.targetId, ok)));
  for (const r of rows) if (!r.resolvedAt) out.set(r.id, (out.get(r.id) ?? 0) + 1);
  return out;
}
