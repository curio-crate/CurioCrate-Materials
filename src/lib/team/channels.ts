import "server-only";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "@/db";
import { adminUsers, auditLog, channelMembers, channels, chatReads } from "@/db/schema";
import { ensureDefaultChannels } from "@/db/seed";
import { canEdit, tierOf } from "../auth/roles";
import { ALL_SCOPE, channelScope, emit, userScope } from "./events";
import { dmChannel, dmMembers, isPublicChannel, type ChannelDTO, type ChannelKind } from "./shared";
import type { TeamActor } from "./tasks";

// Conversations (docs/workspace/00-audit.md 1.2 and 5, PR 1a/1b). Public channels are open to everyone in Studio;
// a member row in a public channel means "joined" (it is listed in the sidebar and counted as unread). Private
// channels and group chats are members-only. One-to-one chats keep their original "dm:<a>:<b>" id, so every message
// and read marker written before channels were rows still belongs to its conversation.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_CHANNEL_NAME = 60;
export const MAX_GROUP_MEMBERS = 25;

type ChannelRow = typeof channels.$inferSelect;

async function log(actor: TeamActor, action: string, channelId: string, details: Record<string, unknown> = {}) {
  const d = await db();
  await d.insert(auditLog).values({ actorEmail: actor.email, action, targetType: "channel", targetId: channelId, details });
}

async function activeAdminIds(ids: string[]) {
  if (!ids.length) return [];
  const d = await db();
  return (await d.select({ id: adminUsers.id }).from(adminUsers).where(and(inArray(adminUsers.id, ids), eq(adminUsers.active, true)))).map((r) => r.id);
}

export async function memberIdsOf(channelId: string) {
  const d = await db();
  return (await d.select({ id: channelMembers.adminId }).from(channelMembers).where(eq(channelMembers.channelId, channelId)).orderBy(asc(channelMembers.joinedAt))).map((r) => r.id);
}

/** A channel row, creating the row for a one-to-one chat id the first time it is used (those ids predate the table). */
export async function ensureChannelRow(channelId: string): Promise<ChannelRow | null> {
  const d = await db();
  const [row] = await d.select().from(channels).where(eq(channels.id, channelId));
  if (row) return row;
  if (isPublicChannel(channelId)) {
    await ensureDefaultChannels(d);
    const [made] = await d.select().from(channels).where(eq(channels.id, channelId));
    return made ?? null;
  }
  const m = dmMembers(channelId);
  if (!m) return null;
  const people = await activeAdminIds(m);
  if (people.length !== 2) return null;
  return ensureDmChannel(m[0], m[1]);
}

/** The one-to-one chat between two people (created on first use). */
export async function ensureDmChannel(a: string, b: string): Promise<ChannelRow | null> {
  if (!UUID.test(a) || !UUID.test(b) || a === b) return null;
  const id = dmChannel(a, b);
  const d = await db();
  const [existing] = await d.select().from(channels).where(eq(channels.id, id));
  if (existing) return existing;
  const people = await activeAdminIds([a, b]);
  if (people.length !== 2) return null;
  const [row] = await d.insert(channels).values({ id, kind: "dm", name: "Direct message" }).onConflictDoNothing().returning();
  await d.insert(channelMembers).values([a, b].map((adminId) => ({ channelId: id, adminId }))).onConflictDoNothing();
  if (row) return row;
  const [again] = await d.select().from(channels).where(eq(channels.id, id));
  return again ?? null;
}

/** Puts a (new) Studio account into the public channels. */
export async function joinDefaultChannels(adminId: string) {
  const d = await db();
  await ensureDefaultChannels(d);
  const pub = await d.select({ id: channels.id }).from(channels).where(and(eq(channels.kind, "public"), isNull(channels.archivedAt)));
  if (pub.length) await d.insert(channelMembers).values(pub.map((c) => ({ channelId: c.id, adminId }))).onConflictDoNothing();
}

export async function isMember(adminId: string, channelId: string) {
  const d = await db();
  const [m] = await d.select({ a: channelMembers.adminId }).from(channelMembers).where(and(eq(channelMembers.channelId, channelId), eq(channelMembers.adminId, adminId)));
  return !!m;
}

/** May this person read the conversation? Public: always. Everything else: members only. */
export async function canRead(adminId: string, channelId: string) {
  const c = await ensureChannelRow(channelId);
  if (!c) return false;
  if (c.kind === "public") return true;
  return isMember(adminId, channelId);
}

