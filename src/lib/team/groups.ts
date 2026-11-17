import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { adminUsers, auditLog, userGroupMembers, userGroups } from "@/db/schema";
import { asRole, departmentOf, tierOf, type Department } from "../auth/roles";
import { ALL_SCOPE, emit } from "./events";
import type { TeamActor } from "./tasks";

// User groups: named sets of people for @mentions ("@kit-team") and quick invites. Admins and heads (Staff) manage
// them. The two departments are not stored as groups: "@curriculum" and "@production" resolve from roles.

export const MAX_HANDLE = 32;
export const RESERVED_HANDLES = ["channel", "here", "everyone", "all", "curriculum", "production", "admins", "staff"];

export type GroupDTO = { id: string; handle: string; name: string; description: string; memberIds: string[] };

export const cleanHandle = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/^@/, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_HANDLE);

const canManage = (actor: TeamActor) => actor.role === "admin" || tierOf(actor.role) === "staff";

async function log(actor: TeamActor, action: string, groupId: string, details: Record<string, unknown> = {}) {
  const d = await db();
  await d.insert(auditLog).values({ actorEmail: actor.email, action, targetType: "user_group", targetId: groupId, details });
}

export async function listGroups(): Promise<GroupDTO[]> {
  const d = await db();
  const rows = await d.select().from(userGroups).orderBy(asc(userGroups.handle));
  const members = rows.length ? await d.select().from(userGroupMembers).where(inArray(userGroupMembers.groupId, rows.map((r) => r.id))) : [];
  const by = new Map<string, string[]>();
  for (const m of members) by.set(m.groupId, [...(by.get(m.groupId) ?? []), m.adminId]);
  return rows.map((r) => ({ id: r.id, handle: r.handle, name: r.name, description: r.description, memberIds: by.get(r.id) ?? [] }));
}

export async function createGroup(actor: TeamActor, input: { handle: string; name: string; description?: string; memberIds?: string[] }) {
  if (!canManage(actor)) return { ok: false as const, error: "Only admins and heads manage groups." };
  const handle = cleanHandle(input.handle || input.name);
  if (handle.length < 2) return { ok: false as const, error: "Give the group a handle (letters, digits and dashes)." };
  if (RESERVED_HANDLES.includes(handle)) return { ok: false as const, error: `@${handle} is reserved.` };
  const name = input.name.trim().slice(0, 80) || handle;
  const d = await db();
  const [clash] = await d.select({ id: userGroups.id }).from(userGroups).where(eq(userGroups.handle, handle));
  if (clash) return { ok: false as const, error: `@${handle} already exists.` };
  const members = input.memberIds?.length ? (await d.select({ id: adminUsers.id }).from(adminUsers).where(and(inArray(adminUsers.id, input.memberIds), eq(adminUsers.active, true)))).map((r) => r.id) : [];
  const [row] = await d.insert(userGroups).values({ handle, name, description: (input.description ?? "").trim().slice(0, 250), createdById: actor.adminId }).returning();
  if (members.length) await d.insert(userGroupMembers).values(members.map((adminId) => ({ groupId: row.id, adminId }))).onConflictDoNothing();
  await emit(ALL_SCOPE, "groups", { id: row.id, action: "created" });
  await log(actor, "group.create", row.id, { handle, members: members.length });
  return { ok: true as const, id: row.id, handle };
}

export async function updateGroup(actor: TeamActor, id: string, input: { name?: string; description?: string }) {
  if (!canManage(actor)) return { ok: false as const, error: "Only admins and heads manage groups." };
  const d = await db();
  const patch: Partial<typeof userGroups.$inferInsert> = {};
  if (input.name !== undefined) patch.name = input.name.trim().slice(0, 80);
  if (input.description !== undefined) patch.description = input.description.trim().slice(0, 250);
  const [row] = await d.update(userGroups).set(patch).where(eq(userGroups.id, id)).returning({ id: userGroups.id });
  if (!row) return { ok: false as const, error: "Group not found." };
  await emit(ALL_SCOPE, "groups", { id, action: "updated" });
  await log(actor, "group.update", id, patch);
  return { ok: true as const };
}

