import "server-only";
import { and, asc, gt, inArray, lt, max } from "drizzle-orm";
import { db, type DB, type Tx } from "@/db";
import { wsEvents } from "@/db/schema";

// Live events for the workspace (docs/workspace/00-audit.md section 4.1). A change that other people must see at once
// (a message, an edit, a reaction, a task moving) is written to ws_events in the same transaction as the change.
// Each browser holds a server-sent event stream (/api/admin/events) that reads rows after its cursor, limited to the
// scopes that person may see. There is no socket server: this works the same on Vercel, on Neon's pooled connection
// and on the embedded database in development and tests.

export type WsEvent = { id: number; scope: string; kind: string; payload: Record<string, unknown>; createdAt: string };

export const ALL_SCOPE = "all";
export const channelScope = (channelId: string) => `channel:${channelId}`;
export const userScope = (adminId: string) => `user:${adminId}`;

const EVENT_TTL_HOURS = 24;
const MAX_BATCH = 200;

type Conn = DB | Tx;

/** Writes one event. Pass the transaction of the change it belongs to, so nobody ever sees an event for a change that rolled back. */
export async function emit(scope: string, kind: string, payload: Record<string, unknown> = {}, conn?: Conn) {
  const d = conn ?? (await db());
  const [row] = await d.insert(wsEvents).values({ scope, kind, payload }).returning({ id: wsEvents.id });
  return row.id;
}

export async function emitMany(list: { scope: string; kind: string; payload?: Record<string, unknown> }[], conn?: Conn) {
  if (!list.length) return;
  const d = conn ?? (await db());
  await d.insert(wsEvents).values(list.map((e) => ({ scope: e.scope, kind: e.kind, payload: e.payload ?? {} })));
}

/** The newest event id (a stream that starts now begins here, so nothing old is replayed). */
export async function latestEventId() {
  const d = await db();
  const [row] = await d.select({ id: max(wsEvents.id) }).from(wsEvents);
  return Number(row?.id ?? 0);
}

/** Events after `cursor` in any of `scopes`, oldest first, at most MAX_BATCH. */
export async function eventsAfter(cursor: number, scopes: string[], limit = MAX_BATCH): Promise<WsEvent[]> {
  if (!scopes.length) return [];
  const d = await db();
  const rows = await d
    .select()
    .from(wsEvents)
    .where(and(gt(wsEvents.id, cursor), inArray(wsEvents.scope, scopes)))
    .orderBy(asc(wsEvents.id))
    .limit(Math.min(limit, MAX_BATCH));
  return rows.map((r) => ({ id: r.id, scope: r.scope, kind: r.kind, payload: r.payload, createdAt: r.createdAt.toISOString() }));
}

/** Daily: events are only useful for a short while (a reconnecting browser replays at most a day). */
export async function pruneEvents(now = new Date()) {
  const d = await db();
  const gone = await d.delete(wsEvents).where(lt(wsEvents.createdAt, new Date(now.getTime() - EVENT_TTL_HOURS * 3600_000))).returning({ id: wsEvents.id });
  return gone.length;
}
