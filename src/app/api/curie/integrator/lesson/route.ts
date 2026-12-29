import type { NextRequest } from "next/server";
import { z } from "zod";
import { currentActor } from "@/lib/curie-ai/actor";
import { authorize, curieErrorResponse } from "@/lib/curie-ai/gateway";
import { LESSON_ERROR_STATUS, LESSON_MAX_CHARS, recommendForLesson, REQUEST_MAX_CHARS } from "@/lib/curie-ai/integrator-lesson";
import { json, sameOrigin } from "@/lib/http";
import { allow } from "@/lib/rate-limit";

/*
 * POST /api/curie/integrator/lesson: Teacher Integrator, lesson mode (Gemini, small model, "lookup" role).
 * Teachers and staff only; a student, guest or school admin gets 403 from authorize(). Request and response:
 * docs/curie-ai/api-integrator-lesson.md.
 */

const Body = z
  .object({
    lessonText: z.string().max(LESSON_MAX_CHARS).optional(),
    contentSlug: z
      .string()
      .max(200)
      .regex(/^[a-z0-9-]+$/)
      .optional(),
    request: z.string().max(REQUEST_MAX_CHARS).optional(),
    periods: z.number().int().min(1).max(30).optional(),
    classId: z.uuid().optional(),
  })
  .strict()
  .refine((b) => [b.lessonText, b.contentSlug, b.request].filter((x) => x !== undefined && x.trim() !== "").length === 1, { message: "give exactly one of lessonText, contentSlug or request" });

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await currentActor();
  try {
    await authorize(actor, "integrator.lesson", "lookup");
  } catch (e) {
    return curieErrorResponse(e);
  }
  if (!(await allow("curieLookup", actor.key))) return json({ error: "slow_down" }, 429);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid", message: "Paste a lesson (up to 20,000 characters), pick one from your library, or type a short request." }, 400);

  try {
    const r = await recommendForLesson(actor, parsed.data);
    if (!r.ok) return json({ error: r.error }, LESSON_ERROR_STATUS[r.error]);
    const { ok: _ok, ...body } = r;
    return json(body);
  } catch (e) {
    return curieErrorResponse(e);
  }
}
