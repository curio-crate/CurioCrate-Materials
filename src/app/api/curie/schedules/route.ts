import type { NextRequest } from "next/server";
import { currentActor } from "@/lib/curie-ai/actor";
import { authorize, curieErrorResponse } from "@/lib/curie-ai/gateway";
import { schoolOrderList } from "@/lib/curie-ai/yearplan";
import { json } from "@/lib/http";

// The school order list (read-only): accepted kits across the school's teachers' year plans, with week, order-by
// date, owned or needs ordering, and kits needed (class sizes as counts only). School and district admins see their
// own school (a district sees its schools); Curiocrate staff pass ?org=<id> for any school. Teachers get 403.

export async function GET(req: NextRequest) {
  const actor = await currentActor();
  try {
    await authorize(actor, "integrator.schedules.read");
  } catch (e) {
    return curieErrorResponse(e);
  }
  const asked = req.nextUrl.searchParams.get("org");
  const orgId = actor.type === "staff" ? asked : actor.orgId;
  if (!orgId) return json({ error: "org", message: actor.type === "staff" ? "Choose a school (?org=<id>)." : "Your account isn't linked to a school." }, 400);
  if (actor.type !== "staff" && asked && asked !== actor.orgId) return json({ error: "forbidden", message: "You can only see your own school's order list." }, 403);
  const list = await schoolOrderList(orgId);
  return list ? json(list) : json({ error: "not_found", message: "That school doesn't exist." }, 404);
}
