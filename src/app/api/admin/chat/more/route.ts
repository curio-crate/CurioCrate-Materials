import type { NextRequest } from "next/server";
import { addBookmark, getChannelSetting, listBookmarks, listPins, listSaved, removeBookmark, setChannelSetting, typing } from "@/lib/team/chat";
import { date, handle, str } from "@/lib/team/route";
import { cancelReminder, cancelScheduled, createReminder, listReminders, listScheduled, scheduleMessage } from "@/lib/team/schedule";

// The rest of chat in one place: pins, saved items, bookmarks, per-channel notification settings, typing,
// scheduled messages and reminders. GET ?what=pins|saved|bookmarks|settings|scheduled|reminders[&channel=];
// POST { what, ... }.
export async function GET(req: NextRequest) {
  return handle(req, false, async (actor) => {
    const sp = req.nextUrl.searchParams;
    const channel = sp.get("channel") ?? "";
    switch (sp.get("what")) {
      case "pins":
        return listPins(actor, channel);
      case "saved":
        return listSaved(actor);
      case "bookmarks":
        return listBookmarks(actor, channel);
      case "settings":
        return { ok: true, ...(await getChannelSetting(actor.adminId, channel)) };
      case "scheduled":
        return { ok: true, scheduled: (await listScheduled(actor)).map((s) => ({ id: s.id, channel: s.channelId, body: s.body, dueAt: s.dueAt.toISOString(), parentId: s.parentId })) };
      case "reminders":
        return { ok: true, reminders: (await listReminders(actor)).map((r) => ({ id: r.id, text: r.text, messageId: r.messageId, dueAt: r.dueAt.toISOString() })) };
      default:
        return { ok: false, error: "Unknown list." };
    }
  });
}

export async function POST(req: NextRequest) {
  return handle(req, true, async (actor, b) => {
    const channel = str(b.channel, 200);
    switch (b.what) {
      case "bookmark":
        return addBookmark(actor, channel, { title: str(b.title, 200), url: str(b.url, 2000) });
      case "unbookmark":
        return removeBookmark(actor, str(b.id, 40));
      case "settings":
        return setChannelSetting(actor, channel, { level: b.level === undefined ? undefined : str(b.level, 20), mutedUntil: b.mutedUntil === undefined ? undefined : date(b.mutedUntil) });
      case "typing":
        return typing(actor, channel, str(b.parentId, 40) || null);
      case "schedule":
        return scheduleMessage(actor, { channel, body: str(b.body), dueAt: date(b.dueAt) ?? new Date(NaN), parentId: str(b.parentId, 40) || null });
      case "unschedule":
        return cancelScheduled(actor, str(b.id, 40));
      case "remind":
        return createReminder(actor, { text: str(b.text, 300), messageId: str(b.messageId, 40) || null, dueAt: date(b.dueAt) ?? new Date(NaN) });
      case "unremind":
        return cancelReminder(actor, str(b.id, 40));
      default:
        return { ok: false, error: "Unknown action." };
    }
  });
}
