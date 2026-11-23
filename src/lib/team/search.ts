import "server-only";
import { and, desc, eq, exists, gte, ilike, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { adminUsers, channelMembers, channels, chatMessages, contentItems, driveAttachments, driveFiles, kits, messageFiles, pins, tasks } from "@/db/schema";
import { asRole, can, canSeeDepartmentTasks, type Department } from "../auth/roles";
import { hydrate, type ChatMessageDTO } from "./chat";
import type { TeamActor } from "./tasks";

// Full-text search over chat (docs/workspace/00-audit.md 4.4): Postgres to_tsvector / websearch_to_tsquery (quotes and
// -exclusions work), with Slack-style filters. Permission filtering happens in the query: only conversations the person
// can read are searched. The quick switcher (Ctrl/Cmd+K) does prefix matching on names.

export type SearchFilters = {
  text: string;
  in: string[]; // channel names or ids
  from: string[]; // people (name or username)
  before: Date | null;
  after: Date | null;
  on: Date | null;
  hasFile: boolean;
  hasLink: boolean;
  isThread: boolean;
  isPinned: boolean;
};

const parseDate = (s: string) => {
  const d = new Date(`${s}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(d.getTime()) ? d : null;
};

/** Splits a query into filters (in:#x from:@y before:2026-01-31 after: on: has:file has:link is:thread is:pinned) and text. */
export function parseQuery(q: string): SearchFilters {
  const f: SearchFilters = { text: "", in: [], from: [], before: null, after: null, on: null, hasFile: false, hasLink: false, isThread: false, isPinned: false };
  const rest: string[] = [];
  for (const tok of q.match(/"[^"]*"|\S+/g) ?? []) {
    const m = /^(in|from|before|after|on|has|is):(.+)$/i.exec(tok);
    if (!m) {
      rest.push(tok);
      continue;
    }
    const [, k, v] = m;
    const val = v.replace(/^["#@]|"$/g, "");
    switch (k.toLowerCase()) {
      case "in":
        f.in.push(val);
        break;
      case "from":
        f.from.push(val);
        break;
      case "before":
        f.before = parseDate(val);
        break;
      case "after":
        f.after = parseDate(val);
        break;
      case "on":
        f.on = parseDate(val);
        break;
      case "has":
        if (/^files?$/i.test(val)) f.hasFile = true;
        else if (/^links?$/i.test(val)) f.hasLink = true;
        else rest.push(tok);
        break;
      case "is":
        if (/^thread$/i.test(val)) f.isThread = true;
        else if (/^pinned$/i.test(val)) f.isPinned = true;
        else rest.push(tok);
        break;
    }
  }
  f.text = rest.join(" ").trim();
  return f;
}

/** Channel ids this person may search: public channels plus everything they are a member of. */
export async function readableChannelIds(adminId: string) {
  const d = await db();
  const [pub, mine] = await Promise.all([
    d.select({ id: channels.id }).from(channels).where(eq(channels.kind, "public")),
    d.select({ id: channelMembers.channelId }).from(channelMembers).where(eq(channelMembers.adminId, adminId)),
  ]);
  return [...new Set([...pub.map((p) => p.id), ...mine.map((m) => m.id)])];
}

export type SearchHit = ChatMessageDTO & { channelName: string; channelKind: string };

export async function searchMessages(actor: TeamActor, q: string, limit = 50): Promise<{ hits: SearchHit[]; filters: SearchFilters }> {
  const f = parseQuery(q.slice(0, 300));
  const d = await db();
  let ids = await readableChannelIds(actor.adminId);
  if (f.in.length) {
    const want = f.in.map((x) => x.toLowerCase());
    const named = await d.select({ id: channels.id, name: channels.name }).from(channels).where(inArray(channels.id, ids));
    ids = named.filter((c) => want.includes(c.id.toLowerCase()) || want.includes(c.name.toLowerCase())).map((c) => c.id);
  }
  if (!ids.length || (!f.text && !f.from.length && !f.in.length && !f.hasFile && !f.hasLink && !f.isPinned && !f.isThread && !f.before && !f.after && !f.on)) return { hits: [], filters: f };
  let fromIds: string[] | null = null;
  if (f.from.length) {
    const people = await d.select({ id: adminUsers.id, name: adminUsers.name, username: adminUsers.username }).from(adminUsers);
    const want = f.from.map((x) => x.toLowerCase());
    fromIds = people.filter((p) => want.some((w) => p.id === w || p.username.toLowerCase() === w || p.name.toLowerCase() === w || p.name.toLowerCase().split(" ")[0] === w)).map((p) => p.id);
    if (!fromIds.length) return { hits: [], filters: f };
  }
  const doc = sql`to_tsvector('english', ${chatMessages.body} || ' ' || coalesce(${chatMessages.fileName}, ''))`;
  const tsq = sql`websearch_to_tsquery('english', ${f.text})`;
  const textMatch = f.text
    ? or(
        sql`${doc} @@ ${tsq}`,
        exists(d.select({ x: sql`1` }).from(messageFiles).where(and(eq(messageFiles.messageId, chatMessages.id), ilike(messageFiles.fileName, `%${f.text.replace(/[%_"]/g, "")}%`)))),
      )
    : undefined;
  const dayAfter = (x: Date) => new Date(x.getTime() + 86400_000);
  const rows = await d
    .select({ m: chatMessages, channelName: channels.name, channelKind: channels.kind })
    .from(chatMessages)
    .innerJoin(channels, eq(channels.id, chatMessages.channel))
    .where(
      and(
        inArray(chatMessages.channel, ids),
        isNull(chatMessages.deletedAt),
        textMatch,
        fromIds ? inArray(chatMessages.senderId, fromIds) : undefined,
        f.before ? lt(chatMessages.createdAt, f.before) : undefined,
        f.after ? gte(chatMessages.createdAt, dayAfter(f.after)) : undefined,
        f.on ? and(gte(chatMessages.createdAt, f.on), lt(chatMessages.createdAt, dayAfter(f.on))) : undefined,
        f.hasFile ? or(isNotNull(chatMessages.fileKey), exists(d.select({ x: sql`1` }).from(messageFiles).where(eq(messageFiles.messageId, chatMessages.id))), exists(d.select({ x: sql`1` }).from(driveAttachments).where(eq(driveAttachments.target, sql`'message:' || ${chatMessages.id}`)))) : undefined,
        f.hasLink ? sql`jsonb_array_length(${chatMessages.links}) > 0` : undefined,
        f.isThread ? or(isNotNull(chatMessages.parentId), sql`${chatMessages.replyCount} > 0`) : undefined,
        f.isPinned ? exists(d.select({ x: sql`1` }).from(pins).where(eq(pins.messageId, chatMessages.id))) : undefined,
      ),
    )
    .orderBy(f.text ? sql`ts_rank(${doc}, ${tsq}) desc, ${chatMessages.createdAt} desc` : desc(chatMessages.createdAt))
    .limit(Math.min(limit, 100));
  const full = await hydrate(rows.map((r) => r.m), actor.adminId);
  return { hits: full.map((m, i) => ({ ...m, channelName: rows[i].channelName, channelKind: rows[i].channelKind })), filters: f };
}

/** Drive files attached in conversations this person can read, or to kits and lessons (by name). */
export async function searchDriveFiles(actor: TeamActor, text: string) {
  if (!text.trim()) return [];
  const d = await db();
  const ids = await readableChannelIds(actor.adminId);
  const msgTargets = ids.length ? d.select({ t: sql<string>`'message:' || ${chatMessages.id}` }).from(chatMessages).where(and(inArray(chatMessages.channel, ids), isNull(chatMessages.deletedAt))) : null;
  const rows = await d
    .selectDistinct({ f: driveFiles })
    .from(driveFiles)
    .innerJoin(driveAttachments, eq(driveAttachments.fileId, driveFiles.id))
    .where(
      and(
        ilike(driveFiles.name, `%${text.replace(/[%_]/g, "")}%`),
        or(sql`${driveAttachments.target} like 'kit:%'`, sql`${driveAttachments.target} like 'lesson:%'`, msgTargets ? inArray(driveAttachments.target, msgTargets) : undefined),
      ),
    )
    .limit(20);
  return rows.map((r) => r.f);
}

// ---------- Quick switcher ----------

export type SwitchItem = { kind: "channel" | "person" | "kit" | "lesson" | "task"; id: string; label: string; hint: string; href: string };

export async function quickSwitch(actor: TeamActor, q: string): Promise<SwitchItem[]> {
  const text = q.trim().slice(0, 60).replace(/[%_]/g, "");
  const d = await db();
  const like = `%${text}%`;
  const ids = await readableChannelIds(actor.adminId);
  const role = asRole(actor.role);
  const [chans, people, kitRows, lessons, taskRows] = await Promise.all([
    ids.length
      ? d
          .select()
          .from(channels)
          .where(and(inArray(channels.id, ids), inArray(channels.kind, ["public", "private"]), text ? ilike(channels.name, like) : undefined))
          .limit(8)
      : [],
    d
      .select({ id: adminUsers.id, name: adminUsers.name, role: adminUsers.role })
      .from(adminUsers)
      .where(and(eq(adminUsers.active, true), ne(adminUsers.id, actor.adminId), text ? or(ilike(adminUsers.name, like), ilike(adminUsers.username, like)) : undefined))
      .limit(8),
    can(role, "kits") || can(role, "library") ? d.select({ id: kits.id, name: kits.name, tagline: kits.tagline }).from(kits).where(text ? ilike(kits.name, like) : undefined).limit(6) : [],
    can(role, "lessons") ? d.select({ id: contentItems.id, title: contentItems.title }).from(contentItems).where(text ? ilike(contentItems.title, like) : undefined).limit(6) : [],
    d.select().from(tasks).where(text ? ilike(tasks.title, like) : undefined).orderBy(desc(tasks.createdAt)).limit(20),
  ]);
  const { dmChannel } = await import("./shared");
  return [
    ...chans.map((c) => ({ kind: "channel" as const, id: c.id, label: `# ${c.name}`, hint: c.kind === "private" ? "Private channel" : "Channel", href: `/admin/chat?c=${encodeURIComponent(c.id)}` })),
    ...people.map((p) => ({ kind: "person" as const, id: p.id, label: p.name, hint: "Direct message", href: `/admin/chat?c=${encodeURIComponent(dmChannel(actor.adminId, p.id))}` })),
    ...kitRows.map((k) => ({ kind: "kit" as const, id: k.id, label: k.name, hint: "Kit", href: can(role, "kits") ? `/admin/kits/${k.id}` : `/admin/files` })),
    ...lessons.map((l) => ({ kind: "lesson" as const, id: l.id, label: l.title, hint: "Lesson", href: `/admin/content/${l.id}` })),
    ...taskRows
      .filter((t) => t.assigneeId === actor.adminId || t.assignedById === actor.adminId || canSeeDepartmentTasks(role, t.department as Department))
      .slice(0, 6)
      .map((t) => ({ kind: "task" as const, id: t.id, label: t.title, hint: t.status === "done" ? "To-do (done)" : "To-do", href: `/admin/tasks#task-${t.id}` })),
  ];
}
