import type { NextRequest } from "next/server";
import { studioActor } from "@/lib/auth/viewer";
import { curieErrorResponse } from "@/lib/curie-ai/gateway";
import type { Actor } from "@/lib/curie-ai/policy";
import { tutorTest } from "@/lib/curie-ai/tutor";
import { json, sameOrigin } from "@/lib/http";

/**
 * Studio: Tutor test mode. POST { lesson, message, step?, helpLevel? } → { ok, reply, flagged, helpLevel }.
 * Any lesson and help level, the same safety rules; nothing is written to transcripts (calls are still metered).
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const staff = await studioActor("lessons", "usage");
  if (!staff) return json({ error: "forbidden" }, 403);
  const actor: Actor = { type: "staff", key: `s:${staff.adminId}`, orgId: null, staffId: staff.adminId };
  const body = (await req.json().catch(() => ({}))) as { lesson?: unknown; message?: unknown; step?: unknown; helpLevel?: unknown };
  try {
    const r = await tutorTest(actor, { lesson: String(body.lesson ?? ""), message: typeof body.message === "string" ? body.message : "", step: body.step, helpLevel: body.helpLevel });
    if (!r.ok) return json({ error: r.error, message: r.message }, r.status);
    return json(r);
  } catch (e) {
    return curieErrorResponse(e);
  }
}
