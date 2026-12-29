import "server-only";
import { and, asc, count, desc, eq, gt, inArray, isNull, lte } from "drizzle-orm";
import { db } from "@/db";
import { adminUsers, chatMessages, notifications, notifyPrefs, reminders, scheduledMessages } from "@/db/schema";
import { asRole } from "../auth/roles";
import { env } from "../env";
import { canRead, ensureChannelRow } from "./channels";
import { sendMessage, unreadByChannel } from "./chat";
import { emailConfigured, sendEmail } from "./email";
import { userScope, emit } from "./events";
import { plainText } from "./markdown";
import { notify } from "./notify";
import { localHour } from "./push";
import { CHAT_MAX_MESSAGE } from "./shared";
import type { TeamActor } from "./tasks";
import { brand } from "@/config/brand";

// Things that happen later (docs/workspace/00-audit.md 4.5): scheduled messages, reminders and email digests. Each row
// has a due time; deliverDue() sends whatever is due. It runs from the daily cron and, at most every 30 s per server
// instance, whenever an event stream or the pulse is hit. Delivery is idempotent (sent_at / delivered_at), so overlap
// is harmless.

const MAX_AHEAD_MS = 120 * 86400_000;

export async function scheduleMessage(actor: TeamActor, input: { channel: string; body: string; dueAt: Date; parentId?: string | null }) {
  if (!(await canRead(actor.adminId, input.channel))) return { ok: false as const, error: "You can't open that conversation." };
  const c = await ensureChannelRow(input.channel);
  if (c?.archivedAt) return { ok: false as const, error: "This channel is archived." };
  const body = (input.body ?? "").replace(/\r/g, "").trim();
  if (!body) return { ok: false as const, error: "Write the message first." };
  if (body.length > CHAT_MAX_MESSAGE) return { ok: false as const, error: `Messages can be up to ${CHAT_MAX_MESSAGE} characters.` };
  const due = input.dueAt;
  if (!(due instanceof Date) || Number.isNaN(due.getTime()) || due.getTime() < Date.now() + 30_000) return { ok: false as const, error: "Pick a time at least a minute from now." };
  if (due.getTime() > Date.now() + MAX_AHEAD_MS) return { ok: false as const, error: "Messages can be scheduled up to 120 days ahead." };
  const d = await db();
  const [row] = await d.insert(scheduledMessages).values({ channelId: input.channel, senderId: actor.adminId, body, dueAt: due, parentId: input.parentId ?? null }).returning();
  await emit(userScope(actor.adminId), "scheduled", { id: row.id });
  return { ok: true as const, id: row.id };
}

export async function listScheduled(actor: TeamActor) {
  const d = await db();
  return d.select().from(scheduledMessages).where(and(eq(scheduledMessages.senderId, actor.adminId), isNull(scheduledMessages.sentAt))).orderBy(asc(scheduledMessages.dueAt));
}

export async function cancelScheduled(actor: TeamActor, id: string) {
  const d = await db();
  const gone = await d.delete(scheduledMessages).where(and(eq(scheduledMessages.id, id), eq(scheduledMessages.senderId, actor.adminId), isNull(scheduledMessages.sentAt))).returning();
  if (!gone.length) return { ok: false as const, error: "That message was already sent or doesn't exist." };
  await emit(userScope(actor.adminId), "scheduled", { id });
  return { ok: true as const };
}

export async function createReminder(actor: TeamActor, input: { messageId?: string | null; text?: string; dueAt: Date }) {
  const due = input.dueAt;
  if (!(due instanceof Date) || Number.isNaN(due.getTime()) || due.getTime() < Date.now() + 30_000) return { ok: false as const, error: "Pick a time at least a minute from now." };
  if (due.getTime() > Date.now() + MAX_AHEAD_MS) return { ok: false as const, error: "Reminders can be up to 120 days ahead." };
  const d = await db();
  let messageId: string | null = null;
  if (input.messageId) {
    const [m] = await d.select().from(chatMessages).where(eq(chatMessages.id, input.messageId));
    if (!m || m.deletedAt || !(await canRead(actor.adminId, m.channel))) return { ok: false as const, error: "Message not found." };
    messageId = m.id;
  }
  const text = (input.text ?? "").trim().slice(0, 300);
  if (!messageId && !text) return { ok: false as const, error: "What should we remind you about?" };
  const [row] = await d.insert(reminders).values({ adminId: actor.adminId, messageId, text, dueAt: due }).returning();
  return { ok: true as const, id: row.id };
}

