import type { NextRequest } from "next/server";
import { studioMember } from "@/lib/auth/viewer";
import { json, sameOrigin } from "@/lib/http";
import { browseChannels, createChannel, createGroupDm, listChannelsFor } from "@/lib/team/channels";

// Conversations. GET lists this person's conversations (and, with ?browse=1, every public channel to join).
// POST creates a channel ({ name, kind, topic, purpose, memberIds }) or a group chat ({ group: memberIds }).
export async function GET(req: NextRequest) {
  const actor = await studioMember();
  if (!actor) return json({ error: "Studio sign-in required." }, 401);
  const mine = await listChannelsFor(actor.adminId);
  if (req.nextUrl.searchParams.get("browse") === "1") return json({ mine, browse: await browseChannels(actor.adminId) });
  return json({ mine });
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await studioMember();
  if (!actor) return json({ error: "Studio sign-in required." }, 401);
  const b = (await req.json().catch(() => ({}))) as { group?: string[]; name?: string; kind?: string; topic?: string; purpose?: string; memberIds?: string[] };
  const ids = (list: unknown) => (Array.isArray(list) ? list.map(String).slice(0, 200) : []);
  const r = Array.isArray(b.group)
    ? await createGroupDm(actor, ids(b.group))
    : await createChannel(actor, { name: String(b.name ?? ""), kind: b.kind === "private" ? "private" : "public", topic: String(b.topic ?? ""), purpose: String(b.purpose ?? ""), memberIds: ids(b.memberIds) });
  return r.ok ? json(r) : json({ error: r.error }, 400);
}
