import type { NextRequest } from "next/server";
import { studioActor } from "@/lib/auth/viewer";
import { retireCatalogKit } from "@/lib/curie-ai/catalog-admin";
import { json, sameOrigin } from "@/lib/http";

/** Studio: POST retires a catalog kit (status=retired; never deleted). Permission "kits". → { kit } | 404 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/curie-ai/catalog/[kitId]/retire">) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await studioActor("kits");
  if (!actor) return json({ error: "forbidden" }, 403);
  const r = await retireCatalogKit(actor, (await ctx.params).kitId);
  if (!r.ok) return r.notFound ? json({ error: "not_found" }, 404) : json({ error: "invalid", message: r.error }, 400);
  return json({ kit: r.value });
}
