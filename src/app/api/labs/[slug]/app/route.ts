import { readFile } from "node:fs/promises";
import path from "node:path";
import type { NextRequest } from "next/server";
import { chemLabBySlug } from "@/content/chem-labs";
import { labAccess } from "@/lib/chem-lab-access";
import { json } from "@/lib/http";

// A chemistry lab's HTML file, exactly as it was built, for anyone allowed to open that lab. The file name comes from
// the registry, never from the address.
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/labs/[slug]/app">) {
  const lab = chemLabBySlug((await ctx.params).slug);
  if (!lab) return json({ error: "not_found" }, 404);
  const access = await labAccess(lab.slug);
  if (!access.ok) return json({ error: access.reason }, access.status);
  const html = await readFile(path.join(process.cwd(), "labs", "chemistry", lab.file));
  return new Response(new Uint8Array(html), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, max-age=3600", "X-Robots-Tag": "noindex" },
  });
}
