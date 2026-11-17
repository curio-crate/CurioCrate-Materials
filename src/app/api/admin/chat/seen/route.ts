import type { NextRequest } from "next/server";
import { studioMember } from "@/lib/auth/viewer";
import { json, sameOrigin } from "@/lib/http";
import { markSeen } from "@/lib/team/chat";

// The browser reports that a conversation has been seen (visible, focused, scrolled to the end). Read markers only
// move here and when a conversation is opened, never from a background poll.
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await studioMember();
  if (!actor) return json({ error: "Studio sign-in required." }, 401);
  const b = (await req.json().catch(() => ({}))) as { channel?: string; at?: string };
  const at = b.at ? new Date(b.at) : new Date();
  const r = await markSeen(actor, String(b.channel ?? ""), Number.isNaN(at.getTime()) ? new Date() : at);
  return r.ok ? json(r) : json({ error: r.error }, 403);
}
