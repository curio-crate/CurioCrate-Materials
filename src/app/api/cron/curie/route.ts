import type { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { json } from "@/lib/http";
import { dueJobs, failStuck, runJob, type Job, type JobKind } from "@/lib/curie-ai/jobs";
import { runQuestionBatchJob, scheduleNightlyBatches } from "@/lib/curie-ai/questions";
import { runYearPlanJob } from "@/lib/curie-ai/yearplan";

export const maxDuration = 300;

// Nightly (vercel.json): queue tonight's home screen question batches, then sweep every Curie.AI job that is still
// queued or stuck (year plans normally run straight away through after(); this is the safety net). Stops before the
// function's time limit; whatever is left waits for the next night or the next after().
const HANDLERS: Record<JobKind, (job: Job) => Promise<void>> = {
  yearplan_extract: runYearPlanJob,
  yearplan_match: runYearPlanJob,
  questions_batch: runQuestionBatchJob,
};
const BUDGET_MS = 240_000;

export async function GET(req: NextRequest) {
  const secret = env.cronSecret();
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "unauthorized" }, 401);
  const t0 = Date.now();
  const failed = await failStuck();
  const scheduled = await scheduleNightlyBatches();
  const counts: Record<string, number> = {};
  // Year plans first: a teacher is waiting on those.
  for (const kinds of [["yearplan_extract", "yearplan_match"], ["questions_batch"]] as JobKind[][]) {
    for (const job of await dueJobs(kinds, 50)) {
      if (Date.now() - t0 > BUDGET_MS) break;
      const status = await runJob(job.id, HANDLERS[job.kind as JobKind]);
      counts[status] = (counts[status] ?? 0) + 1;
    }
  }
  return json({ stuckFailed: failed, scheduled, jobs: counts });
}
