import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { notifyPrefs, presence, pushSubscriptions } from "@/db/schema";
import { ONLINE_WINDOW_MS } from "./presence";

// Browser push (Web Push with VAPID keys). Sent only to people who are not active in a Studio tab, are not in Do Not
// Disturb or their quiet hours, and have push switched on. Without VAPID keys nothing is sent and the account page says so.

export type PushPayload = { title: string; body: string; link: string; tag?: string };
type Sub = { endpoint: string; keys: { p256dh: string; auth: string } };
type Transport = (sub: Sub, payload: string) => Promise<{ statusCode: number }>;

export const pushConfigured = () => !!(process.env.VAPID_PUBLIC_KEY?.trim() && process.env.VAPID_PRIVATE_KEY?.trim());
export const vapidPublicKey = () => process.env.VAPID_PUBLIC_KEY?.trim() ?? "";

let transport: Transport | null = null;
/** Tests replace the network call. */
export function __setPushTransport(t: Transport | null) {
  transport = t;
}

async function send(sub: Sub, payload: string) {
  if (transport) return transport(sub, payload);
  const webpush = (await import("web-push")).default;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT?.trim() || "mailto:studio@curiocrate.org", vapidPublicKey(), process.env.VAPID_PRIVATE_KEY!.trim());
  return webpush.sendNotification(sub, payload, { TTL: 3600 });
}

/** Hour of day (0-23) in a time zone. */
export function localHour(tz: string, now = new Date()) {
  try {
    return Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(now));
  } catch {
    return now.getUTCHours();
  }
}

export function inQuietHours(p: { quietStart: number | null; quietEnd: number | null; timeZone: string }, now = new Date()) {
  if (p.quietStart === null || p.quietEnd === null || p.quietStart === p.quietEnd) return false;
  const h = localHour(p.timeZone, now);
  return p.quietStart < p.quietEnd ? h >= p.quietStart && h < p.quietEnd : h >= p.quietStart || h < p.quietEnd;
}

/** Who of these people should get a push right now. */
export async function pushRecipients(ids: string[], now = new Date()) {
  if (!ids.length) return [];
  const d = await db();
  const [pres, prefs] = await Promise.all([d.select().from(presence).where(inArray(presence.adminId, ids)), d.select().from(notifyPrefs).where(inArray(notifyPrefs.adminId, ids))]);
  const presBy = new Map(pres.map((p) => [p.adminId, p]));
  const prefBy = new Map(prefs.map((p) => [p.adminId, p]));
  return ids.filter((id) => {
    const p = presBy.get(id);
    const pref = prefBy.get(id);
    if (pref && !pref.push) return false;
    if (pref && inQuietHours(pref, now)) return false;
    if (p?.dndUntil && p.dndUntil > now) return false;
    const active = !!p && p.status !== "away" && now.getTime() - p.lastSeenAt.getTime() < ONLINE_WINDOW_MS;
    return !active;
  });
}

export async function pushToPeople(ids: string[], payload: PushPayload, now = new Date()) {
  if (!pushConfigured() && !transport) return 0;
  try {
    const who = await pushRecipients(ids, now);
    if (!who.length) return 0;
    const d = await db();
    const subs = await d.select().from(pushSubscriptions).where(inArray(pushSubscriptions.adminId, who));
    let sent = 0;
    for (const s of subs) {
      try {
        const r = await send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload));
        if (r.statusCode < 300) sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        // Gone: the browser unsubscribed. Forget it.
        if (code === 404 || code === 410) await d.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
      }
    }
    return sent;
  } catch (e) {
    console.error("push failed", e);
    return 0;
  }
}

export async function savePushSubscription(adminId: string, sub: { endpoint?: string; keys?: { p256dh?: string; auth?: string } }) {
  const endpoint = String(sub.endpoint ?? "");
  if (!/^https:\/\//.test(endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) return { ok: false as const, error: "That isn't a push subscription." };
  const d = await db();
  await d
    .insert(pushSubscriptions)
    .values({ adminId, endpoint, p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { adminId, p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) } });
  return { ok: true as const };
}

export async function removePushSubscription(adminId: string, endpoint: string) {
  const d = await db();
  await d.delete(pushSubscriptions).where(and(eq(pushSubscriptions.adminId, adminId), eq(pushSubscriptions.endpoint, endpoint)));
  return { ok: true as const };
}
