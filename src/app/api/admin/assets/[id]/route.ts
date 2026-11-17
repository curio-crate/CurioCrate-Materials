import type { NextRequest } from "next/server";
import { studioMember } from "@/lib/auth/viewer";
import { getAsset } from "@/lib/assets";
import { getObjectBytes, signedFileUrl } from "@/lib/storage";

// Serves a library asset to signed-in Studio accounts only. Images, diagrams and thumbnails are sent from here with
// their real type (an SVG opened directly downloads instead of rendering); videos and PDFs go to a short-lived
// storage link.
export async function GET(req: NextRequest, ctx: RouteContext<"/api/admin/assets/[id]">) {
  if (!(await studioMember())) return new Response("Studio sign-in required", { status: 401 });
  const { id } = await ctx.params;
  const a = await getAsset(id);
  if (!a) return new Response("Not found", { status: 404 });
  const sp = req.nextUrl.searchParams;
  const thumb = sp.get("thumb") === "1" && a.thumbKey;
  if (thumb || a.kind === "image" || a.kind === "diagram") {
    const bytes = await getObjectBytes(thumb ? a.thumbKey! : a.fileKey);
    if (!bytes) return new Response("Not found", { status: 404 });
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": thumb ? "image/jpeg" : a.mime,
        // SVG can carry script, and the app-wide CSP (next.config.ts) replaces a route's own CSP, so an SVG opened
        // directly is always a download. <img> tags ignore Content-Disposition and still show it as a picture.
        "Content-Disposition": `${sp.get("download") || (!thumb && a.mime === "image/svg+xml") ? "attachment" : "inline"}; filename="${a.fileName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=300",
      },
    });
  }
  return Response.redirect(new URL(await signedFileUrl(a.fileKey, a.fileName, { inline: !sp.get("download") }), req.nextUrl.origin), 302);
}
