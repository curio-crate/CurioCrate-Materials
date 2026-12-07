import type { NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { currentActor } from "@/lib/curie-ai/actor";
import { orgAiState, setOrgAi } from "@/lib/curie-ai/org-settings";
import { json, sameOrigin } from "@/lib/http";

/*
 * GET  /api/curie/org-settings  → the signed-in teacher's school or district Curie.AI setting.
 * POST /api/curie/org-settings  { enabled: boolean } → a school or district admin turns all Curie.AI on or off
 *                                for their own organisation. See docs/curie-ai/api-catalog-admin.md.
 * Only adult accounts: a student, guest or Studio session gets 403.
 */

async function viewerFor() {
  const actor = await currentActor();
  if (actor.type !== "teacher" && actor.type !== "school_admin") return null;
  return getViewer();
}

export async function GET() {
  const v = await viewerFor();
  if (!v) return json({ error: "forbidden" }, 403);
  const state = await orgAiState(v);
  if (!state) return json({ error: "no_org" }, 404);
  return json(state);
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const v = await viewerFor();
  if (!v) return json({ error: "forbidden" }, 403);
  const body = (await req.json().catch(() => null)) as { enabled?: unknown } | null;
  if (typeof body?.enabled !== "boolean") return json({ error: "bad_request", message: "Send { enabled: true | false }." }, 400);
  const r = await setOrgAi(v, body.enabled);
  if (!r.ok) return json({ error: r.error }, r.error === "no_org" ? 404 : 403);
  return json(r.state);
}
