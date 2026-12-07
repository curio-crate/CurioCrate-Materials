import type { NextRequest } from "next/server";
import { studioActor } from "@/lib/auth/viewer";
import { getCatalogRow, updateCatalogKit } from "@/lib/curie-ai/catalog-admin";
import { json, sameOrigin } from "@/lib/http";

/*
 * Studio: one catalog kit (permission "kits").
 * GET                         → { kit } | 404
 * PATCH Partial<CatalogInput> → { kit } | 400 { error, field } | 404   (kit_id itself never changes)
 */

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/admin/curie-ai/catalog/[kitId]">) {
  if (!(await studioActor("kits"))) return json({ error: "forbidden" }, 403);
  const kit = await getCatalogRow((await ctx.params).kitId);
  return kit ? json({ kit }) : json({ error: "not_found" }, 404);
}

export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/admin/curie-ai/catalog/[kitId]">) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await studioActor("kits");
  if (!actor) return json({ error: "forbidden" }, 403);
  const { kitId } = await ctx.params;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return json({ error: "bad_request", message: "Send the changed fields as JSON." }, 400);
  const r = await updateCatalogKit(actor, kitId, body);
  if (!r.ok) return r.notFound ? json({ error: "not_found" }, 404) : json({ error: "invalid", message: r.error, field: r.field ?? null }, 400);
  return json({ kit: r.value });
}
