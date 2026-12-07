import "server-only";
import { studioActor } from "@/lib/auth/viewer";
import { authorize, curieErrorResponse } from "@/lib/curie-ai/gateway";
import type { Actor } from "@/lib/curie-ai/policy";
import type { StaffActor } from "@/lib/curie-ai/questions";
import { json } from "@/lib/http";

/**
 * Question review is curriculum work: a Studio session whose role has the "lessons" permission, which is then a
 * Curie.AI staff actor with the questions.review capability. Returns the reviewer, or the error response to send.
 */
export async function reviewer(): Promise<{ staff: StaffActor } | { response: Response }> {
  const a = await studioActor("lessons");
  if (!a) return { response: json({ error: "forbidden" }, 403) };
  const actor: Actor = { type: "staff", key: `s:${a.adminId}`, orgId: null, staffId: a.adminId };
  try {
    await authorize(actor, "questions.review");
  } catch (e) {
    return { response: curieErrorResponse(e) };
  }
  return { staff: { adminId: a.adminId, email: a.email } };
}