export async function listReminders(actor: TeamActor) {
  const d = await db();
  return d.select().from(reminders).where(and(eq(reminders.adminId, actor.adminId), isNull(reminders.deliveredAt))).orderBy(asc(reminders.dueAt));
}

export async function cancelReminder(actor: TeamActor, id: string) {
  const d = await db();
  await d.delete(reminders).where(and(eq(reminders.id, id), eq(reminders.adminId, actor.adminId)));
  return { ok: true as const };
}

// ---------- Notification preferences ----------

export type NotifyPrefsDTO = { push: boolean; digest: "off" | "daily" | "hourly"; timeZone: string; quietStart: number | null; quietEnd: number | null };

export async function getNotifyPrefs(adminId: string): Promise<NotifyPrefsDTO> {
  const d = await db();
  const [r] = await d.select().from(notifyPrefs).where(eq(notifyPrefs.adminId, adminId));
  return { push: r?.push ?? true, digest: (r?.digest ?? "daily") as NotifyPrefsDTO["digest"], timeZone: r?.timeZone ?? "America/New_York", quietStart: r?.quietStart ?? null, quietEnd: r?.quietEnd ?? null };
}

export async function setNotifyPrefs(adminId: string, input: Partial<NotifyPrefsDTO>) {
  const set: Partial<typeof notifyPrefs.$inferInsert> = {};
  if (input.push !== undefined) set.push = !!input.push;
  if (input.digest !== undefined) {
    if (!["off", "daily", "hourly"].includes(input.digest)) return { ok: false as const, error: "Choose off, daily or hourly." };
    set.digest = input.digest;
  }
  if (input.timeZone !== undefined) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: input.timeZone });
      set.timeZone = input.timeZone;
    } catch {
      return { ok: false as const, error: "Unknown time zone." };
    }
  }
  const hour = (h: number | null | undefined) => (h === null ? null : Number.isInteger(h) && h! >= 0 && h! <= 23 ? h! : undefined);
  if (input.quietStart !== undefined) set.quietStart = hour(input.quietStart) ?? null;
  if (input.quietEnd !== undefined) set.quietEnd = hour(input.quietEnd) ?? null;
  const d = await db();
  await d.insert(notifyPrefs).values({ adminId, ...set }).onConflictDoUpdate({ target: notifyPrefs.adminId, set });
  return { ok: true as const, prefs: await getNotifyPrefs(adminId) };
}

// ---------- Delivery ----------

const DIGEST_HOUR = 8;

/** Is a digest due for this person now? Daily: once after 8:00 their time. Hourly: once an hour. */
export function digestDue(p: { digest: string; timeZone: string; lastDigestAt: Date | null }, now = new Date()) {
  if (p.digest === "off") return false;
  const last = p.lastDigestAt?.getTime() ?? 0;
  if (p.digest === "hourly") return now.getTime() - last >= 3600_000;
  return localHour(p.timeZone, now) >= DIGEST_HOUR && now.getTime() - last >= 20 * 3600_000;
}

/** The email digest of unread mentions, replies and direct messages for one person (null when there is nothing). */
export async function buildDigest(adminId: string, since: Date | null) {
  const d = await db();
  const items = await d
    .select()
    .from(notifications)
    .where(and(eq(notifications.recipientId, adminId), isNull(notifications.readAt), inArray(notifications.kind, ["mention", "reply", "reaction", "reminder", "task_assigned", "task_overdue"]), since ? gt(notifications.createdAt, since) : undefined))
    .orderBy(desc(notifications.createdAt))
    .limit(30);
  const unread = await unreadByChannel(adminId);
  const dmCount = Object.entries(unread)
    .filter(([c]) => c.startsWith("dm:") || /^[0-9a-f-]{36}$/.test(c))
    .reduce((a, [, n]) => a + n, 0);
  if (!items.length && !dmCount) return null;
  const base = env.studioUrl().replace(/\/$/, "");
  const lines = items.map((n) => `• ${n.title}${n.body ? `\n  ${plainText(n.body).slice(0, 140)}` : ""}${n.link ? `\n  ${base}${n.link}` : ""}`);
  if (dmCount) lines.push(`• ${dmCount} unread direct message${dmCount === 1 ? "" : "s"}\n  ${base}/admin/chat`);
  return { subject: `${brand.studioName}: ${items.length + (dmCount ? 1 : 0)} thing${items.length + (dmCount ? 1 : 0) === 1 ? "" : "s"} waiting for you`, text: `Here's what happened while you were away.\n\n${lines.join("\n\n")}\n\nChange how often you get this in Studio → My account.\n` };
}

