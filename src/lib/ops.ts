import "server-only";
import { and, desc, eq, gte, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { adminUsers, assets, channelMembers, channels, chatMessages, contentItems, kits, recordLinks } from "@/db/schema";
import { asStage, STAGE_LABEL, STAGES } from "./pipeline-shared";
import { gatesAwaiting, stageDeadlines } from "./pipeline";
import { reviewQueue } from "./review";
import type { StudioActor } from "./studio-audit";
import { visibleTasks } from "./team/tasks";

// Operations (Phase 5): the unified dashboard and global search. Everything is filtered by what the person may read:
// chat by channel membership (public channels plus the private ones and DMs they are in), to-dos by department.

const DAY = 86400_000;

/** Channels this person can read: every public channel, plus private channels, groups and DMs they are in. */
export async function readableChannelIds(adminId: string) {
  const d = await db();
  const [mine, pub] = await Promise.all([
    d.select({ id: channelMembers.channelId }).from(channelMembers).where(eq(channelMembers.adminId, adminId)),
    d.select({ id: channels.id }).from(channels).where(eq(channels.kind, "public")),
  ]);
  return [...new Set([...mine.map((m) => m.id), ...pub.map((p) => p.id), "all", "curriculum", "production"])];
}

const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** Recent messages that @mention this person (by username or first name), in channels they can read. */
export async function recentMentions(actor: StudioActor, limit = 8) {
  const d = await db();
  const [me] = await d.select({ username: adminUsers.username, name: adminUsers.name }).from(adminUsers).where(eq(adminUsers.id, actor.adminId));
  if (!me) return [];
  const handles = [...new Set([me.username, me.name.split(/\s+/)[0]].filter((h) => h && h.length >= 2))];
  const ids = await readableChannelIds(actor.adminId);
  const rows = await d
    .select({ m: chatMessages, sender: adminUsers.name })
    .from(chatMessages)
    .innerJoin(adminUsers, eq(adminUsers.id, chatMessages.senderId))
    .where(
      and(
        inArray(chatMessages.channel, ids),
        isNull(chatMessages.deletedAt),
        ne(chatMessages.senderId, actor.adminId),
        gte(chatMessages.createdAt, new Date(Date.now() - 30 * DAY)),
        or(...handles.map((h) => ilike(chatMessages.body, like(`@${h}`))), ilike(chatMessages.body, "%@channel%"), ilike(chatMessages.body, "%@here%")),
      ),
    )
    .orderBy(desc(chatMessages.createdAt))
    .limit(limit);
  return rows.map((r) => ({ id: r.m.id, channel: r.m.channel, body: r.m.body, sender: r.sender, at: r.m.createdAt }));
}

/** Everything the home dashboard shows. */
export async function dashboard(actor: StudioActor) {
  const d = await db();
  const now = Date.now();
  const [tasks, mentions, gates, reviews, allKits, stageDue] = await Promise.all([
    visibleTasks(actor),
    recentMentions(actor),
    gatesAwaiting(actor),
    reviewQueue(actor),
    d.select({ id: kits.id, stage: kits.stage }).from(kits),
    stageDeadlines(new Date(now - DAY), new Date(now + 14 * DAY)),
  ]);
  const open = tasks.filter((t) => t.status === "open");
  const myTasks = open.filter((t) => t.assigneeId === actor.adminId);
  const byStage = STAGES.map((s) => ({ stage: s, label: STAGE_LABEL[s], count: allKits.filter((k) => asStage(k.stage) === s).length }));
  const deadlines = [
    ...open.filter((t) => t.dueAt.getTime() < now + 14 * DAY).map((t) => ({ kind: "task" as const, id: t.id, title: t.title, who: t.assignee.name, due: t.dueAt.toISOString(), late: t.dueAt.getTime() < now, href: `/admin/tasks#task-${t.id}` })),
    ...stageDue.filter((s) => s.current).map((s) => ({ kind: "stage" as const, id: s.kitId + s.stage, title: `${s.kitName}: ${STAGE_LABEL[s.stage]}`, who: "", due: `${s.due}T23:59:00.000Z`, late: s.due < new Date().toISOString().slice(0, 10), href: `/admin/kits/${s.kitId}` })),
  ].sort((a, b) => a.due.localeCompare(b.due));
  return {
    myTasks,
    mentions,
    approvals: [
      ...gates.map((g) => ({ kind: "gate" as const, id: g.kit.id, title: g.kit.name, detail: `Gate out of ${STAGE_LABEL[g.stage]}`, href: `/admin/kits/${g.kit.id}` })),
      ...reviews.map((r) => ({ kind: "lesson" as const, id: r.id, title: r.title, detail: r.state === "review" ? "Lesson in review" : "Approved, ready to publish", href: `/admin/content/${r.id}#review` })),
    ],
    byStage,
    deadlines,
  };
}

export type SearchHit = { type: "message" | "kit" | "lesson" | "task" | "drive" | "asset"; id: string; title: string; detail: string; href: string };

/** Global search across chat, kits, lessons, to-dos, Drive links and assets, limited to what this person may read. */
export async function globalSearch(actor: StudioActor, raw: string): Promise<SearchHit[]> {
  const q = raw.trim().slice(0, 100);
  if (q.length < 2) return [];
  const d = await db();
  const p = like(q);
  const channelIds = await readableChannelIds(actor.adminId);
  const [msgs, kitRows, lessons, tasks, links, assetRows, chanNames] = await Promise.all([
    d
      .select({ m: chatMessages, sender: adminUsers.name })
      .from(chatMessages)
      .innerJoin(adminUsers, eq(adminUsers.id, chatMessages.senderId))
      .where(and(inArray(chatMessages.channel, channelIds), isNull(chatMessages.deletedAt), or(ilike(chatMessages.body, p), ilike(chatMessages.fileName, p))))
      .orderBy(desc(chatMessages.createdAt))
      .limit(20),
    d
      .select()
      .from(kits)
      .where(or(ilike(kits.name, p), ilike(kits.tagline, p), ilike(kits.description, p), ilike(kits.code, p), sql`${kits.spec}::text ilike ${p}`))
      .limit(20),
    d
      .select({ id: contentItems.id, title: contentItems.title, summary: contentItems.summary, type: contentItems.type, state: contentItems.state, parentId: contentItems.parentId, slug: contentItems.slug })
      .from(contentItems)
      .where(or(ilike(contentItems.title, p), ilike(contentItems.summary, p), sql`array_to_string(${contentItems.ngss}, ' ') ilike ${p}`))
      .limit(30),
    visibleTasks(actor),
    d.select().from(recordLinks).where(and(ne(recordLinks.kind, "asset"), or(ilike(recordLinks.title, p), ilike(recordLinks.url, p)))).limit(20),
    d.select().from(assets).where(or(ilike(assets.name, p), ilike(assets.alt, p), ilike(assets.fileName, p))).limit(20),
    d.select({ id: channels.id, name: channels.name, kind: channels.kind }).from(channels),
  ]);
  const chan = new Map(chanNames.map((c) => [c.id, c.kind === "dm" || c.kind === "group" ? "a direct message" : `#${c.name}`]));
  const n = q.toLowerCase();
  const snippet = (t: string) => {
    const i = t.toLowerCase().indexOf(n);
    const s = Math.max(0, i - 40);
    return (s > 0 ? "…" : "") + t.slice(s, s + 140) + (t.length > s + 140 ? "…" : "");
  };
  const canLessons = actor.role !== "viewer";
  return [
    ...kitRows.map((k) => ({ type: "kit" as const, id: k.id, title: k.name, detail: `Kit · ${STAGE_LABEL[asStage(k.stage)]} · ${k.tagline || k.code}`, href: `/admin/kits/${k.id}` })),
    ...lessons.map((l) => ({ type: "lesson" as const, id: l.id, title: l.title, detail: `${l.parentId ? "Lesson material" : "Lesson"} · ${l.state}${l.summary ? ` · ${snippet(l.summary)}` : ""}`, href: canLessons ? `/admin/content/${l.id}` : `/lessons/${l.slug}` })),
    ...tasks
      .filter((t) => t.title.toLowerCase().includes(n) || t.notes.toLowerCase().includes(n))
      .slice(0, 20)
      .map((t) => ({ type: "task" as const, id: t.id, title: t.title, detail: `To-do · ${t.status} · ${t.assignee.name}`, href: `/admin/tasks#task-${t.id}` })),
    ...msgs.map((r) => ({ type: "message" as const, id: r.m.id, title: snippet(r.m.body || r.m.fileName || "File"), detail: `${r.sender} in ${chan.get(r.m.channel) ?? (r.m.channel.startsWith("dm:") ? "a direct message" : `#${r.m.channel}`)}`, href: `/admin/chat?c=${encodeURIComponent(r.m.channel)}` })),
    ...links.map((l) => ({ type: "drive" as const, id: l.id, title: l.title, detail: `${l.kind === "drive" ? "Google Drive" : "Link"} on a ${l.targetType}`, href: l.url ?? "#" })),
    ...assetRows.map((a) => ({ type: "asset" as const, id: a.id, title: a.name, detail: `Asset · ${a.kind}`, href: `/admin/assets?q=${encodeURIComponent(a.name)}` })),
  ];
}
