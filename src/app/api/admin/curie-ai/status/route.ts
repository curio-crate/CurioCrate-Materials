import { studioActor } from "@/lib/auth/viewer";
import { roleStatus } from "@/lib/curie-ai/config";
import { usageSince } from "@/lib/curie-ai/gateway";
import { json } from "@/lib/http";

/*
 * Studio: GET → { roles, usage, since } (permission "security": Admins only).
 * roles: which Curie.AI roles run live and why not. Only whether each key is set, never the key or any part of it.
 * usage: model calls in the last 30 days, grouped by role, account type, school and mode.
 */
export async function GET() {
  if (!(await studioActor("security"))) return json({ error: "forbidden" }, 403);
  const since = new Date(Date.now() - 30 * 86400_000);
  const roles = roleStatus().map((r) => ({ role: r.role, label: r.label, provider: r.provider, keyVar: r.keyVar, keySet: r.keySet, model: r.model, mode: r.mode, detail: r.detail }));
  return json({ roles, usage: await usageSince(since), since: since.toISOString() });
}
