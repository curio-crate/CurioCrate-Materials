import "server-only";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { adminUsers, contentItems, contentReviews } from "@/db/schema";
import { asRole } from "./auth/roles";
import { LESSON_TYPES, parseBody } from "./cms";
import { isPlaygroundContent, MANAGED_IN_LABS } from "./lab-studio/link";
import { allowedMoves, asLessonState, cleanSections, compileSections, isReviewer, STATE_LABEL, type LessonState, type Sections } from "./review-shared";
import { studioAudit, type StudioActor } from "./studio-audit";
import { notify } from "./team/notify";

// Curriculum review (Phase 4): draft -> review -> approved -> published. Only published lessons reach teachers and
// students (src/lib/content.ts). Whoever sent a lesson for review can't approve it; heads and admins approve and
// publish, choosing who can open it (free, kit purchasers, subscribers).

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const UUID = /^[0-9a-f-]{36}$/i;
const TIERS = ["free", "kit_owner", "subscription"] as const;
export type Tier = (typeof TIERS)[number];

async function itemOr(id: string) {
  if (!UUID.test(id)) return null;
  const d = await db();
  const [c] = await d.select().from(contentItems).where(eq(contentItems.id, id));
  return c ?? null;
}

/** Who sent the lesson for review most recently (they can't approve it themselves). */
export async function submitterOf(contentId: string) {
  const d = await db();
  const [r] = await d.select().from(contentReviews).where(and(eq(contentReviews.contentId, contentId), eq(contentReviews.toState, "review"))).orderBy(desc(contentReviews.createdAt)).limit(1);
  return r?.byId ?? null;
}

export async function reviewHistory(contentId: string) {
  const d = await db();
  return d
    .select({ r: contentReviews, name: adminUsers.name })
    .from(contentReviews)
    .leftJoin(adminUsers, eq(adminUsers.id, contentReviews.byId))
    .where(eq(contentReviews.contentId, contentId))
    .orderBy(desc(contentReviews.createdAt));
}

async function reviewerIds(except: string | null) {
  const d = await db();
  const team = await d.select({ id: adminUsers.id, role: adminUsers.role }).from(adminUsers).where(eq(adminUsers.active, true));
  return team.filter((u) => isReviewer(asRole(u.role)) && u.id !== except).map((u) => u.id);
}

/** Moves a lesson along the review workflow. Publishing sets who can open it. */
export async function moveLesson(actor: StudioActor, id: string, to: LessonState, opts: { note?: string; tier?: string } = {}): Promise<Result> {
  const c = await itemOr(id);
  if (!c) return { ok: false, error: "That lesson no longer exists." };
  if (c.parentId || (!LESSON_TYPES.includes(c.type) && c.type !== "lab")) return { ok: false, error: "Only lessons and labs go through review." };
  if (c.type === "lab" && (await isPlaygroundContent(id))) return { ok: false, error: MANAGED_IN_LABS };
  const from = asLessonState(c.state);
  const submitter = await submitterOf(id);
  const self = submitter === actor.adminId;
  if (!allowedMoves(from, actor.role, self).includes(to)) {
    if (from === "review" && to === "approved" && self) return { ok: false, error: "You sent this lesson for review, so someone else has to approve it." };
    return { ok: false, error: `${STATE_LABEL[from]} lessons can't be moved to ${STATE_LABEL[to].toLowerCase()} by your role.` };
  }
  const d = await db();
  const tier = TIERS.find((t) => t === opts.tier);
  await d.transaction(async (tx) => {
    await tx.update(contentItems).set({ state: to, ...(to === "published" && tier ? { requiredTier: tier, isSample: tier === "free" } : {}) }).where(eq(contentItems.id, id));
    if (to === "published" && tier) await tx.update(contentItems).set({ requiredTier: tier }).where(eq(contentItems.parentId, id));
    await tx.insert(contentReviews).values({ contentId: id, fromState: from, toState: to, byId: actor.adminId, note: (opts.note ?? "").trim().slice(0, 1000) });
  });
  await studioAudit(actor, `lesson.${to}`, "content", id, { from, to, title: c.title, ...(tier ? { tier } : {}) });
  const link = `/admin/content/${id}`;
  if (to === "review") await notify(await reviewerIds(actor.adminId), { kind: "review", title: `Review requested: ${c.title}`, body: opts.note || "A lesson is ready for review.", link });
  else if (submitter && submitter !== actor.adminId) {
    const word = to === "approved" ? "approved" : to === "published" ? "published to teachers" : from === "review" ? "sent back with changes requested" : "moved back to draft";
    await notify([submitter], { kind: "review", title: `“${c.title}” was ${word}`, body: opts.note ?? "", link });
  }
  return { ok: true };
}

/** Saves the structured sections and rebuilds the lesson body from them. */
export async function saveSections(actor: StudioActor, id: string, raw: Record<string, unknown>): Promise<Result> {
  if (actor.role === "viewer") return { ok: false, error: "Viewers can't edit lessons." };
  const c = await itemOr(id);
  if (!c) return { ok: false, error: "That lesson no longer exists." };
  const sections: Sections = cleanSections(raw);
  const d = await db();
  await d.update(contentItems).set({ sections, body: compileSections(sections, parseBody) }).where(eq(contentItems.id, id));
  await studioAudit(actor, "lesson.sections", "content", id, { sections: Object.keys(sections) });
  return { ok: true };
}

/** Sets a lesson's NGSS codes (the standards picker). */
export async function setStandards(actor: StudioActor, id: string, codes: string[]): Promise<Result> {
  if (actor.role === "viewer") return { ok: false, error: "Viewers can't edit lessons." };
  const c = await itemOr(id);
  if (!c) return { ok: false, error: "That lesson no longer exists." };
  const clean = [...new Set(codes.map((x) => x.trim().toUpperCase()).filter((x) => /^[A-Z0-9.-]{2,20}$/.test(x)))].slice(0, 30);
  const d = await db();
  await d.update(contentItems).set({ ngss: clean }).where(eq(contentItems.id, id));
  await studioAudit(actor, "lesson.standards", "content", id, { ngss: clean });
  return { ok: true };
}

/** Lessons waiting on a reviewer (dashboard): in review (not sent by this person) and approved-but-unpublished. */
export async function reviewQueue(actor: StudioActor) {
  if (!isReviewer(actor.role)) return [];
  const d = await db();
  const rows = await d.select({ id: contentItems.id, title: contentItems.title, state: contentItems.state, kitId: contentItems.kitId }).from(contentItems).where(and(inArray(contentItems.state, ["review", "approved"]), ne(contentItems.type, "pdf")));
  const out = [];
  for (const r of rows) if (r.state === "approved" || (await submitterOf(r.id)) !== actor.adminId) out.push(r);
  return out;
}
