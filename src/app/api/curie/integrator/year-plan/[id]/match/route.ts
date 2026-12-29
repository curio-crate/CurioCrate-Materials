import { after, type NextRequest } from "next/server";
import { currentActor } from "@/lib/curie-ai/actor";
import { authorize, curieErrorResponse } from "@/lib/curie-ai/gateway";
import { runJob } from "@/lib/curie-ai/jobs";
import { planErrorResponse, runYearPlanJob, startMatch } from "@/lib/curie-ai/yearplan";
import { json, sameOrigin } from "@/lib/http";
import { allow } from "@/lib/rate-limit";

export const maxDuration = 300;

// Match kits to the (teacher-checked) weeks in the background. Locked and past weeks are kept. 202 straight away;
// the plan's status goes matching → ready (with the "your schedule is ready" notice) or failed.

export async function POST(req: NextRequest, ctx: RouteContext<"/api/curie/integrator/year-plan/[id]/match">) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await currentActor();
  try {
    await authorize(actor, "integrator.yearplan", "planner");
  } catch (e) {
    return curieErrorResponse(e);
  }
  if (!(await allow("curieYearPlan", actor.key))) return json({ error: "slow_down" }, 429);
  try {
    const { id } = await ctx.params;
    const job = await startMatch(actor, id);
    after(() => runJob(job.id, runYearPlanJob));
    return json({ plan_id: id, status: "matching" }, 202);
  } catch (e) {
    return planErrorResponse(e);
  }
}
