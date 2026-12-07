import type { NextRequest } from "next/server";
import { json, sameOrigin } from "@/lib/http";
import { reviewQuestion } from "@/lib/curie-ai/questions";
import { reviewer } from "../../_reviewer";

/** Studio: { action: "approve" | "reject" } for one question. A question that failed its checks can't be approved. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/curie-ai/questions/items/[id]">) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const r = await reviewer();
  if ("response" in r) return r.response;
  const body = (await req.json().catch(() => ({}))) as { action?: unknown };
  if (body.action !== "approve" && body.action !== "reject") return json({ error: "action" }, 400);
  const res = await reviewQuestion(r.staff, (await ctx.params).id, body.action);
  if (!res) return json({ error: "not_found" }, 404);
  if ("error" in res) return json(res, 409);
  return json(res);
}
