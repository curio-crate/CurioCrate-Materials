import type { NextRequest } from "next/server";
import { currentActor } from "@/lib/curie-ai/actor";
import { getTutorSettings, updateTutorSettings } from "@/lib/curie-ai/tutor";
import { json, sameOrigin } from "@/lib/http";

/** GET ?classId= → { ok, settings }. The class's own teacher only. */
export async function GET(req: NextRequest) {
  const actor = await currentActor();
  if (!actor.teacherId) return json({ error: "forbidden" }, 403);
  const r = await getTutorSettings(actor, req.nextUrl.searchParams.get("classId") ?? "");
  if (!r.ok) return json({ error: r.error, message: r.message }, r.status);
  return json(r);
}

/** PATCH { classId, enabled?, helpLevel?, assessmentLock?, assessmentLockUntil?, dailyLimitEach? } → { ok, settings }. */
export async function PATCH(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await currentActor();
  if (!actor.teacherId) return json({ error: "forbidden" }, 403);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "invalid" }, 400);
  const { classId, ...patch } = body;
  const r = await updateTutorSettings(actor, String(classId ?? ""), patch);
  if (!r.ok) return json({ error: r.error, message: r.message }, r.status);
  return json(r);
}
