import { after, type NextRequest } from "next/server";
import { currentActor } from "@/lib/curie-ai/actor";
import { authorize, curieErrorResponse } from "@/lib/curie-ai/gateway";
import { runJob } from "@/lib/curie-ai/jobs";
import { planErrorResponse, readPlanRequest, regeneratePlan, runYearPlanJob } from "@/lib/curie-ai/yearplan";
import { json, sameOrigin } from "@/lib/http";
import { allow } from "@/lib/rate-limit";

export const maxDuration = 300;

// Mid-year: the teacher sends the edited plan (same fields as the upload; the calendar is optional). Only weeks from
// today on are re-extracted; locked and past weeks are kept. The plan returns to "extracted" for the teacher to check,
// then they match again.

export async function POST(req: NextRequest, ctx: RouteContext<"/api/curie/integrator/year-plan/[id]/regenerate">) {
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
    const input = await readPlanRequest(req, { requireSource: false, requireCalendar: false });
    const { job, namesRemoved, otherRemoved } = await regeneratePlan(actor, id, input);
    after(() => runJob(job.id, runYearPlanJob));
    return json({ plan_id: id, status: "extracting", names_removed: namesRemoved, other_removed: otherRemoved }, 202);
  } catch (e) {
    return planErrorResponse(e);
  }
}
