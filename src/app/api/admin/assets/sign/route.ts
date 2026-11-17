import type { NextRequest } from "next/server";
import { studioMember } from "@/lib/auth/viewer";
import { ASSET_MAX_MB, assetKindOf, assetMime } from "@/lib/assets-shared";
import { newAssetKey } from "@/lib/assets";
import { json, sameOrigin } from "@/lib/http";
import { presignUpload } from "@/lib/storage";

// Asset library upload, step 1: checks name and size, returns a presigned PUT (the original, or its thumbnail).
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await studioMember();
  if (!actor) return json({ error: "Studio sign-in required." }, 401);
  if (actor.role === "viewer") return json({ error: "Viewers can't add assets." }, 403);
  const b = (await req.json().catch(() => ({}))) as { name?: string; size?: number; thumb?: boolean };
  const name = String(b.name ?? "").slice(0, 200);
  const size = Number(b.size ?? 0);
  if (b.thumb) {
    if (size > 2 * 1024 * 1024) return json({ error: "Thumbnail too large." }, 400);
    const key = newAssetKey("thumb.jpg", true);
    return json({ key, ...(await presignUpload(key, "image/jpeg")) });
  }
  const kind = assetKindOf(name);
  if (!name || !size || !kind) return json({ error: "Upload an image (PNG, JPG, WebP, GIF), an SVG diagram, a video (MP4, MOV, WebM) or a PDF." }, 400);
  if (size > ASSET_MAX_MB[kind] * 1024 * 1024) return json({ error: `${name} is larger than ${ASSET_MAX_MB[kind]} MB.` }, 400);
  const key = newAssetKey(name);
  return json({ key, ...(await presignUpload(key, assetMime(name))) });
}
