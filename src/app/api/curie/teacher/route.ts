import type { NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { ownedClass } from "@/lib/classes";
import { curieTurn, type CurieEvent } from "@/lib/curie-teacher/agent";
import { json, sameOrigin } from "@/lib/http";
import { allow } from "@/lib/rate-limit";

/**
 * One Curie turn for a teacher, streamed as newline-delimited JSON events (text as it arrives, then action cards).
 * Teachers only; the class is checked against the teacher's own classes.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const v = await getViewer();
  if (!v?.org) return json({ error: "Sign in as a teacher first." }, 401);
  if (!(await allow("curieTeacher", v.teacher.id))) return json({ error: "Slow down a little: try again in a minute." }, 429);
  const body = (await req.json().catch(() => ({}))) as { message?: string; threadId?: string; classId?: string; page?: string };
  const cls = body.classId ? await ownedClass(body.classId, v.teacher.id) : null;
  const me = { teacherId: v.teacher.id, orgId: v.org.id, name: v.teacher.name, isAdmin: v.teacher.isOrgAdmin, currentClassId: cls?.id ?? null };
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: CurieEvent) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      try {
        await curieTurn({ me, threadId: body.threadId ?? null, message: String(body.message ?? ""), page: body.page?.slice(0, 80) ?? null }, emit);
      } catch (e) {
        console.error("curie teacher turn", e);
        emit({ t: "error", message: "Something went wrong. Try again." });
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
