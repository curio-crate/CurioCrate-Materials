import "server-only";
import { eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { presence } from "@/db/schema";
import { ALL_SCOPE, emit } from "./events";

// Who is around. Each person's event stream touches their row every half minute; "online" = seen in the last
// ONLINE_WINDOW_MS. A person can set themselves away, a status line, and Do Not Disturb until a time.

export const ONLINE_WINDOW_MS = 70_000;
export const HEARTBEAT_MS = 30_000;

export type PresenceDTO = { adminId: string; online: boolean; status: "auto" | "away"; statusText: string; dndUntil: string | null; lastSeenAt: string };

const toDTO = (p: typeof presence.$inferSelect, now: number): PresenceDTO => ({
  adminId: p.adminId,
  online: p.status !== "away" && now - p.lastSeenAt.getTime() < ONLINE_WINDOW_MS,
  status: p.status === "away" ? "away" : "auto",
  statusText: p.statusText,
  dndUntil: p.dndUntil?.toISOString() ?? null,
  lastSeenAt: p.lastSeenAt.toISOString(),
});

/** Marks a person as seen now. Emits a presence event when they were away for longer than the online window. */
export async function touchPresence(adminId: string, now = new Date()) {
  const d = await db();
  const [before] = await d.select().from(presence).where(eq(presence.adminId, adminId));
  await d
    .insert(presence)
    .values({ adminId, lastSeenAt: now, updatedAt: now })
    .onConflictDoUpdate({ target: presence.adminId, set: { lastSeenAt: now } });
  const wasOnline = !!before && before.status !== "away" && now.getTime() - before.lastSeenAt.getTime() < ONLINE_WINDOW_MS;
  if (!wasOnline && (!before || before.status !== "away")) await emit(ALL_SCOPE, "presence", { adminId, online: true });
}

/** Everyone seen recently plus anyone with a status, for the sidebar dots. */
export async function presenceSnapshot(now = new Date()) {
  const d = await db();
  const rows = await d.select().from(presence).where(gt(presence.lastSeenAt, new Date(now.getTime() - 7 * 86400_000)));
  return rows.map((r) => toDTO(r, now.getTime()));
}

export async function setPresence(adminId: string, input: { status?: "auto" | "away"; statusText?: string; dndUntil?: Date | null }) {
  const d = await db();
  const now = new Date();
  const set = {
    ...(input.status ? { status: input.status } : {}),
    ...(input.statusText !== undefined ? { statusText: input.statusText.trim().slice(0, 100) } : {}),
    ...(input.dndUntil !== undefined ? { dndUntil: input.dndUntil } : {}),
    updatedAt: now,
  };
  await d.insert(presence).values({ adminId, lastSeenAt: now, ...set }).onConflictDoUpdate({ target: presence.adminId, set });
  const [row] = await d.select().from(presence).where(eq(presence.adminId, adminId));
  const dto = toDTO(row, now.getTime());
  await emit(ALL_SCOPE, "presence", { ...dto });
  return dto;
}

/** True while this person has asked not to be disturbed. */
export async function inDoNotDisturb(adminId: string, now = new Date()) {
  const d = await db();
  const [row] = await d.select({ until: presence.dndUntil }).from(presence).where(eq(presence.adminId, adminId));
  return !!row?.until && row.until > now;
}
