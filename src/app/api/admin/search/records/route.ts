import type { NextRequest } from "next/server";
import { studioMember } from "@/lib/auth/viewer";
import { json } from "@/lib/http";
import { globalSearch } from "@/lib/ops";

// Global search, the records half (Phase 5): kits, lessons, to-dos, links and assets this person may read. Chat and
// Google Drive files are searched by /api/admin/workspace?what=search.
export async function GET(req: NextRequest) {
  const actor = await studioMember();
  if (!actor) return json({ error: "Studio sign-in required." }, 401);
  const hits = await globalSearch(actor, req.nextUrl.searchParams.get("q") ?? "");
  return json({ hits: hits.filter((h) => h.type !== "message") });
}
