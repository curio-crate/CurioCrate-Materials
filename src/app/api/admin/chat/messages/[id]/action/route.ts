import type { NextRequest } from "next/server";
import { togglePin, toggleReaction, toggleSaved } from "@/lib/team/chat";
import { date, handle, str } from "@/lib/team/route";
import { createReminder } from "@/lib/team/schedule";

// Small things done to a message: react, pin, save, remind me.
export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/chat/messages/[id]/action">) {
  const { id } = await ctx.params;
  return handle(req, true, async (actor, b) => {
    switch (b.action) {
      case "react":
        return toggleReaction(actor, id, str(b.emoji, 32));
      case "pin":
        return togglePin(actor, id);
      case "save":
        return toggleSaved(actor, id);
      case "remind":
        return createReminder(actor, { messageId: id, dueAt: date(b.dueAt) ?? new Date(NaN) });
      default:
        return { ok: false, error: "Unknown action." };
    }
  });
}