export async function setGroupMembers(actor: TeamActor, id: string, memberIds: string[]) {
  if (!canManage(actor)) return { ok: false as const, error: "Only admins and heads manage groups." };
  const d = await db();
  const [g] = await d.select({ id: userGroups.id }).from(userGroups).where(eq(userGroups.id, id));
  if (!g) return { ok: false as const, error: "Group not found." };
  const valid = memberIds.length ? (await d.select({ id: adminUsers.id }).from(adminUsers).where(inArray(adminUsers.id, memberIds))).map((r) => r.id) : [];
  await d.transaction(async (tx) => {
    await tx.delete(userGroupMembers).where(eq(userGroupMembers.groupId, id));
    if (valid.length) await tx.insert(userGroupMembers).values(valid.map((adminId) => ({ groupId: id, adminId })));
  });
  await emit(ALL_SCOPE, "groups", { id, action: "members" });
  await log(actor, "group.members", id, { members: valid.length });
  return { ok: true as const, members: valid.length };
}

export async function addGroupMember(actor: TeamActor, id: string, adminId: string) {
  if (!canManage(actor)) return { ok: false as const, error: "Only admins and heads manage groups." };
  const d = await db();
  const [u] = await d.select({ id: adminUsers.id }).from(adminUsers).where(eq(adminUsers.id, adminId));
  const [g] = await d.select({ id: userGroups.id }).from(userGroups).where(eq(userGroups.id, id));
  if (!u || !g) return { ok: false as const, error: "Not found." };
  await d.insert(userGroupMembers).values({ groupId: id, adminId }).onConflictDoNothing();
  await emit(ALL_SCOPE, "groups", { id, action: "members" });
  await log(actor, "group.add", id, { member: adminId });
  return { ok: true as const };
}

export async function removeGroupMember(actor: TeamActor, id: string, adminId: string) {
  if (!canManage(actor)) return { ok: false as const, error: "Only admins and heads manage groups." };
  const d = await db();
  await d.delete(userGroupMembers).where(and(eq(userGroupMembers.groupId, id), eq(userGroupMembers.adminId, adminId)));
  await emit(ALL_SCOPE, "groups", { id, action: "members" });
  await log(actor, "group.remove", id, { member: adminId });
  return { ok: true as const };
}

export async function deleteGroup(actor: TeamActor, id: string) {
  if (!canManage(actor)) return { ok: false as const, error: "Only admins and heads manage groups." };
  const d = await db();
  const [row] = await d.delete(userGroups).where(eq(userGroups.id, id)).returning({ handle: userGroups.handle });
  if (!row) return { ok: false as const, error: "Group not found." };
  await emit(ALL_SCOPE, "groups", { id, action: "deleted" });
  await log(actor, "group.delete", id, { handle: row.handle });
  return { ok: true as const };
}

/**
 * The people behind a mention handle: a user group's members, or everyone active in a department for
 * "curriculum" / "production", or every active admin for "admins". Null when the handle is nothing.
 */
export async function resolveHandle(handle: string): Promise<string[] | null> {
  const h = cleanHandle(handle);
  const d = await db();
  if (h === "curriculum" || h === "production" || h === "admins") {
    const rows = await d.select({ id: adminUsers.id, role: adminUsers.role }).from(adminUsers).where(eq(adminUsers.active, true));
    return rows.filter((r) => (h === "admins" ? asRole(r.role) === "admin" : departmentOf(asRole(r.role)) === (h as Department))).map((r) => r.id);
  }
  const [g] = await d.select({ id: userGroups.id }).from(userGroups).where(eq(userGroups.handle, h));
  if (!g) return null;
  return (await d.select({ id: userGroupMembers.adminId }).from(userGroupMembers).where(eq(userGroupMembers.groupId, g.id))).map((r) => r.id);
}
