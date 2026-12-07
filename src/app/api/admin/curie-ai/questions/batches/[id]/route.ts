import type { NextRequest } from "next/server";
import { json, sameOrigin } from "@/lib/http";
import { batchDetail, reviewBatch } from "@/lib/curie-ai/questions";
import { reviewer } from "../../_reviewer";

/** Studio: one batch with all its questions, failed ones included (with the reasons they failed). */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/admin/curie-ai/questions/batches/[id]">) {
  const r = await reviewer();
  if ("response" in r) return r.response;
  const detail = await batchDetail((await ctx.params).id);
  if (!detail) return json({ error: "not_found" }, 404);
  return json(detail);
}

/** Studio: { action: "approve" | "reject" } for the whole batch. Audit-logged. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/curie-ai/questions/batches/[id]">) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const r = await reviewer();
  if ("response" in r) return r.response;
  const body = (await req.json().catch(() => ({}))) as { action?: unknown };
  if (body.action !== "approve" && body.action !== "reject") return json({ error: "action" }, 400);
  const res = await reviewBatch(r.staff, (await ctx.params).id, body.action);
  if (!res) return json({ error: "not_found" }, 404);
  if ("error" in res) return json(res, 409);
  return json(res);
}