/** The event scopes this person's stream may receive: their channels, their own scope, and everyone's. */
export async function scopesFor(adminId: string) {
  const d = await db();
  const mine = await d.select({ id: channelMembers.channelId }).from(channelMembers).where(eq(channelMembers.adminId, adminId));
  const pub = await d.select({ id: channels.id }).from(channels).where(eq(channels.kind, "public"));
  const ids = new Set([...mine.map((m) => m.id), ...pub.map((p) => p.id)]);
  return [ALL_SCOPE, userScope(adminId), ...[...ids].map(channelScope)];
}

const toDTO = (c: ChannelRow, memberIds: string[], joined: boolean): ChannelDTO => ({
  id: c.id,
  kind: c.kind as ChannelKind,
  name: c.name,
  topic: c.topic,
  purpose: c.purpose,
  memberIds,
  archived: !!c.archivedAt,
  joined,
});

/**
 * Conversations for the sidebar: every public channel (joined or not), the private channels and group chats this
 * person is in, and their one-to-one chats that have messages. Archived channels are included (flagged) so old
 * conversations stay readable.
 */
export async function listChannelsFor(adminId: string) {
  const d = await db();
  await ensureDefaultChannels(d);
  const mine = await d.select({ id: channelMembers.channelId }).from(channelMembers).where(eq(channelMembers.adminId, adminId));
  const mineIds = new Set(mine.map((m) => m.id));
  const rows = await d
    .select()
    .from(channels)
    .where(mineIds.size ? or(eq(channels.kind, "public"), inArray(channels.id, [...mineIds])) : eq(channels.kind, "public"))
    .orderBy(asc(channels.kind), asc(channels.name));
  const members = rows.length ? await d.select().from(channelMembers).where(inArray(channelMembers.channelId, rows.map((r) => r.id))) : [];
  const byChannel = new Map<string, string[]>();
  for (const m of members) byChannel.set(m.channelId, [...(byChannel.get(m.channelId) ?? []), m.adminId]);
  return rows.map((c) => toDTO(c, byChannel.get(c.id) ?? [], mineIds.has(c.id)));
}

/** Every public channel, to browse and join: joined flag and member count, archived ones last. */
export async function browseChannels(adminId: string) {
  const d = await db();
  await ensureDefaultChannels(d);
  const rows = await d.select().from(channels).where(eq(channels.kind, "public")).orderBy(asc(channels.name));
  const members = rows.length ? await d.select().from(channelMembers).where(inArray(channelMembers.channelId, rows.map((r) => r.id))) : [];
  const by = new Map<string, string[]>();
  for (const m of members) by.set(m.channelId, [...(by.get(m.channelId) ?? []), m.adminId]);
  return rows
    .map((c) => ({ ...toDTO(c, by.get(c.id) ?? [], (by.get(c.id) ?? []).includes(adminId)), members: (by.get(c.id) ?? []).length }))
    .sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name));
}

export async function getChannel(adminId: string, channelId: string): Promise<ChannelDTO | null> {
  const c = await ensureChannelRow(channelId);
  if (!c || !(await canRead(adminId, channelId))) return null;
  const ids = await memberIdsOf(channelId);
  return toDTO(c, ids, ids.includes(adminId));
}

// ---------- Creating and managing channels ----------

const cleanName = (s: string) => s.trim().replace(/\s+/g, " ").slice(0, MAX_CHANNEL_NAME);

/** Anyone who can change records (Creator and up) creates a public or private channel and is its first owner. */
export async function createChannel(actor: TeamActor, input: { name: string; kind: "public" | "private"; topic?: string; purpose?: string; memberIds?: string[] }) {
  if (!canEdit(actor.role)) return { ok: false as const, error: "Viewers can't create channels." };
  const name = cleanName(input.name);
  if (name.length < 2) return { ok: false as const, error: "Give the channel a name (at least 2 characters)." };
  if (input.kind !== "public" && input.kind !== "private") return { ok: false as const, error: "Choose public or private." };
  const d = await db();
  const [clash] = await d
    .select({ id: channels.id })
    .from(channels)
    .where(and(inArray(channels.kind, ["public", "private"]), sql`lower(${channels.name}) = ${name.toLowerCase()}`, isNull(channels.archivedAt)));
  if (clash) return { ok: false as const, error: "A channel with that name already exists." };
  const id = randomUUID();
  const extra = (await activeAdminIds((input.memberIds ?? []).filter((m) => m !== actor.adminId))).slice(0, 200);
  await d.transaction(async (tx) => {
    await tx.insert(channels).values({ id, kind: input.kind, name, topic: (input.topic ?? "").trim().slice(0, 250), purpose: (input.purpose ?? "").trim().slice(0, 250), createdById: actor.adminId });
    await tx.insert(channelMembers).values([{ channelId: id, adminId: actor.adminId, role: "owner" }, ...extra.map((adminId) => ({ channelId: id, adminId }))]);
    await emit(input.kind === "public" ? ALL_SCOPE : channelScope(id), "channel", { id, action: "created", by: actor.adminId }, tx);
    for (const m of extra) await emit(userScope(m), "channel", { id, action: "added" }, tx);
  });
  await log(actor, "channel.create", id, { name, kind: input.kind, members: extra.length + 1 });
  return { ok: true as const, id };
}

