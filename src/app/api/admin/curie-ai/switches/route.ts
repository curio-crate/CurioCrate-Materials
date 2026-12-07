import type { NextRequest } from "next/server";
import { studioActor } from "@/lib/auth/viewer";
import { listSwitches, setRoleSwitch } from "@/lib/curie-ai/catalog-admin";
import { json, sameOrigin } from "@/lib/http";

/*
 * Studio: per-role kill switches (permission "security": Admins only).
 * GET                                       → { switches: [{ role, enabled, reason, updatedBy, updatedAt }] }
 * POST { role, enabled: boolean, reason? }  → { switch } | 400 { error, field }   (reason required to switch off)
 */

export async function GET() {
  if (!(await studioActor("security"))) return json({ error: "forbidden" }, 403);
  return json({ switches: await listSwitches() });
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await studioActor("security");
  if (!actor) return json({ error: "forbidden" }, 403);
  const body = (await req.json().catch(() => null)) as { role?: unknown; enabled?: unknown; reason?: unknown } | null;
  if (typeof body?.enabled !== "boolean") return json({ error: "bad_request", message: "Send { role, enabled: true | false, reason }." }, 400);
  const r = await setRoleSwitch(actor, body.role, body.enabled, body.reason);
  if (!r.ok) return json({ error: "invalid", message: r.error, field: r.field ?? null }, 400);
  return json({ switch: r.value });
}
