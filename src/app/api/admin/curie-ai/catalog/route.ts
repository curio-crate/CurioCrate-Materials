import type { NextRequest } from "next/server";
import { studioActor } from "@/lib/auth/viewer";
import { CATALOG_STATUSES, createCatalogKit, listCatalog, type CatalogStatus } from "@/lib/curie-ai/catalog-admin";
import { json, sameOrigin } from "@/lib/http";

/*
 * Studio: the Curie.AI kit catalog (permission "kits").
 * GET  ?status=active|draft|retired → { kits: CatalogRow[] }
 * POST CatalogInput                 → 201 { kit } | 400 { error, field }
 */

export async function GET(req: NextRequest) {
  if (!(await studioActor("kits"))) return json({ error: "forbidden" }, 403);
  const s = req.nextUrl.searchParams.get("status");
  const status = (CATALOG_STATUSES as readonly string[]).includes(s ?? "") ? (s as CatalogStatus) : undefined;
  return json({ kits: await listCatalog({ status }) });
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await studioActor("kits");
  if (!actor) return json({ error: "forbidden" }, 403);
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return json({ error: "bad_request", message: "Send the kit as JSON." }, 400);
  const r = await createCatalogKit(actor, body);
  if (!r.ok) return json({ error: "invalid", message: r.error, field: r.field ?? null }, 400);
  return json({ kit: r.value }, 201);
}
