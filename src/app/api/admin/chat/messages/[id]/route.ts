import type { NextRequest } from "next/server";
import { deleteMessage, editMessage, messageHistory } from "@/lib/team/chat";
import { handle, str } from "@/lib/team/route";

// One chat message: GET its edit history, PATCH to edit your own, DELETE (sender or admin; goes to Recently deleted).
export async function GET(req: NextRequest, ctx: RouteContext<"/api/admin/chat/messages/[id]">) {
  const { id } = await ctx.params;
  return handle(req, false, async (actor) => messageHistory(actor, id));
}

export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/admin/chat/messages/[id]">) {
  const { id } = await ctx.params;
  return handle(req, true, async (actor, b) => editMessage(actor, id, str(b.body)));
}

export async function DELETE(req: NextRequest, ctx: RouteContext<"/api/admin/chat/messages/[id]">) {
  const { id } = await ctx.params;
  return handle(req, true, async (actor) => {
    const r = await deleteMessage(actor, id);
    return r.ok ? r : { ...r, status: 403 };
  });
}
