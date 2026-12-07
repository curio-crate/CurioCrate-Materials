import type { NextRequest } from "next/server";
import { currentActor } from "@/lib/curie-ai/actor";
import { curieErrorResponse } from "@/lib/curie-ai/gateway";
import { tutorMessage } from "@/lib/curie-ai/tutor";
import { features } from "@/lib/features";
import { json, sameOrigin } from "@/lib/http";

/**
 * POST { lesson: contentSlug, message, step? } → { ok, reply, flagged, remaining } or { error, message }.
 * Class-code learners only (tutor.chat); every check is in tutorMessage (src/lib/curie-ai/tutor.ts).
 */
export async function POST(req: NextRequest) {
  if (!features.curie || !sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await currentActor();
  const body = (await req.json().catch(() => ({}))) as { lesson?: unknown; message?: unknown; step?: unknown };
  try {
    const r = await tutorMessage(actor, { lesson: String(body.lesson ?? ""), message: typeof body.message === "string" ? body.message : "", step: body.step });
    if (!r.ok) return json({ error: r.error, message: r.message }, r.status);
    return json(r);
  } catch (e) {
    return curieErrorResponse(e);
  }
}
