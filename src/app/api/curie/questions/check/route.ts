import type { NextRequest } from "next/server";
import { currentActor } from "@/lib/curie-ai/actor";
import { authorize, curieErrorResponse } from "@/lib/curie-ai/gateway";
import { checkAnswer } from "@/lib/curie-ai/questions";
import { json, sameOrigin } from "@/lib/http";

/** The instant answer check: { id, answer } → { correct, explanation }. No model call; never returns the key. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await currentActor();
  try {
    await authorize(actor, "questions.read");
  } catch (e) {
    return curieErrorResponse(e);
  }
  const body = (await req.json().catch(() => ({}))) as { id?: unknown; answer?: unknown };
  const id = typeof body.id === "string" ? body.id.trim().slice(0, 64) : "";
  const answer = typeof body.answer === "string" || typeof body.answer === "number" ? String(body.answer) : "";
  if (!id) return json({ error: "id" }, 400);
  const r = await checkAnswer(actor, id, answer);
  if (!r) return json({ error: "not_found" }, 404);
  return json(r);
}
