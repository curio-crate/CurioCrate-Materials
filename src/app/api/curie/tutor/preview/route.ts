import type { NextRequest } from "next/server";
import { currentActor } from "@/lib/curie-ai/actor";
import { curieErrorResponse } from "@/lib/curie-ai/gateway";
import { tutorPreview } from "@/lib/curie-ai/tutor";
import { json, sameOrigin } from "@/lib/http";

/**
 * POST { classId, lesson, message, step? } → { ok, reply, flagged, helpLevel, students } (teacher preview).
 * The class must be the teacher's own. Same safety and settings as the class's learners; nothing is stored.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await currentActor();
  const body = (await req.json().catch(() => ({}))) as { classId?: unknown; lesson?: unknown; message?: unknown; step?: unknown };
  try {
    const r = await tutorPreview(actor, { classId: String(body.classId ?? ""), lesson: String(body.lesson ?? ""), message: typeof body.message === "string" ? body.message : "", step: body.step });
    if (!r.ok) return json({ error: r.error, message: r.message }, r.status);
    return json(r);
  } catch (e) {
    return curieErrorResponse(e);
  }
}
