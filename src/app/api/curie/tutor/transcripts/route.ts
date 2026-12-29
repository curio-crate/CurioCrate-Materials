import type { NextRequest } from "next/server";
import { currentActor } from "@/lib/curie-ai/actor";
import { deleteTutorTranscripts, tutorTranscripts } from "@/lib/curie-ai/tutor";
import { json, sameOrigin } from "@/lib/http";

/** GET ?classId= → { ok, conversations } with flagged conversations first. The class's own teacher only. */
export async function GET(req: NextRequest) {
  const actor = await currentActor();
  if (!actor.teacherId) return json({ error: "forbidden" }, 403);
  const r = await tutorTranscripts(actor, req.nextUrl.searchParams.get("classId") ?? "");
  if (!r.ok) return json({ error: r.error, message: r.message }, r.status);
  return json(r);
}

/**
 * DELETE ?classId= → { ok, deleted }. The class's teacher, or an admin of its school or district. Audit-logged.
 * Off until the founders decide (CURIE_TRANSCRIPT_DELETE=on): the Tutor and the older student Curie share
 * curie_messages with nothing to tell their rows apart, so this also deletes the older Curie's chats in that class,
 * which changes an existing student feature (DECISIONS D9). Until then the 30-day retention purge still applies.
 */
export async function DELETE(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  if (process.env.CURIE_TRANSCRIPT_DELETE !== "on") return json({ error: "not_enabled", message: "Deleting transcripts isn't switched on yet. They are deleted automatically after the retention period." }, 403);
  const actor = await currentActor();
  if (!actor.teacherId) return json({ error: "forbidden" }, 403);
  const r = await deleteTutorTranscripts(actor, req.nextUrl.searchParams.get("classId") ?? "");
  if (!r.ok) return json({ error: r.error, message: r.message }, r.status);
  return json(r);
}
