import type { NextRequest } from "next/server";
import { json, sameOrigin } from "@/lib/http";
import { activeUnits, draftBatch, listBatches } from "@/lib/curie-ai/questions";
import { reviewer } from "./_reviewer";

/** Studio: question batches by unit and state (?unit=&state=&audience=), plus the active units. */
export async function GET(req: NextRequest) {
  const r = await reviewer();
  if ("response" in r) return r.response;
  const p = req.nextUrl.searchParams;
  const [batches, units] = await Promise.all([listBatches({ unit: p.get("unit"), state: p.get("state"), audience: p.get("audience") }), activeUnits()]);
  return json({
    batches,
    units: units.map((u) => ({ key: u.key, course: u.course, ngss_pe: u.ngssPe, kit_ids: u.kits.map((k) => k.kitId) })),
  });
}

/** Studio: queue a draft batch for one unit { unit, audience }. The /api/cron/curie sweep runs it. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const r = await reviewer();
  if ("response" in r) return r.response;
  const body = (await req.json().catch(() => ({}))) as { unit?: unknown; audience?: unknown };
  const unit = typeof body.unit === "string" ? body.unit : "";
  const audience = body.audience === "teacher" ? "teacher" : body.audience === "student" ? "student" : null;
  if (!unit || !audience) return json({ error: "unit_and_audience" }, 400);
  const batch = await draftBatch(r.staff, unit, audience);
  if (!batch) return json({ error: "unknown_unit" }, 404);
  return json({ batch }, 202);
}
