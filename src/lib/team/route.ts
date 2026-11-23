import "server-only";
import type { NextRequest } from "next/server";
import { studioMember } from "../auth/viewer";
import { json, sameOrigin } from "../http";
import type { TeamActor } from "./tasks";

// Boilerplate for workspace API routes: Studio sign-in, same-origin for writes, JSON in and out.
type Result = { ok: boolean; error?: string; status?: number } & Record<string, unknown>;

export async function handle(req: NextRequest, write: boolean, fn: (actor: TeamActor, body: Record<string, unknown>) => Promise<Result>) {
  if (write && !sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await studioMember();
  if (!actor) return json({ error: "Studio sign-in required." }, 401);
  const body = write ? ((await req.json().catch(() => ({}))) as Record<string, unknown>) : {};
  const r = await fn(actor, body);
  return r.ok ? json(r) : json({ error: r.error ?? "Not possible." }, r.status ?? 400);
}

export const str = (v: unknown, max = 5000) => (typeof v === "string" ? v.slice(0, max) : "");
export const date = (v: unknown) => {
  const d = typeof v === "string" || typeof v === "number" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};
