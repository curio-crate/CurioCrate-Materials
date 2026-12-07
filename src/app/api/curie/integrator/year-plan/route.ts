import { after, type NextRequest } from "next/server";
import { currentActor } from "@/lib/curie-ai/actor";
import { authorize, curieErrorResponse } from "@/lib/curie-ai/gateway";
import { runJob } from "@/lib/curie-ai/jobs";
import { createYearPlan, listPlans, planErrorResponse, readPlanRequest, runYearPlanJob } from "@/lib/curie-ai/yearplan";
import { json, sameOrigin } from "@/lib/http";
import { allow } from "@/lib/rate-limit";

export const maxDuration = 300;

// Year planner (Teacher Integrator, mode B). GET: the teacher's plans and any "your schedule is ready" notices.
// POST: upload a plan (pasted text, a .docx/.pdf file or a Google Doc link) with the school calendar; the plan is
// scanned for names, sealed, and extracted in the background. Returns 202 with the plan id straight away.
// See docs/curie-ai/api-yearplan.md.

export async function GET() {
  const actor = await currentActor();
  try {
    await authorize(actor, "integrator.yearplan");
    return json(await listPlans(actor));
  } catch (e) {
    return planErrorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await currentActor();
  try {
    await authorize(actor, "integrator.yearplan", "planner");
  } catch (e) {
    return curieErrorResponse(e);
  }
  if (!(await allow("curieYearPlan", actor.key))) return json({ error: "slow_down" }, 429);
  try {
    const input = await readPlanRequest(req, { requireSource: true, requireCalendar: true });
    const { plan, job, namesRemoved, otherRemoved } = await createYearPlan(actor, input);
    after(() => runJob(job.id, runYearPlanJob));
    return json({ plan_id: plan.id, status: plan.status, names_removed: namesRemoved, other_removed: otherRemoved }, 202);
  } catch (e) {
    return planErrorResponse(e);
  }
}
