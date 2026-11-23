import type { NextRequest } from "next/server";
import { attachFiles } from "@/lib/google/drive";
import { channelMessages, sendMessage } from "@/lib/team/chat";
import { handle, str } from "@/lib/team/route";

// Studio chat. GET polls a conversation (everything sent, edited, deleted or restored since `since`); POST sends a
// message (text, uploaded files, optional thread parent, optional Google Drive files to attach).
export async function GET(req: NextRequest) {
  return handle(req, false, async (actor) => {
    const sp = req.nextUrl.searchParams;
    const since = sp.get("since") ? new Date(sp.get("since")!) : null;
    const r = await channelMessages(actor, sp.get("channel") ?? "", since && !Number.isNaN(since.getTime()) ? since : null);
    return r.ok ? r : { ...r, status: 403 };
  });
}

export async function POST(req: NextRequest) {
  return handle(req, true, async (actor, b) => {
    const file = b.file as { key?: string; name?: string } | null | undefined;
    const files = Array.isArray(b.files) ? (b.files as { key?: string; name?: string }[]).filter((f) => f?.key).map((f) => ({ key: str(f.key, 300), name: str(f.name, 200) })) : [];
    const drive = Array.isArray(b.driveIds) ? (b.driveIds as unknown[]).map((x) => str(x, 200)).filter(Boolean) : [];
    const body = str(b.body);
    const r = await sendMessage(actor, {
      channel: str(b.channel, 200),
      body: body.trim() ? body : drive.length ? `📎 Shared ${drive.length === 1 ? "a Drive file" : `${drive.length} Drive files`}` : "",
      file: file?.key ? { key: str(file.key, 300), name: str(file.name, 200) } : null,
      files,
      parentId: str(b.parentId, 40) || null,
    });
    if (r.ok && drive.length) {
      const a = await attachFiles(actor, `message:${r.message.id}`, drive);
      if (!a.ok) return { ok: true, message: r.message, warning: a.error };
      return { ok: true, message: { ...r.message, drive: a.files } };
    }
    return r;
  });
}
