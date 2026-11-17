import "server-only";
import { and, asc, count, desc, eq, gt, inArray, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "@/db";
import {
  adminUsers,
  channelBookmarks,
  channelMembers,
  channelSettings,
  channels,
  chatMessages,
  chatReads,
  driveAttachments,
  driveFiles,
  messageEdits,
  messageFiles,
  pins,
  presence,
  reactions,
  savedItems,
  trash,
  type Mention,
} from "@/db/schema";
import { canEdit } from "../auth/roles";
import { getObjectBytes, headObject } from "../storage";
import { canRead, ensureChannelRow, memberIdsOf } from "./channels";
import { channelScope, emit, userScope } from "./events";
import { resolveHandle } from "./groups";
import { fetchExternalPreviews, resolveCards, type LinkCard } from "./linkcards";
import { extractMentions, extractUrls, plainText } from "./markdown";
import { notify } from "./notify";
import { sniffImage } from "./people";
import { ONLINE_WINDOW_MS } from "./presence";
import { pushToPeople } from "./push";
import { CHAT_IMAGE_EXT, CHAT_MAX_MB, CHAT_MAX_MESSAGE, chatFileAllowed, dmMembers, fileExt, PUBLIC_CHANNELS } from "./shared";
import type { TeamActor } from "./tasks";

// Studio chat. Messages are rows in Postgres. Every send, edit, reaction, delete and restore also writes a live event
// (events.ts), so open browsers see it within a second over the event stream; a browser without the stream polls for
// "everything that changed since". Files go straight from the browser to the bucket. Message text is a safe Markdown
// subset (markdown.ts) rendered by our own renderer; no HTML from a message is ever rendered.

export const TRASH_DAYS = 30;
export const MAX_FILES = 10;
export const REACTION_EMOJI = ["👍", "❤️", "😂", "🎉", "👀", "✅", "🙏", "🔥", "😮", "😢"];
const OVERLAP_MS = 3000; // polls overlap a little so a message saved during a poll is never missed (clients dedupe by id)

export type ChatFileDTO = { id: string; name: string; bytes: number | null; isImage: boolean };
export type DriveCardDTO = {
  id: string;
  name: string;
  mimeType: string;
  iconLink: string | null;
  thumbnailLink: string | null;
  webViewLink: string | null;
  ownerName: string | null;
  modifiedTime: string | null;
  status: string;
  stale: boolean;
  attachedById: string | null;
};
export type ChatMessageDTO = {
  id: string;
  channel: string;
  senderId: string;
  body: string;
  /** The first file (kept for older callers); `files` has all of them. */
  file: { name: string; bytes: number | null; isImage: boolean } | null;
  files: ChatFileDTO[];
  createdAt: string;
  deleted: boolean;
  parentId: string | null;
  replyCount: number;
  lastReplyAt: string | null;
  editedAt: string | null;
  mentions: Mention[];
  reactions: { emoji: string; ids: string[] }[];
  pinned: boolean;
  saved: boolean;
  cards: LinkCard[];
  drive: DriveCardDTO[];
};

type Row = typeof chatMessages.$inferSelect;

/** The message without its related rows (reactions, extra files, cards): enough for a delete or restore event. */
export const messageDTO = (m: Row): ChatMessageDTO => {
  const legacy = m.fileKey && !m.deletedAt ? { id: "legacy", name: m.fileName ?? "file", bytes: m.fileBytes, isImage: m.isImage } : null;
  return {
    id: m.id,
    channel: m.channel,
    senderId: m.senderId,
    body: m.deletedAt ? "" : m.body,
    file: legacy ? { name: legacy.name, bytes: legacy.bytes, isImage: legacy.isImage } : null,
    files: legacy ? [legacy] : [],
    createdAt: m.createdAt.toISOString(),
    deleted: !!m.deletedAt,
    parentId: m.parentId,
    replyCount: m.replyCount,
    lastReplyAt: m.lastReplyAt?.toISOString() ?? null,
    editedAt: m.editedAt?.toISOString() ?? null,
    mentions: m.deletedAt ? [] : m.mentions,
    reactions: [],
    pinned: false,
    saved: false,
    cards: [],
    drive: [],
  };
};

const DRIVE_STALE_MS = 5 * 60_000;
export const driveCardDTO = (f: typeof driveFiles.$inferSelect, attachedById: string | null): DriveCardDTO => ({
  id: f.id,
  name: f.name,
  mimeType: f.mimeType,
  iconLink: f.iconLink,
  thumbnailLink: f.thumbnailLink,
  webViewLink: f.webViewLink,
  ownerName: f.ownerName,
  modifiedTime: f.modifiedTime?.toISOString() ?? null,
  status: f.status,
  stale: Date.now() - f.fetchedAt.getTime() > DRIVE_STALE_MS,
  attachedById,
});

/** Messages with their files, reactions, pins, saved flag (for `viewerId`), link cards and Drive files. */
export async function hydrate(rows: Row[], viewerId?: string): Promise<ChatMessageDTO[]> {
  if (!rows.length) return [];
  const d = await db();
  const ids = rows.map((r) => r.id);
  const [files, reacts, pinRows, savedRows, drive] = await Promise.all([
    d.select().from(messageFiles).where(inArray(messageFiles.messageId, ids)).orderBy(asc(messageFiles.sortOrder)),
    d.select().from(reactions).where(inArray(reactions.messageId, ids)).orderBy(asc(reactions.createdAt)),
    d.select({ messageId: pins.messageId }).from(pins).where(inArray(pins.messageId, ids)),
    viewerId ? d.select({ messageId: savedItems.messageId }).from(savedItems).where(and(eq(savedItems.adminId, viewerId), inArray(savedItems.messageId, ids))) : [],
    d
      .select({ a: driveAttachments, f: driveFiles })
      .from(driveAttachments)
      .innerJoin(driveFiles, eq(driveFiles.id, driveAttachments.fileId))
      .where(inArray(driveAttachments.target, ids.map((i) => `message:${i}`)))
      .orderBy(asc(driveAttachments.createdAt)),
  ]);
  const urls = [...new Set(rows.filter((r) => !r.deletedAt).flatMap((r) => r.links))];
  const cards = await resolveCards(urls);
  const pinned = new Set(pinRows.map((p) => p.messageId));
  const saved = new Set(savedRows.map((s) => s.messageId));
  return rows.map((r) => {
    const base = messageDTO(r);
    if (r.deletedAt) return { ...base, pinned: pinned.has(r.id) };
    const extra = files.filter((f) => f.messageId === r.id).map((f) => ({ id: f.id, name: f.fileName, bytes: f.fileBytes, isImage: f.isImage }));
    const all = [...base.files, ...extra];
    const byEmoji = new Map<string, string[]>();
    for (const x of reacts.filter((x) => x.messageId === r.id)) byEmoji.set(x.emoji, [...(byEmoji.get(x.emoji) ?? []), x.adminId]);
    return {
      ...base,
      files: all,
      file: all[0] ? { name: all[0].name, bytes: all[0].bytes, isImage: all[0].isImage } : null,
      reactions: [...byEmoji].map(([emoji, ids]) => ({ emoji, ids })),
      pinned: pinned.has(r.id),
      saved: saved.has(r.id),
      cards: r.links.map((u) => cards.get(u)).filter((c): c is LinkCard => !!c),
      drive: drive.filter((x) => x.a.target === `message:${r.id}`).map((x) => driveCardDTO(x.f, x.a.attachedById)),
    };
  });
}

async function hydrateOne(r: Row, viewerId?: string) {
  return (await hydrate([r], viewerId))[0];
}

/** Re-sends a message to everyone in its conversation (after an edit, a reaction, a pin, a new reply). */
export async function emitMessage(messageId: string) {
  const d = await db();
  const [r] = await d.select().from(chatMessages).where(eq(chatMessages.id, messageId));
  if (!r) return;
  await emit(channelScope(r.channel), "message", { message: await hydrateOne(r) });
}

/** Where a chat upload is stored. Random, so a key can't be guessed. */
export function newChatKey(name: string) {
  const safe = name.replace(/[^\w.-]/g, "_").slice(-80) || "file";
  return `chat/${new Date().toISOString().slice(0, 7)}/${randomUUID()}-${safe}`;
}
const isChatKey = (k: string) => /^chat\/\d{4}-\d{2}\/[0-9a-f-]{36}-[\w.-]+$/.test(k);
const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export function channelLabel(channel: string, names: Map<string, string>, channelNames?: Map<string, string>) {
  const pub = PUBLIC_CHANNELS.find((p) => p.id === channel);
  if (pub) return `# ${pub.label}`;
  const m = dmMembers(channel);
  if (m) return `Private chat between ${m.map((x) => names.get(x) ?? "a teammate").join(" and ")}`;
  const named = channelNames?.get(channel);
  return named ? `# ${named}` : channel;
}

/** null when the actor may use the conversation, otherwise the reason. Archived channels are read-only. */
async function checkChannel(actor: TeamActor, channel: string, forWriting = false) {
  if (!(await canRead(actor.adminId, channel))) return "You can't open that conversation.";
  if (forWriting) {
    const c = await ensureChannelRow(channel);
    if (c?.archivedAt) return "This channel is archived. Nobody can post in it.";
  }
  return null;
}

async function checkFile(input: { key: string; name: string }) {
  const name = String(input.name ?? "").slice(0, 200);
  if (!isChatKey(input.key) || !chatFileAllowed(name)) return { error: "That file can't be sent." };
  const head = await headObject(input.key);
  if (!head) return { error: "The file didn't finish uploading. Try again." };
  if (head.size > CHAT_MAX_MB * 1024 * 1024) return { error: `Files can be up to ${CHAT_MAX_MB} MB.` };
  const first = CHAT_IMAGE_EXT.includes(fileExt(name)) ? await getObjectBytes(input.key, 16) : null;
  return { file: { fileKey: input.key, fileName: name.replace(/[\u0000-\u001f"\\/]/g, "_"), fileBytes: head.size, isImage: !!first && !!sniffImage(first) } };
}

/** Mention tokens as stored on the message (user ids only for people who exist). */
function storedMentions(body: string): Mention[] {
  return extractMentions(body).map((m) => ({ kind: m.kind, id: m.id, handle: m.handle }));
}

export type SendInput = {
  channel: string;
  body: string;
  file?: { key: string; name: string } | null;
  files?: { key: string; name: string }[];
  parentId?: string | null;
  /** Set by scheduled delivery: the time the message is stamped with. */
  at?: Date;
};

export async function sendMessage(actor: TeamActor, input: SendInput) {
  const problem = await checkChannel(actor, input.channel, true);
  if (problem) return { ok: false as const, error: problem };
  const body = (input.body ?? "").replace(/\r/g, "").trim();
  if (body.length > CHAT_MAX_MESSAGE) return { ok: false as const, error: `Messages can be up to ${CHAT_MAX_MESSAGE} characters.` };
  const wanted = [...(input.file ? [input.file] : []), ...(input.files ?? [])].slice(0, MAX_FILES + 1);
  if (wanted.length > MAX_FILES) return { ok: false as const, error: `Up to ${MAX_FILES} files per message.` };
  const checked = [];
  for (const f of wanted) {
    const c = await checkFile(f);
    if (c.error) return { ok: false as const, error: c.error };
    checked.push(c.file!);
  }
  if (!body && !checked.length) return { ok: false as const, error: "Write a message or attach a file." };
  const d = await db();
  let root: Row | null = null;
  if (input.parentId) {
    if (!isUuid(input.parentId)) return { ok: false as const, error: "That thread doesn't exist." };
    [root] = await d.select().from(chatMessages).where(eq(chatMessages.id, input.parentId));
    if (!root || root.channel !== input.channel || root.parentId) return { ok: false as const, error: "That thread doesn't exist." };
  }
  const now = input.at ?? new Date();
  const [first, ...more] = checked;
  const mentions = storedMentions(body);
  const links = extractUrls(body);
  const row = await d.transaction(async (tx) => {
    const [r] = await tx
      .insert(chatMessages)
      .values({ channel: input.channel, senderId: actor.adminId, body, ...(first ?? {}), parentId: root?.id ?? null, mentions, links, createdAt: now, updatedAt: now })
      .returning();
    if (more.length) await tx.insert(messageFiles).values(more.map((f, i) => ({ messageId: r.id, ...f, sortOrder: i })));
    if (root) await tx.update(chatMessages).set({ replyCount: sql`${chatMessages.replyCount} + 1`, lastReplyAt: now, updatedAt: now }).where(eq(chatMessages.id, root.id));
    await tx.update(channels).set({ updatedAt: now }).where(eq(channels.id, input.channel));
    return r;
  });
  const dto = await hydrateOne(row, actor.adminId);
  await emit(channelScope(input.channel), "message", { message: { ...dto, saved: false } });
  if (root) await emitMessage(root.id);
  if (!root) await markRead(actor.adminId, input.channel, now);
  await notifyForMessage(actor, row, root, mentions);
  if (links.length) void previewLater(row.id, links);
  return { ok: true as const, message: dto };
}

/** Outside link previews are fetched after the send returns; the message is re-sent when they are ready. */
async function previewLater(messageId: string, links: string[]) {
  if (process.env.VITEST) return;
  try {
    if (await fetchExternalPreviews(links)) await emitMessage(messageId);
  } catch {}
}

// ---------- Who hears about a message ----------

async function settingsFor(channelId: string, ids: string[]) {
  if (!ids.length) return new Map<string, { level: string; muted: boolean }>();
  const d = await db();
  const rows = await d.select().from(channelSettings).where(and(eq(channelSettings.channelId, channelId), inArray(channelSettings.adminId, ids)));
  const now = new Date();
  return new Map(rows.map((r) => [r.adminId, { level: r.level, muted: !!r.mutedUntil && r.mutedUntil > now }]));
}

/** The people a set of mentions points at, limited to those who can read the conversation. */
export async function mentionRecipients(channelId: string, mentions: Mention[], senderId: string) {
  const members = new Set(await memberIdsOf(channelId));
  const c = await ensureChannelRow(channelId);
  const isPublic = c?.kind === "public";
  const d = await db();
  const out = new Set<string>();
  const readable = async (ids: string[]) => {
    if (!ids.length) return [];
    const active = await d.select({ id: adminUsers.id }).from(adminUsers).where(and(inArray(adminUsers.id, ids), eq(adminUsers.active, true)));
    // Public channels: anyone in Studio can read, but only members are pinged by @channel/@here; people and groups are pinged anyway.
    return active.map((a) => a.id).filter((id) => isPublic || members.has(id));
  };
  for (const m of mentions) {
    if (m.kind === "user" && m.id) for (const id of await readable([m.id])) out.add(id);
    else if (m.kind === "group" && m.handle) for (const id of await readable((await resolveHandle(m.handle)) ?? [])) out.add(id);
    else if (m.kind === "channel") for (const id of members) out.add(id);
    else if (m.kind === "here") {
      const rows = members.size ? await d.select().from(presence).where(inArray(presence.adminId, [...members])) : [];
      const now = Date.now();
      for (const p of rows) if (p.status !== "away" && now - p.lastSeenAt.getTime() < ONLINE_WINDOW_MS) out.add(p.adminId);
    }
  }
  out.delete(senderId);
  return [...out];
}

async function notifyForMessage(actor: TeamActor, m: Row, root: Row | null, mentions: Mention[]) {
  try {
    const d = await db();
    const [me] = await d.select({ name: adminUsers.name }).from(adminUsers).where(eq(adminUsers.id, actor.adminId));
    const who = me?.name ?? "Someone";
    const preview = plainText(m.body).slice(0, 160) || (m.fileName ? `File: ${m.fileName}` : "");
    const link = `/admin/chat?c=${encodeURIComponent(m.channel)}${root ? `&t=${root.id}` : ""}#m-${m.id}`;
    const c = await ensureChannelRow(m.channel);
    const where = c?.kind === "dm" ? "a direct message" : c?.kind === "group" ? "a group chat" : `#${c?.name ?? "chat"}`;

    const mentioned = await mentionRecipients(m.channel, mentions, actor.adminId);
    const settings = await settingsFor(m.channel, mentioned);
    const pinged = mentioned.filter((id) => settings.get(id)?.level !== "nothing" && !settings.get(id)?.muted);
    if (pinged.length) await notify(pinged, { kind: "mention", title: `${who} mentioned you in ${where}`, body: preview, link });

    if (root) {
      const earlier = await d.selectDistinct({ id: chatMessages.senderId }).from(chatMessages).where(and(eq(chatMessages.parentId, root.id), isNull(chatMessages.deletedAt)));
      const followers = [...new Set([root.senderId, ...earlier.map((e) => e.id)])].filter((id) => id !== actor.adminId && !pinged.includes(id));
      const s = await settingsFor(m.channel, followers);
      const ok = followers.filter((id) => s.get(id)?.level !== "nothing" && !s.get(id)?.muted);
      if (ok.length) await notify(ok, { kind: "reply", title: `${who} replied in a thread in ${where}`, body: preview, link });
    }

    // Direct messages and group chats: a push (no Activity item; the unread badge already shows them).
    if (!root && (c?.kind === "dm" || c?.kind === "group")) {
      const others = (await memberIdsOf(m.channel)).filter((id) => id !== actor.adminId && !pinged.includes(id));
      const s = await settingsFor(m.channel, others);
      const ok = others.filter((id) => s.get(id)?.level !== "nothing" && !s.get(id)?.muted);
      if (ok.length) await pushToPeople(ok, { title: c.kind === "dm" ? who : `${who} in a group chat`, body: preview, link, tag: `chat-${m.channel}` });
    }
  } catch (e) {
    console.error("message notifications failed", e);
  }
}

// ---------- Reading ----------

/**
 * A conversation: the latest 150 top-level messages (thread replies live in their thread), or (with `since`) every
 * message sent, edited, deleted or restored after that moment. Opening a conversation (no `since`) marks it read; a
 * poll never does, so a message that arrives while the tab is in the background stays unread (see markSeen).
 */
export async function channelMessages(actor: TeamActor, channel: string, since?: Date | null) {
  const problem = await checkChannel(actor, channel);
  if (problem) return { ok: false as const, error: problem };
  const d = await db();
  const now = new Date();
  let rows;
  if (since) {
    rows = await d
      .select()
      .from(chatMessages)
      .where(and(eq(chatMessages.channel, channel), gt(chatMessages.updatedAt, new Date(since.getTime() - OVERLAP_MS))))
      .orderBy(asc(chatMessages.createdAt))
      .limit(500);
  } else {
    rows = (
      await d
        .select()
        .from(chatMessages)
        .where(and(eq(chatMessages.channel, channel), isNull(chatMessages.parentId), or(isNull(chatMessages.deletedAt), gt(chatMessages.replyCount, 0))))
        .orderBy(desc(chatMessages.createdAt))
        .limit(150)
    ).reverse();
    await markRead(actor.adminId, channel, now);
  }
  return { ok: true as const, now: now.toISOString(), messages: await hydrate(rows, actor.adminId) };
}

/** A thread: its first message and every reply. */
export async function threadMessages(actor: TeamActor, rootId: string) {
  if (!isUuid(rootId)) return { ok: false as const, error: "That thread doesn't exist." };
  const d = await db();
  const [root] = await d.select().from(chatMessages).where(eq(chatMessages.id, rootId));
  if (!root || root.parentId || !(await canRead(actor.adminId, root.channel))) return { ok: false as const, error: "That thread doesn't exist." };
  const replies = await d.select().from(chatMessages).where(and(eq(chatMessages.parentId, rootId), isNull(chatMessages.deletedAt))).orderBy(asc(chatMessages.createdAt)).limit(500);
  return { ok: true as const, root: (await hydrate([root], actor.adminId))[0], replies: await hydrate(replies, actor.adminId) };
}

export async function markRead(adminId: string, channel: string, at = new Date()) {
  const d = await db();
  await d.insert(chatReads).values({ adminId, channel, lastReadAt: at }).onConflictDoUpdate({ target: [chatReads.adminId, chatReads.channel], set: { lastReadAt: at } });
}

/** The browser says the person has seen a conversation up to now (it is visible, focused and scrolled to the end). */
export async function markSeen(actor: TeamActor, channel: string, at = new Date()) {
  if (!(await canRead(actor.adminId, channel))) return { ok: false as const, error: "You can't open that conversation." };
  await markRead(actor.adminId, channel, at);
  await emit(userScope(actor.adminId), "seen", { channel, at: at.toISOString() });
  return { ok: true as const };
}

/** Conversations this person muted or set to "nothing": they get no badge. */
async function quietChannels(adminId: string) {
  const d = await db();
  const now = new Date();
  const rows = await d.select().from(channelSettings).where(eq(channelSettings.adminId, adminId));
  return rows.filter((r) => r.level === "nothing" || (r.mutedUntil && r.mutedUntil > now)).map((r) => r.channelId);
}

/**
 * Unread top-level messages per conversation this person is in: others' messages after they last read it, in the
 * public channels they joined, their private channels and group chats, and their one-to-one chats. Muted
 * conversations are left out. Thread replies are announced in Activity instead.
 */
export async function unreadByChannel(adminId: string): Promise<Record<string, number>> {
  const d = await db();
  const quiet = await quietChannels(adminId);
  const rows = await d
    .select({ channel: chatMessages.channel, n: count() })
    .from(chatMessages)
    .innerJoin(channelMembers, and(eq(channelMembers.channelId, chatMessages.channel), eq(channelMembers.adminId, adminId)))
    .leftJoin(chatReads, and(eq(chatReads.channel, chatMessages.channel), eq(chatReads.adminId, adminId)))
    .where(
      and(
        ne(chatMessages.senderId, adminId),
        isNull(chatMessages.deletedAt),
        isNull(chatMessages.parentId),
        quiet.length ? notInArray(chatMessages.channel, quiet) : undefined,
        or(isNull(chatReads.lastReadAt), gt(chatMessages.createdAt, chatReads.lastReadAt)),
      ),
    )
    .groupBy(chatMessages.channel);
  return Object.fromEntries(rows.map((r) => [r.channel, Number(r.n)]));
}

/** A file on a message that this person may open (for /api/admin/chat/file). `fileId` "legacy" (or none) = the first file. */
export async function chatFile(actor: TeamActor, messageId: string, fileId?: string | null) {
  if (!isUuid(messageId)) return null;
  const d = await db();
  const [m] = await d.select().from(chatMessages).where(eq(chatMessages.id, messageId));
  if (!m || m.deletedAt || !(await canRead(actor.adminId, m.channel))) return null;
  if (fileId && fileId !== "legacy") {
    if (!isUuid(fileId)) return null;
    const [f] = await d.select().from(messageFiles).where(and(eq(messageFiles.id, fileId), eq(messageFiles.messageId, m.id)));
    return f ? { fileKey: f.fileKey, fileName: f.fileName, isImage: f.isImage } : null;
  }
  return m.fileKey ? { fileKey: m.fileKey, fileName: m.fileName, isImage: m.isImage } : null;
}

// ---------- Changing messages ----------

async function loadMessage(actor: TeamActor, messageId: string) {
  if (!isUuid(messageId)) return null;
  const d = await db();
  const [m] = await d.select().from(chatMessages).where(eq(chatMessages.id, messageId));
  if (!m || !(await canRead(actor.adminId, m.channel))) return null;
  return m;
}

/** Edits your own message. The text before the edit is kept in its history. New mentions are notified. */
export async function editMessage(actor: TeamActor, messageId: string, newBody: string) {
  const m = await loadMessage(actor, messageId);
  if (!m || m.deletedAt) return { ok: false as const, error: "Message not found." };
  if (m.senderId !== actor.adminId) return { ok: false as const, error: "You can only edit your own messages." };
  const body = (newBody ?? "").replace(/\r/g, "").trim();
  if (body.length > CHAT_MAX_MESSAGE) return { ok: false as const, error: `Messages can be up to ${CHAT_MAX_MESSAGE} characters.` };
  if (!body && !m.fileKey) return { ok: false as const, error: "A message can't be empty. Delete it instead." };
  if (body === m.body) return { ok: true as const };
  const d = await db();
  const now = new Date();
  const mentions = storedMentions(body);
  const before = new Set(m.mentions.map((x) => `${x.kind}:${x.id ?? x.handle ?? ""}`));
  const added = mentions.filter((x) => !before.has(`${x.kind}:${x.id ?? x.handle ?? ""}`));
  const links = extractUrls(body);
  await d.transaction(async (tx) => {
    await tx.insert(messageEdits).values({ messageId: m.id, body: m.body, editedById: actor.adminId, editedAt: now });
    await tx.update(chatMessages).set({ body, mentions, links, editedAt: now, updatedAt: now }).where(eq(chatMessages.id, m.id));
  });
  await emitMessage(m.id);
  if (added.length) {
    const root = m.parentId ? ((await d.select().from(chatMessages).where(eq(chatMessages.id, m.parentId)))[0] ?? null) : null;
    await notifyForMessage(actor, { ...m, body }, root, added);
  }
  if (links.length) void previewLater(m.id, links);
  return { ok: true as const };
}

/** Earlier versions of a message, newest first. Members see the history of a live message; only admins see a deleted one. */
export async function messageHistory(actor: TeamActor, messageId: string) {
  const m = await loadMessage(actor, messageId);
  if (!m) return { ok: false as const, error: "Message not found." };
  if (m.deletedAt && actor.role !== "admin") return { ok: false as const, error: "Only admins can see a deleted message." };
  const d = await db();
  const edits = await d.select().from(messageEdits).where(eq(messageEdits.messageId, m.id)).orderBy(desc(messageEdits.editedAt));
  return {
    ok: true as const,
    current: { body: m.body, at: (m.editedAt ?? m.createdAt).toISOString(), deletedAt: m.deletedAt?.toISOString() ?? null },
    versions: edits.map((e) => ({ body: e.body, replacedAt: e.editedAt.toISOString(), by: e.editedById })),
  };
}

/** Adds or removes your reaction. Viewers react too (it changes no record of the workspace). */
export async function toggleReaction(actor: TeamActor, messageId: string, emoji: string) {
  const m = await loadMessage(actor, messageId);
  if (!m || m.deletedAt) return { ok: false as const, error: "Message not found." };
  const e = String(emoji ?? "").trim();
  if (!e || e.length > 16 || /[\s<>]/.test(e)) return { ok: false as const, error: "Pick an emoji." };
  const d = await db();
  const gone = await d.delete(reactions).where(and(eq(reactions.messageId, m.id), eq(reactions.adminId, actor.adminId), eq(reactions.emoji, e))).returning();
  if (!gone.length) {
    await d.insert(reactions).values({ messageId: m.id, adminId: actor.adminId, emoji: e }).onConflictDoNothing();
    if (m.senderId !== actor.adminId) {
      const [me] = await d.select({ name: adminUsers.name }).from(adminUsers).where(eq(adminUsers.id, actor.adminId));
      const s = await settingsFor(m.channel, [m.senderId]);
      if (s.get(m.senderId)?.level !== "nothing")
        await notify([m.senderId], { kind: "reaction", title: `${me?.name ?? "Someone"} reacted ${e} to your message`, body: plainText(m.body).slice(0, 120), link: `/admin/chat?c=${encodeURIComponent(m.channel)}${m.parentId ? `&t=${m.parentId}` : ""}#m-${m.id}` });
    }
  }
  await d.update(chatMessages).set({ updatedAt: new Date() }).where(eq(chatMessages.id, m.id));
  await emitMessage(m.id);
  return { ok: true as const, added: !gone.length };
}

/** Pins or unpins a message in its conversation (anyone who can change records). */
export async function togglePin(actor: TeamActor, messageId: string) {
  if (!canEdit(actor.role)) return { ok: false as const, error: "Viewers can't pin messages." };
  const m = await loadMessage(actor, messageId);
  if (!m || m.deletedAt) return { ok: false as const, error: "Message not found." };
  await ensureChannelRow(m.channel);
  const d = await db();
  const gone = await d.delete(pins).where(and(eq(pins.channelId, m.channel), eq(pins.messageId, m.id))).returning();
  if (!gone.length) await d.insert(pins).values({ channelId: m.channel, messageId: m.id, pinnedById: actor.adminId });
  await d.update(chatMessages).set({ updatedAt: new Date() }).where(eq(chatMessages.id, m.id));
  await emitMessage(m.id);
  return { ok: true as const, pinned: !gone.length };
}

export async function listPins(actor: TeamActor, channel: string) {
  if (!(await canRead(actor.adminId, channel))) return { ok: false as const, error: "You can't open that conversation." };
  const d = await db();
  const rows = await d
    .select({ m: chatMessages })
    .from(pins)
    .innerJoin(chatMessages, eq(chatMessages.id, pins.messageId))
    .where(and(eq(pins.channelId, channel), isNull(chatMessages.deletedAt)))
    .orderBy(desc(pins.createdAt));
  return { ok: true as const, messages: await hydrate(rows.map((r) => r.m), actor.adminId) };
}

/** Saves or un-saves a message to your own list. */
export async function toggleSaved(actor: TeamActor, messageId: string) {
  const m = await loadMessage(actor, messageId);
  if (!m) return { ok: false as const, error: "Message not found." };
  const d = await db();
  const gone = await d.delete(savedItems).where(and(eq(savedItems.adminId, actor.adminId), eq(savedItems.messageId, m.id))).returning();
  if (!gone.length) await d.insert(savedItems).values({ adminId: actor.adminId, messageId: m.id });
  return { ok: true as const, saved: !gone.length };
}

/** Your saved messages that you can still read. */
export async function listSaved(actor: TeamActor) {
  const d = await db();
  const rows = await d
    .select({ m: chatMessages })
    .from(savedItems)
    .innerJoin(chatMessages, eq(chatMessages.id, savedItems.messageId))
    .where(and(eq(savedItems.adminId, actor.adminId), isNull(chatMessages.deletedAt)))
    .orderBy(desc(savedItems.createdAt))
    .limit(200);
  const ok = [];
  for (const r of rows) if (await canRead(actor.adminId, r.m.channel)) ok.push(r.m);
  return { ok: true as const, messages: await hydrate(ok, actor.adminId) };
}

// ---------- Bookmarks (links kept at the top of a channel) ----------

export async function listBookmarks(actor: TeamActor, channel: string) {
  if (!(await canRead(actor.adminId, channel))) return { ok: false as const, error: "You can't open that conversation." };
  const d = await db();
  const rows = await d.select().from(channelBookmarks).where(eq(channelBookmarks.channelId, channel)).orderBy(asc(channelBookmarks.sortOrder), asc(channelBookmarks.createdAt));
  const cards = await resolveCards(rows.map((r) => r.url));
  return { ok: true as const, bookmarks: rows.map((r) => ({ id: r.id, title: r.title, url: r.url, card: cards.get(r.url) ?? null })) };
}

export async function addBookmark(actor: TeamActor, channel: string, input: { title: string; url: string }) {
  if (!canEdit(actor.role)) return { ok: false as const, error: "Viewers can't add bookmarks." };
  const problem = await checkChannel(actor, channel, true);
  if (problem) return { ok: false as const, error: problem };
  const url = String(input.url ?? "").trim();
  if (!/^(https?:\/\/|\/admin\/)/.test(url) || url.length > 2000) return { ok: false as const, error: "Paste a link that starts with https:// or /admin/." };
  const title = String(input.title ?? "").trim().slice(0, 80) || url.replace(/^https?:\/\//, "").slice(0, 80);
  const d = await db();
  const [{ n }] = await d.select({ n: count() }).from(channelBookmarks).where(eq(channelBookmarks.channelId, channel));
  if (n >= 30) return { ok: false as const, error: "A channel can keep up to 30 bookmarks." };
  const [row] = await d.insert(channelBookmarks).values({ channelId: channel, title, url, createdById: actor.adminId, sortOrder: n }).returning();
  await emit(channelScope(channel), "bookmarks", { channel });
  return { ok: true as const, id: row.id };
}

export async function removeBookmark(actor: TeamActor, bookmarkId: string) {
  if (!canEdit(actor.role) || !isUuid(bookmarkId)) return { ok: false as const, error: "Not possible." };
  const d = await db();
  const [b] = await d.select().from(channelBookmarks).where(eq(channelBookmarks.id, bookmarkId));
  if (!b || !(await canRead(actor.adminId, b.channelId))) return { ok: false as const, error: "Bookmark not found." };
  await d.delete(channelBookmarks).where(eq(channelBookmarks.id, b.id));
  await emit(channelScope(b.channelId), "bookmarks", { channel: b.channelId });
  return { ok: true as const };
}

// ---------- Per-channel notification settings ----------

export const NOTIFY_LEVELS = ["all", "mentions", "nothing"] as const;
export type NotifyLevel = (typeof NOTIFY_LEVELS)[number];

export async function getChannelSetting(adminId: string, channel: string) {
  const d = await db();
  const [r] = await d.select().from(channelSettings).where(and(eq(channelSettings.adminId, adminId), eq(channelSettings.channelId, channel)));
  return { level: (r?.level ?? "all") as NotifyLevel, mutedUntil: r?.mutedUntil?.toISOString() ?? null };
}

export async function setChannelSetting(actor: TeamActor, channel: string, input: { level?: string; mutedUntil?: Date | null }) {
  if (!(await canRead(actor.adminId, channel))) return { ok: false as const, error: "You can't open that conversation." };
  if (input.level !== undefined && !NOTIFY_LEVELS.includes(input.level as NotifyLevel)) return { ok: false as const, error: "Choose all, mentions or nothing." };
  await ensureChannelRow(channel);
  const d = await db();
  const set = { ...(input.level !== undefined ? { level: input.level } : {}), ...(input.mutedUntil !== undefined ? { mutedUntil: input.mutedUntil } : {}) };
  await d.insert(channelSettings).values({ adminId: actor.adminId, channelId: channel, ...set }).onConflictDoUpdate({ target: [channelSettings.adminId, channelSettings.channelId], set });
  await emit(userScope(actor.adminId), "settings", { channel });
  return { ok: true as const, ...(await getChannelSetting(actor.adminId, channel)) };
}

// ---------- Typing ----------

export async function typing(actor: TeamActor, channel: string, parentId?: string | null) {
  if (!(await canRead(actor.adminId, channel))) return { ok: false as const };
  await emit(channelScope(channel), "typing", { adminId: actor.adminId, channel, parentId: parentId && isUuid(parentId) ? parentId : null });
  return { ok: true as const };
}

// ---------- Deleting ----------

/** Deletes a message (its sender, or an admin). It moves to Recently deleted, where admins can restore it. */
export async function deleteMessage(actor: TeamActor, messageId: string) {
  if (!isUuid(messageId)) return { ok: false as const, error: "Message not found." };
  const d = await db();
  const [m] = await d.select().from(chatMessages).where(eq(chatMessages.id, messageId));
  if (!m || m.deletedAt) return { ok: true as const };
  if (m.senderId !== actor.adminId && actor.role !== "admin") return { ok: false as const, error: "You can only delete your own messages." };
  const now = new Date();
  const [me] = await d.select({ name: adminUsers.name }).from(adminUsers).where(eq(adminUsers.id, actor.adminId));
  const names = new Map((await d.select({ id: adminUsers.id, name: adminUsers.name }).from(adminUsers)).map((u) => [u.id, u.name]));
  const channelNames = new Map((await d.select({ id: channels.id, name: channels.name }).from(channels)).map((c) => [c.id, c.name]));
  await d.transaction(async (tx) => {
    await tx.update(chatMessages).set({ deletedAt: now, updatedAt: now }).where(eq(chatMessages.id, m.id));
    if (m.parentId) await tx.update(chatMessages).set({ replyCount: sql`greatest(${chatMessages.replyCount} - 1, 0)`, updatedAt: now }).where(eq(chatMessages.id, m.parentId));
    await tx.insert(trash).values({
      kind: "message",
      title: m.fileName ? `File: ${m.fileName}` : m.body.length > 80 ? `${m.body.slice(0, 80)}…` : m.body || "Message",
      detail: `${channelLabel(m.channel, names, channelNames)} · sent by ${names.get(m.senderId) ?? "a teammate"}`,
      payload: { messageId: m.id },
      deletedById: actor.adminId,
      deletedByName: me?.name ?? actor.email,
      deletedAt: now,
      purgeAfter: new Date(now.getTime() + TRASH_DAYS * 86400_000),
    });
    await emit(channelScope(m.channel), "message", { message: messageDTO({ ...m, deletedAt: now }) }, tx);
  });
  if (m.parentId) await emitMessage(m.parentId);
  return { ok: true as const };
}

/** Public channel ids whose unread count should show even before someone joined: none (joining is explicit). */
export const unreadScopeSql = sql`true`;
