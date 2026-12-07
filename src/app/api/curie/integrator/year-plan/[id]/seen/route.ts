import type { NextRequest } from "next/server";
import { currentActor } from "@/lib/curie-ai/actor";
import { authorize } from "@/lib/curie-ai/gateway";
import { markReadySeen, planErrorResponse } from "@/lib/curie-ai/yearplan";
import { json, sameOrigin } from "@/lib/http";

// The teacher saw the "your schedule is ready" notice: stop showing it.

export async function POST(req: NextRequest, ctx: RouteContext<"/api/curie/integrator/year-plan/[id]/seen">) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await currentActor();
  try {
    await authorize(actor, "integrator.yearplan");
    return json(await markReadySeen(actor, (await ctx.params).id));
  } catch (e) {
    return planErrorResponse(e);
  }
}