let lastRun = 0;
/** Runs deliverDue at most every 30 s per server instance (from the event stream and the pulse). */
export function deliverDueSoon() {
  if (Date.now() - lastRun < 30_000) return;
  lastRun = Date.now();
  deliverDue().catch((e) => console.error("deliverDue", e));
}

export async function deliverDue(now = new Date()) {
  const d = await db();
  const out = { scheduled: 0, failed: 0, reminders: 0, digests: 0 };

  // Scheduled messages: claim each row first (sent_at), so two instances never send the same message.
  const due = await d.select().from(scheduledMessages).where(and(isNull(scheduledMessages.sentAt), lte(scheduledMessages.dueAt, now))).orderBy(asc(scheduledMessages.dueAt)).limit(50);
  for (const s of due) {
    const [claimed] = await d.update(scheduledMessages).set({ sentAt: now }).where(and(eq(scheduledMessages.id, s.id), isNull(scheduledMessages.sentAt))).returning();
    if (!claimed) continue;
    const [u] = await d.select().from(adminUsers).where(eq(adminUsers.id, s.senderId));
    const r = u?.active ? await sendMessage({ adminId: u.id, role: asRole(u.role), email: u.username }, { channel: s.channelId, body: s.body, parentId: s.parentId }) : { ok: false as const, error: "The account is no longer active." };
    if (r.ok) {
      out.scheduled++;
      await d.update(scheduledMessages).set({ messageId: r.message.id }).where(eq(scheduledMessages.id, s.id));
    } else {
      out.failed++;
      await d.update(scheduledMessages).set({ error: r.error }).where(eq(scheduledMessages.id, s.id));
      await notify([s.senderId], { kind: "scheduled", title: "A scheduled message couldn't be sent", body: `${r.error} “${s.body.slice(0, 80)}”`, link: `/admin/chat?c=${encodeURIComponent(s.channelId)}` });
    }
    await emit(userScope(s.senderId), "scheduled", { id: s.id });
  }

  // Reminders.
  const rem = await d.select().from(reminders).where(and(isNull(reminders.deliveredAt), lte(reminders.dueAt, now))).limit(100);
  for (const r of rem) {
    const [claimed] = await d.update(reminders).set({ deliveredAt: now }).where(and(eq(reminders.id, r.id), isNull(reminders.deliveredAt))).returning();
    if (!claimed) continue;
    let link: string | null = null;
    let body = r.text;
    if (r.messageId) {
      const [m] = await d.select().from(chatMessages).where(eq(chatMessages.id, r.messageId));
      if (m) {
        link = `/admin/chat?c=${encodeURIComponent(m.channel)}${m.parentId ? `&t=${m.parentId}` : ""}#m-${m.id}`;
        body = body || plainText(m.body).slice(0, 200);
      }
    }
    await notify([r.adminId], { kind: "reminder", title: "Reminder", body, link });
    out.reminders++;
  }

  // Email digests (only when email can actually be sent, or to the local outbox in development).
  if (emailConfigured() || process.env.VERCEL_ENV !== "production") {
    const people = await d.select({ id: adminUsers.id, email: adminUsers.email }).from(adminUsers).where(eq(adminUsers.active, true));
    const prefs = new Map((await d.select().from(notifyPrefs)).map((p) => [p.adminId, p]));
    for (const p of people) {
      if (!p.email) continue;
      const pref = prefs.get(p.id) ?? { digest: "daily", timeZone: "America/New_York", lastDigestAt: null };
      if (!digestDue(pref, now)) continue;
      const since = pref.lastDigestAt;
      await d.insert(notifyPrefs).values({ adminId: p.id, lastDigestAt: now }).onConflictDoUpdate({ target: notifyPrefs.adminId, set: { lastDigestAt: now } });
      const dig = await buildDigest(p.id, since);
      if (dig && (await sendEmail({ to: p.email, ...dig })).ok) out.digests++;
    }
  }
  return out;
}

export async function pendingCounts(adminId: string) {
  const d = await db();
  const [[a], [b]] = await Promise.all([
    d.select({ n: count() }).from(scheduledMessages).where(and(eq(scheduledMessages.senderId, adminId), isNull(scheduledMessages.sentAt))),
    d.select({ n: count() }).from(reminders).where(and(eq(reminders.adminId, adminId), isNull(reminders.deliveredAt))),
  ]);
  return { scheduled: Number(a.n), reminders: Number(b.n) };
}
