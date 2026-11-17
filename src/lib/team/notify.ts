import "server-only";
import { and, count, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { adminUsers, notifications } from "@/db/schema";
import { asRole, departmentOf, type Department } from "../auth/roles";
import { emitMany, userScope } from "./events";
import { pushToPeople } from "./push";

// Studio Inbox. Notifications are best-effort: a failure to notify never breaks the action that caused it.

export type NotificationKind =
  | "task_assigned"
  | "task_done"
  | "task_overdue"
  | "kit_created"
  | "login"
  | "security"
  | "mention"
  | "reply"
  | "reaction"
  | "reminder"
  | "scheduled"
  | "access_request"
  | "huddle"
  | "approval"
  | "review"
  | "comment";

/** The Activity feed's filters. */
export const ACTIVITY_FILTERS: Record<string, { label: string; kinds: NotificationKind[] }> = {
  all: { label: "All", kinds: [] },
  mentions: { label: "Mentions", kinds: ["mention"] },
  threads: { label: "Threads", kinds: ["reply"] },
  reactions: { label: "Reactions", kinds: ["reaction"] },
  reminders: { label: "Reminders", kinds: ["reminder", "scheduled"] },
  work: { label: "To-dos and kits", kinds: ["task_assigned", "task_done", "task_overdue", "kit_created", "access_request", "approval", "review", "comment"] },
};
export type NewNotification = { kind: NotificationKind; title: string; body?: string; link?: string | null };

export async function notify(recipientIds: (string | null | undefined)[], n: NewNotification) {
  const ids = [...new Set(recipientIds.filter((x): x is string => !!x))];
  if (!ids.length) return;
  try {
    const d = await db();
    const rows = await d
      .insert(notifications)
      .values(ids.map((recipientId) => ({ recipientId, kind: n.kind, title: n.title.slice(0, 200), body: (n.body ?? "").slice(0, 600), link: n.link ?? null })))
      .returning();
    // Live: the badge and a toast in every open tab of each recipient.
    await emitMany(rows.map((r) => ({ scope: userScope(r.recipientId), kind: "notification", payload: { id: r.id, kind: r.kind, title: r.title, body: r.body, link: r.link } })));
    // Outside the tab: browser push for people who are away and not in Do Not Disturb.
    await pushToPeople(ids, { title: n.title.slice(0, 120), body: (n.body ?? "").slice(0, 200), link: n.link ?? "/admin/activity", tag: n.kind });
  } catch (e) {
    console.error("notify failed", e);
  }
}

async function activeTeam() {
  const d = await db();
  return d.select({ id: adminUsers.id, role: adminUsers.role }).from(adminUsers).where(eq(adminUsers.active, true));
}

/** Active Admin accounts (sign-in and security notifications), optionally leaving one out. */
export async function adminIds(except?: string) {
  return (await activeTeam()).filter((u) => asRole(u.role) === "admin" && u.id !== except).map((u) => u.id);
}

/** Everyone active in a department (e.g. the whole curriculum department hears about a new kit). */
export async function departmentIds(dept: Department) {
  return (await activeTeam()).filter((u) => departmentOf(asRole(u.role)) === dept).map((u) => u.id);
}

/** Tells every admin about a security risk. */
export async function notifyAdminsOfRisk(title: string, body: string, link = "/admin/security") {
  await notify(await adminIds(), { kind: "security", title, body, link });
}

export async function listNotifications(adminId: string, limit = 60, kinds: string[] = []) {
  const d = await db();
  return d
    .select()
    .from(notifications)
    .where(and(eq(notifications.recipientId, adminId), kinds.length ? inArray(notifications.kind, kinds) : undefined))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
}

export async function unreadNotificationCount(adminId: string) {
  const d = await db();
  const [{ n }] = await d.select({ n: count() }).from(notifications).where(and(eq(notifications.recipientId, adminId), isNull(notifications.readAt)));
  return n;
}

/** Newest unread notifications after a point in time (for the toast that pops up when one arrives). */
export async function unreadSince(adminId: string, since: Date) {
  const d = await db();
  const rows = await d.select().from(notifications).where(and(eq(notifications.recipientId, adminId), isNull(notifications.readAt))).orderBy(desc(notifications.createdAt)).limit(5);
  return rows.filter((r) => r.createdAt > since);
}

/** Marks one (or, with no ids, every) notification of this person as read. */
export async function markNotificationsRead(adminId: string, ids?: string[]) {
  const d = await db();
  await d
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.recipientId, adminId), isNull(notifications.readAt), ids?.length ? inArray(notifications.id, ids) : undefined));
}

export async function clearReadNotifications(adminId: string) {
  const d = await db();
  await d.delete(notifications).where(and(eq(notifications.recipientId, adminId), isNotNull(notifications.readAt)));
}
