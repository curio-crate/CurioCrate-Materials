import type { NextRequest } from "next/server";
import { currentActor } from "@/lib/curie-ai/actor";
import { authorize, curieErrorResponse } from "@/lib/curie-ai/gateway";
import { questionsFor } from "@/lib/curie-ai/questions";
import { json } from "@/lib/http";

/**
 * Home screen questions (docs/curie-ai/api-questions.md). Reads the nightly cache only: never calls a model.
 * The account type picks the set; students never get answer keys. Guests get the fixed public set, cacheable.
 */
export async function GET(req: NextRequest) {
  const actor = await currentActor();
  try {
    await authorize(actor, "questions.read");
  } catch (e) {
    return curieErrorResponse(e);
  }
  const unit = req.nextUrl.searchParams.get("unit");
  const view = await questionsFor(actor, { unit: actor.type === "teacher" || actor.type === "staff" ? unit : null });
  // Vary: Cookie, so a browser or CDN never hands the public guest set to a signed-in account (or the reverse).
  const headers: Record<string, string> = actor.type === "guest" ? { "Cache-Control": "public, max-age=3600", Vary: "Cookie" } : { Vary: "Cookie" };
  return json(view, 200, headers);
}
