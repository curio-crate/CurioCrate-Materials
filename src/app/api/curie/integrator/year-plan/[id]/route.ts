import type { NextRequest } from "next/server";
import { currentActor } from "@/lib/curie-ai/actor";
import { authorize } from "@/lib/curie-ai/gateway";
import { deletePlan, getPlanView, planErrorResponse, updatePlan } from "@/lib/curie-ai/yearplan";
import { json, sameOrigin } from "@/lib/http";

// One year plan. GET: the plan and its weeks (the week JSON shape of the plan, plus review fields).
// PATCH: settings (title, kits_per_week, allow_repeats, class_id) and { action: "accept_all" }. DELETE: the plan.
// No model is called here, so there is no rate limit; the planner's kill switch doesn't block review.

type Ctx = RouteContext<"/api/curie/integrator/year-plan/[id]">;

export async function GET(_req: NextRequest, ctx: Ctx) {
  const actor = await currentActor();
  try {
    await authorize(actor, "integrator.yearplan");
    return json(await getPlanView(actor, (await ctx.params).id));
  } catch (e) {
    return planErrorResponse(e);
  }
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await currentActor();
  try {
    await authorize(actor, "integrator.yearplan");
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return json({ error: "bad_request", message: "We couldn't read that request." }, 400);
    return json(await updatePlan(actor, (await ctx.params).id, body));
  } catch (e) {
    return planErrorResponse(e);
  }
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await currentActor();
  try {
    await authorize(actor, "integrator.yearplan");
    return json(await deletePlan(actor, (await ctx.params).id));
  } catch (e) {
    return planErrorResponse(e);
  }
}
