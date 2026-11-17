import type { NextRequest } from "next/server";
import { studioMember } from "@/lib/auth/viewer";
import { json } from "@/lib/http";
import { scopesFor } from "@/lib/team/channels";
import { eventsAfter, latestEventId } from "@/lib/team/events";
import { HEARTBEAT_MS, touchPresence } from "@/lib/team/presence";
import { deliverDueSoon } from "@/lib/team/schedule";

// The live event stream (docs/workspace/00-audit.md 4.1). One connection per open Studio tab, server-sent events.
// Every second it reads ws_events after the browser's cursor for the scopes this person may see and writes them out.
// It closes itself before the platform's function limit; EventSource reconnects with Last-Event-ID so nothing is lost.
// With ?poll=1 it answers once with JSON instead (the fallback when a browser can't hold a stream).

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const TICK_MS = 1000;
const LIFETIME_MS = 280_000;
const SCOPES_REFRESH_MS = 30_000;

function parseCursor(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("cursor") ?? req.headers.get("last-event-id");
  if (raw === null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export async function GET(req: NextRequest) {
  const actor = await studioMember();
  if (!actor) return json({ error: "Studio sign-in required." }, 401);
  const asked = parseCursor(req);
  let cursor: number = asked ?? (await latestEventId());
  let scopes = await scopesFor(actor.adminId);

  if (req.nextUrl.searchParams.get("poll") === "1") {
    await touchPresence(actor.adminId);
    deliverDueSoon();
    const events = await eventsAfter(cursor, scopes);
    return json({ cursor: events.length ? events[events.length - 1].id : cursor, events, now: new Date().toISOString() });
  }

  const enc = new TextEncoder();
  let stop = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (s: string) => {
        if (stop) return;
        try {
          controller.enqueue(enc.encode(s));
        } catch {
          stop = true;
        }
      };
      const finish = () => {
        if (stop) return;
        stop = true;
        try {
          controller.close();
        } catch {}
      };
      req.signal.addEventListener("abort", finish);

      send(`retry: 1500\n`);
      send(`event: ready\ndata: ${JSON.stringify({ cursor, now: new Date().toISOString() })}\n\n`);
      const started = Date.now();
      let lastBeat = started;
      let lastTouch = 0;
      let lastScopes = started;

      while (!stop) {
        const now = Date.now();
        try {
          if (now - lastTouch >= HEARTBEAT_MS) {
            lastTouch = now;
            await touchPresence(actor.adminId);
            deliverDueSoon(); // scheduled messages, reminders, digests (throttled per instance)
          }
          if (now - lastScopes >= SCOPES_REFRESH_MS) {
            lastScopes = now;
            scopes = await scopesFor(actor.adminId);
          }
          const events = await eventsAfter(cursor, scopes);
          for (const e of events) {
            cursor = e.id;
            send(`id: ${e.id}\nevent: ${e.kind}\ndata: ${JSON.stringify(e)}\n\n`);
          }
          if (now - lastBeat >= 20_000) {
            lastBeat = now;
            send(`: ping\n\n`);
          }
        } catch (e) {
          // A failed read (database hiccup) ends this connection; the browser reconnects from its cursor.
          console.error("events stream", e);
          send(`event: reconnect\ndata: {}\n\n`);
          finish();
          break;
        }
        if (now - started >= LIFETIME_MS) {
          send(`event: reconnect\ndata: {}\n\n`);
          finish();
          break;
        }
        await new Promise((r) => setTimeout(r, TICK_MS));
      }
    },
    cancel() {
      stop = true;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
