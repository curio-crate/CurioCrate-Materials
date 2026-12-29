import type { NextRequest } from "next/server";
import { currentActor } from "@/lib/curie-ai/actor";
import { authorize } from "@/lib/curie-ai/gateway";
import { planErrorResponse, teacherCalendar } from "@/lib/curie-ai/yearplan";
import { json } from "@/lib/http";

// The teacher's Curie calendar: accepted weeks across their year plans (?plan=<id> for one plan).

export async function GET(req: NextRequest) {
  const actor = await currentActor();
  try {
    await authorize(actor, "integrator.yearplan");
    return json({ weeks: await teacherCalendar(actor, req.nextUrl.searchParams.get("plan")) });
  } catch (e) {
    return planErrorResponse(e);
  }
}
