import type { NextRequest } from "next/server";
import { canRead } from "@/lib/team/channels";
import { driveCardDTO } from "@/lib/team/chat";
import { activeHuddle, huddleConfigured, huddlePresence, joinHuddle } from "@/lib/team/huddles";
import { setPresence } from "@/lib/team/presence";
import { pushConfigured, removePushSubscription, savePushSubscription, vapidPublicKey } from "@/lib/team/push";
import { date, handle, str } from "@/lib/team/route";
import { getNotifyPrefs, setNotifyPrefs } from "@/lib/team/schedule";
import { quickSwitch, searchDriveFiles, searchMessages } from "@/lib/team/search";

// Workspace-wide endpoints: search, the quick switcher, huddles, browser push, notification preferences and presence.
// GET ?what=search&q= | switch&q= | huddle&channel= | push | prefs. POST { what, ... }.
export async function GET(req: NextRequest) {
  return handle(req, false, async (actor) => {
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q") ?? "";
    switch (sp.get("what")) {
      case "search": {
        const r = await searchMessages(actor, q);
        const drive = await searchDriveFiles(actor, r.filters.text);
        return { ok: true, hits: r.hits, filters: r.filters, drive: drive.map((f) => driveCardDTO(f, null)) };
      }
      case "switch":
        return { ok: true, items: await quickSwitch(actor, q) };
      case "huddle": {
        const channel = sp.get("channel") ?? "";
        if (!(await canRead(actor.adminId, channel))) return { ok: false, status: 403, error: "You can't open that conversation." };
        const h = await activeHuddle(channel);
        return { ok: true, configured: huddleConfigured(), huddle: h ? { id: h.id, participants: h.participants, startedAt: h.startedAt.toISOString() } : null };
      }
      case "push":
        return { ok: true, configured: pushConfigured(), key: vapidPublicKey() };
      case "prefs":
        return { ok: true, prefs: await getNotifyPrefs(actor.adminId) };
      default:
        return { ok: false, error: "Unknown request." };
    }
  });
}

export async function POST(req: NextRequest) {
  return handle(req, true, async (actor, b) => {
    switch (b.what) {
      case "huddle": {
        const channel = str(b.channel, 200);
        if (b.action === "join") return joinHuddle(actor, channel);
        return huddlePresence(actor, channel, b.action === "leave");
      }
      case "subscribe":
        return savePushSubscription(actor.adminId, (b.subscription ?? {}) as never);
      case "unsubscribe":
        return removePushSubscription(actor.adminId, str(b.endpoint, 2000));
      case "prefs":
        return setNotifyPrefs(actor.adminId, (b.prefs ?? {}) as never);
      case "presence": {
        const p = (b.presence ?? {}) as Record<string, unknown>;
        const dto = await setPresence(actor.adminId, {
          status: p.status === "away" ? "away" : p.status === "auto" ? "auto" : undefined,
          statusText: p.statusText === undefined ? undefined : str(p.statusText, 100),
          dndUntil: p.dndUntil === undefined ? undefined : date(p.dndUntil),
        });
        return { ok: true, presence: dto };
      }
      default:
        return { ok: false, error: "Unknown action." };
    }
  });
}
