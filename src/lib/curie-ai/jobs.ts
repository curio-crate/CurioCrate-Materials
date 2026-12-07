import "server-only";
import { and, asc, eq, gte, inArray, lt, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { curieJobs } from "@/db/schema";

/*
 * A tiny job queue for Curie.AI background work (year plans, question batches). A route enqueues a job and kicks it
 * off with next/server's after(); the /api/cron/curie sweep picks up anything still queued (or stuck running) so a
 * crashed function never loses work. Handlers are dispatched by kind in src/app/api/cron/curie/route.ts.
 */

export type JobKind = "yearplan_extract" | "yearplan_match" | "questions_batch";
export type Job = typeof curieJobs.$inferSelect;
export const MAX_ATTEMPTS = 3;
const STUCK_MS = 10 * 60_000;

export async function enqueue(kind: JobKind, refId: string) {
  const d = await db();
  const [job] = await d.insert(curieJobs).values({ kind, refId }).returning();
  return job;
}

/** Atomically claims one job (queued, or running but stuck). Returns null if someone else got it. */
export async function claim(jobId: string, now = new Date()): Promise<Job | null> {
  const d = await db();
  const stuck = new Date(now.getTime() - STUCK_MS);
  const [job] = await d
    .update(curieJobs)
    .set({ status: "running", attempts: sql`${curieJobs.attempts} + 1`, updatedAt: now })
    .where(and(eq(curieJobs.id, jobId), sql`(${curieJobs.status} = 'queued' or (${curieJobs.status} = 'running' and ${curieJobs.updatedAt} < ${stuck.toISOString()}::timestamptz))`, sql`${curieJobs.attempts} < ${MAX_ATTEMPTS}`))
    .returning();
  return job ?? null;
}

export async function finish(jobId: string, error?: string) {
  const d = await db();
  const [job] = await d.select().from(curieJobs).where(eq(curieJobs.id, jobId));
  // A failed attempt goes back to the queue until MAX_ATTEMPTS, then stays failed.
  const status = !error ? "done" : (job?.attempts ?? MAX_ATTEMPTS) >= MAX_ATTEMPTS ? "failed" : "queued";
  await d.update(curieJobs).set({ status, error: error?.slice(0, 500) ?? null, updatedAt: new Date() }).where(eq(curieJobs.id, jobId));
  return status;
}

/** Jobs stuck "running" with no attempts left (the function died on its last try): mark them failed. */
export async function failStuck(now = new Date()) {
  const d = await db();
  const stuck = new Date(now.getTime() - STUCK_MS);
  const rows = await d
    .update(curieJobs)
    .set({ status: "failed", error: "timed out", updatedAt: now })
    .where(and(eq(curieJobs.status, "running"), lt(curieJobs.updatedAt, stuck), gte(curieJobs.attempts, MAX_ATTEMPTS)))
    .returning({ id: curieJobs.id });
  return rows.length;
}

/** Jobs the sweep should try: queued and due, or running for too long, with attempts left. */
export async function dueJobs(kinds: JobKind[], limit = 10, now = new Date()) {
  const d = await db();
  return d
    .select()
    .from(curieJobs)
    .where(and(inArray(curieJobs.kind, kinds), inArray(curieJobs.status, ["queued", "running"]), lte(curieJobs.runAfter, now), lt(curieJobs.attempts, MAX_ATTEMPTS)))
    .orderBy(asc(curieJobs.createdAt))
    .limit(limit);
}

/** Runs one job through a handler with claim/finish bookkeeping. Safe to call from after() and from the sweep. */
export async function runJob(jobId: string, handler: (job: Job) => Promise<void>) {
  const job = await claim(jobId);
  if (!job) return "skipped" as const;
  try {
    await handler(job);
    return finish(job.id);
  } catch (e) {
    // Ids and the error's type only: a provider error can quote what was sent.
    console.error("curie job failed", job.kind, job.id, e instanceof Error ? e.name : "error");
    return finish(job.id, e instanceof Error ? e.message : String(e));
  }
}
