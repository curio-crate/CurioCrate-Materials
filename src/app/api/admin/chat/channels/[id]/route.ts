import type { NextRequest } from "next/server";
import { studioMember } from "@/lib/auth/viewer";
import { json, sameOrigin } from "@/lib/http";
import { addMembers, archiveChannel, getChannel, joinChannel, leaveChannel, removeMember, updateChannel } from "@/lib/team/channels";

// One conversation: GET its details (members included); PATCH name/topic/purpose; POST an action
// ({ action: "join" | "leave" | "archive" | "unarchive" | "add" | "remove", memberIds?, memberId? }).
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/admin/chat/channels/[id]">) {
  const actor = await studioMember();
  if (!actor) return json({ error: "Studio sign-in required." }, 401);
  const c = await getChannel(actor.adminId, (await ctx.params).id);
  return c ? json({ channel: c }) : json({ error: "You can't open that conversation." }, 403);
}

export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/admin/chat/channels/[id]">) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await studioMember();
  if (!actor) return json({ error: "Studio sign-in required." }, 401);
  const b = (await req.json().catch(() => ({}))) as { name?: string; topic?: string; purpose?: string };
  const r = await updateChannel(actor, (await ctx.params).id, { name: b.name, topic: b.topic, purpose: b.purpose });
  return r.ok ? json(r) : json({ error: r.error }, 400);
}

export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/chat/channels/[id]">) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const actor = await studioMember();
  if (!actor) return json({ error: "Studio sign-in required." }, 401);
  const { id } = await ctx.params;
  const b = (await req.json().catch(() => ({}))) as { action?: string; memberIds?: string[]; memberId?: string };
  let r;
  switch (b.action) {
    case "join":
      r = await joinChannel(actor, id);
      break;
    case "leave":
      r = await leaveChannel(actor, id);
      break;
    case "archive":
      r = await archiveChannel(actor, id, true);
      break;
    case "unarchive":
      r = await archiveChannel(actor, id, false);
      break;
    case "add":
      r = await addMembers(actor, id, Array.isArray(b.memberIds) ? b.memberIds.map(String) : []);
      break;
    case "remove":
      r = await removeMember(actor, id, String(b.memberId ?? ""));
      break;
    default:
      return json({ error: "Unknown action." }, 400);
  }
  return r.ok ? json(r) : json({ error: r.error }, 400);
}
