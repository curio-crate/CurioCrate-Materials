import "server-only";
import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { rateLimits } from "@/db/schema";

/** Budgets per client IP (brief §7): generous for a class of 35 on one school network, tight for guessing. */
export const LIMITS = {
  signin: { max: 60, windowSec: 600 },
  join: { max: 120, windowSec: 600 }, // a whole class joins from one school IP
  redeem: { max: 30, windowSec: 600 },
  checkout: { max: 20, windowSec: 600 },
  studentLogin: { max: 60, windowSec: 600 },
  curieTeacher: { max: 20, windowSec: 60 }, // per teacher: a burst guard on top of the daily message limit
  // Curie.AI gateway (src/lib/curie-ai): burst guards per actor key, on top of the gateway's daily/monthly quotas
  curieLookup: { max: 15, windowSec: 60 },
  curieYearPlan: { max: 5, windowSec: 600 },
  curieTutor: { max: 8, windowSec: 60 },
  // Lab Playground, per designer: autosave every couple of seconds is fine, a runaway script is not
  labSave: { max: 60, windowSec: 60 },
  labWrite: { max: 120, windowSec: 600 }, // new labs, versions, comments, submissions
  labRun: { max: 30, windowSec: 600 }, // results saved for one person from Playground labs
  labInvite: { max: 20, windowSec: 3600 }, // sharing by email: too few tries to go through a list of addresses
} as const;
export type Bucket = keyof typeof LIMITS;

export async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

/**
 * Counts one hit for this bucket and client and says whether it's allowed. Fixed window, one atomic statement, shared by
 * every server instance. Never blocks on its own failure (a broken limiter mustn't lock teachers out).
 */
export async function allow(bucket: Bucket, client?: string) {
  const { max, windowSec } = LIMITS[bucket];
  try {
    const key = `${bucket}:${client ?? (await clientIp())}`;
    const d = await db();
    const [row] = await d
      .insert(rateLimits)
      .values({ key, windowStart: sql`now()`, hits: 1 })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: {
          hits: sql`case when ${rateLimits.windowStart} < now() - make_interval(secs => ${windowSec}) then 1 else ${rateLimits.hits} + 1 end`,
          windowStart: sql`case when ${rateLimits.windowStart} < now() - make_interval(secs => ${windowSec}) then now() else ${rateLimits.windowStart} end`,
        },
      })
      .returning({ hits: rateLimits.hits });
    return row.hits <= max;
  } catch (e) {
    console.error("rate limit check failed", bucket, e);
    return true;
  }
}
