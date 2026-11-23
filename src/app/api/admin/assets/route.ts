import { revalidatePath } from "next/cache";
import type { NextRequest } from "next/server";
import { studioMember } from "@/lib/auth/viewer";
import { createAsset } from "@/lib/assets";
import { json, sameOrigin } from "@/lib/http";

// Asset library upload, step 2: the browser has PUT the file (and a thumbnail); check the bytes and record it.
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await studioMember();
  if (!actor) return json({ error: "Studio sign-in required." }, 401);
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const num = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : null);
  const r = await createAsset(actor, {
    key: String(b.key ?? ""),
    thumbKey: b.thumbKey ? String(b.thumbKey) : null,
    name: String(b.name ?? ""),
    fileName: String(b.fileName ?? "").slice(0, 200),
    alt: String(b.alt ?? ""),
    tags: Array.isArray(b.tags) ? b.tags.map(String) : [],
    width: num(b.width),
    height: num(b.height),
    durationSec: num(b.durationSec),
    originalBytes: num(b.originalBytes),
  });
  if (!r.ok) return json({ error: r.error }, 400);
  revalidatePath("/admin/assets");
  return json({ ok: true, id: r.id });
}