/** A group chat for three or more people (two people use the one-to-one chat). Same people twice = same chat. */
export async function createGroupDm(actor: TeamActor, memberIds: string[]) {
  const people = [...new Set([actor.adminId, ...memberIds])];
  if (people.length < 3) return { ok: false as const, error: "Pick at least two other people (or open a direct message)." };
  if (people.length > MAX_GROUP_MEMBERS) return { ok: false as const, error: `Group chats can have up to ${MAX_GROUP_MEMBERS} people.` };
  const active = await activeAdminIds(people);
  if (active.length !== people.length) return { ok: false as const, error: "Someone in that list no longer has a Studio account." };
  const d = await db();
  // Reuse an existing group with exactly these people.
  const groups = await d.select({ id: channels.id }).from(channels).where(eq(channels.kind, "group"));
  if (groups.length) {
    const rows = await d.select().from(channelMembers).where(inArray(channelMembers.channelId, groups.map((g) => g.id)));
    const key = [...people].sort().join(",");
    const byChannel = new Map<string, string[]>();
    for (const r of rows) byChannel.set(r.channelId, [...(byChannel.get(r.channelId) ?? []), r.adminId]);
    for (const [id, ids] of byChannel) if ([...ids].sort().join(",") === key) return { ok: true as const, id };
  }
  const id = randomUUID();
  await d.transaction(async (tx) => {
    await tx.insert(channels).values({ id, kind: "group", name: "Group chat", createdById: actor.adminId });
    await tx.insert(channelMembers).values(people.map((adminId) => ({ channelId: id, adminId, role: adminId === actor.adminId ? "owner" : "member" })));
    for (const m of people) await emit(userScope(m), "channel", { id, action: m === actor.adminId ? "created" : "added" }, tx);
  });
  await log(actor, "channel.group", id, { members: people.length });
  return { ok: true as const, id };
}

async function ownerOrStaff(actor: TeamActor, channelId: string) {
  if (actor.role === "admin" || tierOf(actor.role) === "staff") return true;
  const d = await db();
  const [m] = await d.select({ role: channelMembers.role }).from(channelMembers).where(and(eq(channelMembers.channelId, channelId), eq(channelMembers.adminId, actor.adminId)));
  return m?.role === "owner";
}

/** Joins a public channel yourself. */
export async function joinChannel(actor: TeamActor, channelId: string) {
  const c = await ensureChannelRow(channelId);
  if (!c || c.kind !== "public" || c.archivedAt) return { ok: false as const, error: "That channel can't be joined." };
  const d = await db();
  await d.insert(channelMembers).values({ channelId, adminId: actor.adminId }).onConflictDoNothing();
  await emit(channelScope(channelId), "members", { id: channelId, joined: [actor.adminId] });
  return { ok: true as const };
}

/** Leaves a channel (public, private or group). One-to-one chats can't be left; #Everyone can't be left either. */
export async function leaveChannel(actor: TeamActor, channelId: string) {
  const c = await ensureChannelRow(channelId);
  if (!c || c.kind === "dm" || c.id === "all") return { ok: false as const, error: "You can't leave this conversation." };
  const d = await db();
  await d.delete(channelMembers).where(and(eq(channelMembers.channelId, channelId), eq(channelMembers.adminId, actor.adminId)));
  await emit(channelScope(channelId), "members", { id: channelId, left: [actor.adminId] });
  return { ok: true as const };
}

