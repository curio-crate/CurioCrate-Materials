import type { NextRequest } from "next/server";
import { threadMessages } from "@/lib/team/chat";
import { handle } from "@/lib/team/route";

export async function GET(req: NextRequest, ctx: RouteContext<"/api/admin/chat/thread/[id]">) {
  const { id } = await ctx.params;
  return handle(req, false, async (actor) => threadMessages(actor, id));
}
