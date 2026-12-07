import type { NextRequest } from "next/server";
import { currentActor } from "@/lib/curie-ai/actor";
import { authorize } from "@/lib/curie-ai/gateway";
import { planErrorResponse, updateWeek, type WeekPatch } from "@/lib/curie-ai/yearplan";
import { json, sameOrigin } from "@/lib/http";

// One week of a year plan. PATCH: fix the extraction (unit, topics, ngss_pe, teaching_days) and/or act on the kit
// ({ action: "accept" | "clear" | "swap" | "lock" | "unlock", kit_id? }). A swapped kit is checked with the same hard
// rules as Curie's picks; a rule break returns 422 with the reason. Returns the whole plan.

export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/curie/integrator/year-plan/[id]/weeks/[weekId]">) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await currentActor();
  try {
    await authorize(actor, "integrator.yearplan");
    const body = (await req.json().catch(() => null)) as WeekPatch | null;
    if (!body || typeof body !== "object") return json({ error: "bad_request", message: "We couldn't read that request." }, 400);
    const { id, weekId } = await ctx.params;
    return json(await updateWeek(actor, id, weekId, body));
  } catch (e) {
    return planErrorResponse(e);
  }
}