/** Adds people to a channel or group chat: any member of a public channel, owners (or staff and admins) of a private one. */
export async function addMembers(actor: TeamActor, channelId: string, memberIds: string[]) {
  const c = await ensureChannelRow(channelId);
  if (!c || c.kind === "dm" || c.archivedAt) return { ok: false as const, error: "People can't be added to that conversation." };
  if (!(await canRead(actor.adminId, channelId))) return { ok: false as const, error: "You can't open that conversation." };
  if (c.kind !== "public" && !(await ownerOrStaff(actor, channelId))) return { ok: false as const, error: "Only the channel's owner (or a head or admin) adds people to a private channel." };
  const ids = await activeAdminIds(memberIds);
  if (!ids.length) return { ok: false as const, error: "Pick someone to add." };
  const d = await db();
  await d.transaction(async (tx) => {
    await tx.insert(channelMembers).values(ids.map((adminId) => ({ channelId, adminId }))).onConflictDoNothing();
    await emit(channelScope(channelId), "members", { id: channelId, joined: ids }, tx);
    for (const m of ids) await emit(userScope(m), "channel", { id: channelId, action: "added" }, tx);
  });
  await log(actor, "channel.add_members", channelId, { added: ids.length });
  return { ok: true as const, added: ids.length };
}

export async function removeMember(actor: TeamActor, channelId: string, memberId: string) {
  const c = await ensureChannelRow(channelId);
  if (!c || c.kind === "dm") return { ok: false as const, error: "Not possible for this conversation." };
  if (!(await ownerOrStaff(actor, channelId))) return { ok: false as const, error: "Only the channel's owner (or a head or admin) removes people." };
  const d = await db();
  await d.delete(channelMembers).where(and(eq(channelMembers.channelId, channelId), eq(channelMembers.adminId, memberId)));
  await emit(channelScope(channelId), "members", { id: channelId, left: [memberId] });
  await emit(userScope(memberId), "channel", { id: channelId, action: "removed" });
  await log(actor, "channel.remove_member", channelId, { member: memberId });
  return { ok: true as const };
}

export async function updateChannel(actor: TeamActor, channelId: string, input: { name?: string; topic?: string; purpose?: string }) {
  const c = await ensureChannelRow(channelId);
  if (!c || c.kind === "dm") return { ok: false as const, error: "Not possible for this conversation." };
  if (!(await canRead(actor.adminId, channelId)) || !canEdit(actor.role)) return { ok: false as const, error: "You can't change that channel." };
  if (c.kind !== "group" && isPublicChannel(c.id) && input.name !== undefined && cleanName(input.name) !== c.name) return { ok: false as const, error: "The original channels keep their names." };
  const patch: Partial<ChannelRow> = { updatedAt: new Date() };
  if (input.name !== undefined) {
    const name = cleanName(input.name);
    if (name.length < 2) return { ok: false as const, error: "Give the channel a name (at least 2 characters)." };
    patch.name = name;
  }
  if (input.topic !== undefined) patch.topic = input.topic.trim().slice(0, 250);
  if (input.purpose !== undefined) patch.purpose = input.purpose.trim().slice(0, 250);
  const d = await db();
  await d.update(channels).set(patch).where(eq(channels.id, channelId));
  await emit(c.kind === "public" ? ALL_SCOPE : channelScope(channelId), "channel", { id: channelId, action: "updated" });
  await log(actor, "channel.update", channelId, patch as Record<string, unknown>);
  return { ok: true as const };
}

/** Archives a channel (read-only, kept): owners, heads and admins. The original channels and one-to-one chats can't be archived. */
export async function archiveChannel(actor: TeamActor, channelId: string, archived: boolean) {
  const c = await ensureChannelRow(channelId);
  if (!c || c.kind === "dm" || isPublicChannel(c.id)) return { ok: false as const, error: "This conversation can't be archived." };
  if (!(await ownerOrStaff(actor, channelId))) return { ok: false as const, error: "Only the channel's owner (or a head or admin) archives it." };
  const d = await db();
  await d.update(channels).set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() }).where(eq(channels.id, channelId));
  await emit(c.kind === "public" ? ALL_SCOPE : channelScope(channelId), "channel", { id: channelId, action: archived ? "archived" : "unarchived" });
  await log(actor, archived ? "channel.archive" : "channel.unarchive", channelId);
  return { ok: true as const };
}

/** Forgets the read marker of a channel this person left (keeps chat_reads tidy). */
export async function forgetRead(adminId: string, channelId: string) {
  const d = await db();
  await d.delete(chatReads).where(and(eq(chatReads.adminId, adminId), eq(chatReads.channel, channelId)));
}
