import type { NextRequest } from "next/server";
import { currentActor } from "@/lib/curie-ai/actor";
import { authorize } from "@/lib/curie-ai/gateway";
import { buildIcs } from "@/lib/curie-ai/ics";
import { calendarIcsEvents, planErrorResponse, teacherCalendar } from "@/lib/curie-ai/yearplan";
import { brand } from "@/config/brand";

// The teacher's accepted weeks as an .ics file for Google Calendar (Settings → Import). ?plan=<id> for one plan.

export async function GET(req: NextRequest) {
  const actor = await currentActor();
  try {
    await authorize(actor, "integrator.yearplan");
    const weeks = await teacherCalendar(actor, req.nextUrl.searchParams.get("plan"));
    const body = buildIcs(calendarIcsEvents(weeks), { name: `${brand.shortName} kits` });
    return new Response(body, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="curiocrate-kits.ics"', "Cache-Control": "no-store" } });
  } catch (e) {
    return planErrorResponse(e);
  }
}
