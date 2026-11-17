import "server-only";
import { and, eq, isNull, lt } from "drizzle-orm";
import { SignJWT } from "jose";
import { db } from "@/db";
import { adminUsers, huddles } from "@/db/schema";
import { canRead, ensureChannelRow } from "./channels";
import { channelScope, emit } from "./events";
import { notify } from "./notify";
import type { TeamActor } from "./tasks";

// Huddles: voice, video and screen share in a conversation, through a LiveKit SFU (docs/workspace/00-audit.md 4.7).
// The server mints a short-lived LiveKit access token for room "huddle:<channel>" after checking the person can read
// the conversation; the browser connects straight to LiveKit. The huddles table only records who is in it, so a channel
// can show "Huddle in progress". Without LIVEKIT_* keys the button says what to set; nothing fake is shown.

export const huddleConfigured = () => !!(process.env.LIVEKIT_URL?.trim() && process.env.LIVEKIT_API_KEY?.trim() && process.env.LIVEKIT_API_SECRET?.trim());
const STALE_MS = 2 * 60_000; // a huddle nobody pinged for 2 minutes is over

export async function liveKitToken(identity: string, name: string, room: string, ttlSec = 6 * 3600) {
  const key = process.env.LIVEKIT_API_KEY!.trim();
  const secret = new TextEncoder().encode(process.env.LIVEKIT_API_SECRET!.trim());
  return new SignJWT({ name, video: { room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true }, metadata: JSON.stringify({ adminId: identity }) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(key)
    .setSubject(identity)
    .setJti(`${identity}-${Date.now()}`)
    .setNotBefore(Math.floor(Date.now() / 1000) - 10)
    .setExpirationTime(Math.floor(Date.now() / 1000) + ttlSec)
    .sign(secret);
}

export async function activeHuddle(channel: string, now = new Date()) {
  const d = await db();
  await d.update(huddles).set({ endedAt: now }).where(and(eq(huddles.channelId, channel), isNull(huddles.endedAt), lt(huddles.lastActiveAt, new Date(now.getTime() - STALE_MS))));
  const [h] = await d.select().from(huddles).where(and(eq(huddles.channelId, channel), isNull(huddles.endedAt)));
  return h ?? null;
}

export async function joinHuddle(actor: TeamActor, channel: string) {
  if (!(await canRead(actor.adminId, channel))) return { ok: false as const, status: 403, error: "You can't open that conversation." };
  const c = await ensureChannelRow(channel);
  if (!c || c.archivedAt) return { ok: false as const, status: 400, error: "Huddles can't start in an archived channel." };
  if (!huddleConfigured()) return { ok: false as const, status: 503, error: "Huddles need a LiveKit server. An admin sets LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET (docs/workspace/environment.md)." };
  const d = await db();
  const now = new Date();
  let h = await activeHuddle(channel, now);
  const [me] = await d.select({ name: adminUsers.name }).from(adminUsers).where(eq(adminUsers.id, actor.adminId));
  if (!h) {
    [h] = await d.insert(huddles).values({ channelId: channel, startedById: actor.adminId, participants: [actor.adminId], startedAt: now, lastActiveAt: now }).returning();
    const { memberIdsOf } = await import("./channels");
    const others = (await memberIdsOf(channel)).filter((id) => id !== actor.adminId);
    if (c.kind !== "public" && others.length) await notify(others, { kind: "huddle", title: `${me?.name ?? "Someone"} started a huddle`, body: c.kind === "dm" ? "Join from the conversation." : `In #${c.name}`, link: `/admin/chat?c=${encodeURIComponent(channel)}` });
  } else if (!h.participants.includes(actor.adminId)) {
    [h] = await d.update(huddles).set({ participants: [...h.participants, actor.adminId], lastActiveAt: now }).where(eq(huddles.id, h.id)).returning();
  }
  await emit(channelScope(channel), "huddle", { channel, id: h.id, participants: h.participants });
  const token = await liveKitToken(actor.adminId, me?.name ?? actor.email, `huddle:${channel}`);
  return { ok: true as const, url: process.env.LIVEKIT_URL!.trim(), token, huddle: { id: h.id, participants: h.participants } };
}

/** Called every ~30 s by a browser in the huddle (keeps it alive) and when it leaves. */
export async function huddlePresence(actor: TeamActor, channel: string, leaving: boolean) {
  if (!(await canRead(actor.adminId, channel))) return { ok: false as const };
  const d = await db();
  const h = await activeHuddle(channel);
  if (!h) return { ok: true as const, huddle: null };
  const now = new Date();
  const participants = leaving ? h.participants.filter((p) => p !== actor.adminId) : [...new Set([...h.participants, actor.adminId])];
  const [row] = await d.update(huddles).set({ participants, lastActiveAt: now, endedAt: participants.length ? null : now }).where(eq(huddles.id, h.id)).returning();
  await emit(channelScope(channel), "huddle", { channel, id: h.id, participants: row.endedAt ? [] : participants });
  return { ok: true as const, huddle: row.endedAt ? null : { id: row.id, participants } };
}
