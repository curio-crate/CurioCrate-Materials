"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import type { WsEvent } from "@/lib/team/events";

// Keeps every Studio page live. One server-sent event stream per tab (/api/admin/events) carries messages, channel
// changes, presence and notifications; anything on the page can subscribe to it. The sidebar badges (Inbox, Chat,
// To-dos) update from those events, with /api/admin/pulse as a safety net every minute and whenever the stream is down
// (then the page polls the events endpoint instead).

export type Pulse = { inbox: number; chat: Record<string, number>; tasks: number };
type Toast = { id: string; kind: string; title: string; body: string; link: string | null };
type Listener = (e: WsEvent) => void;
export type Live = Pulse & {
  /** "live" = stream connected, "polling" = falling back to polls, "connecting" = not yet or reconnecting. */
  connection: "connecting" | "live" | "polling";
  refresh: () => void;
  markChannelRead: (channel: string) => void;
  subscribe: (fn: Listener) => () => void;
};

const Ctx = createContext<Live>({ inbox: 0, chat: {}, tasks: 0, connection: "connecting", refresh: () => {}, markChannelRead: () => {}, subscribe: () => () => {} });
export const useLive = () => useContext(Ctx);

const ICON: Record<string, string> = { task_assigned: "todo", task_done: "check", task_overdue: "clock", kit_created: "box", login: "user", security: "shield", mention: "chat", reply: "chat" };
const PULSE_MS = 60_000;
const POLL_MS = 3000;

export function StudioLive({ me, initial, children }: { me: string; initial: Pulse; children: ReactNode }) {
  const [pulse, setPulse] = useState<Pulse>(initial);
  const [connection, setConnection] = useState<Live["connection"]>("connecting");
  const [toasts, setToasts] = useState<Toast[]>([]);
  // A server re-render (e.g. after "Mark all as read") brings fresh counts: take them.
  const initialKey = `${initial.inbox}|${initial.tasks}|${JSON.stringify(initial.chat)}`;
  const [seenKey, setSeenKey] = useState(initialKey);
  if (seenKey !== initialKey) {
    setSeenKey(initialKey);
    setPulse(initial);
  }
  const since = useRef(new Date().toISOString());
  const openChannel = useRef<string | null>(null);
  const listeners = useRef(new Set<Listener>());
  const cursor = useRef<number | null>(null);

  const pushToast = useCallback((t: Toast) => {
    setToasts((list) => (list.some((x) => x.id === t.id) ? list : [t, ...list].slice(0, 3)));
    setTimeout(() => setToasts((list) => list.filter((x) => x.id !== t.id)), 7000);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch(`/api/admin/pulse?since=${encodeURIComponent(since.current)}`, { cache: "no-store" });
      if (!r.ok) return;
      const p = (await r.json()) as Pulse & { now: string; fresh: Toast[] };
      since.current = p.now;
      const chat = { ...p.chat };
      if (openChannel.current) delete chat[openChannel.current]; // the conversation on screen is being read
      setPulse({ inbox: p.inbox, chat, tasks: p.tasks });
      for (const f of p.fresh) pushToast(f);
    } catch {}
  }, [pushToast]);

  /** Applies one live event to the badges, then hands it to every subscriber on the page. */
  const handle = useCallback(
    (e: WsEvent) => {
      if (e.kind === "message") {
        const m = e.payload.message as { channel: string; senderId: string; deleted: boolean } | undefined;
        if (m && !m.deleted && m.senderId !== me && m.channel !== openChannel.current) {
          setPulse((p) => ({ ...p, chat: { ...p.chat, [m.channel]: (p.chat[m.channel] ?? 0) + 1 } }));
        }
      } else if (e.kind === "seen") {
        const channel = e.payload.channel as string;
        setPulse((p) => (p.chat[channel] ? { ...p, chat: { ...p.chat, [channel]: 0 } } : p));
      } else if (e.kind === "notification") {
        const n = e.payload as unknown as Toast & { kind: string };
        setPulse((p) => ({ ...p, inbox: p.inbox + 1 }));
        if (n.title) pushToast({ id: n.id, kind: n.kind, title: n.title, body: n.body ?? "", link: n.link ?? null });
      } else if (e.kind === "tasks") {
        refresh();
      }
      for (const fn of listeners.current) fn(e);
    },
    [me, pushToast, refresh],
  );

  // The stream, with polling as the fallback.
  useEffect(() => {
    let es: EventSource | null = null;
    let stopped = false;
    let failures = 0;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let reopenTimer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      if (stopped) return;
      try {
        const r = await fetch(`/api/admin/events?poll=1${cursor.current !== null ? `&cursor=${cursor.current}` : ""}`, { cache: "no-store" });
        if (r.ok) {
          const data = (await r.json()) as { cursor: number; events: WsEvent[] };
          cursor.current = data.cursor;
          for (const e of data.events) handle(e);
        }
      } catch {}
      if (!stopped) pollTimer = setTimeout(poll, document.hidden ? POLL_MS * 5 : POLL_MS);
    };

    const open = () => {
      if (stopped || typeof EventSource === "undefined") {
        setConnection("polling");
        poll();
        return;
      }
      es = new EventSource(`/api/admin/events${cursor.current !== null ? `?cursor=${cursor.current}` : ""}`);
      const onEvent = (ev: MessageEvent) => {
        try {
          const e = JSON.parse(ev.data) as WsEvent;
          cursor.current = e.id;
          handle(e);
        } catch {}
      };
      es.addEventListener("ready", (ev) => {
        failures = 0;
        setConnection("live");
        try {
          const d = JSON.parse((ev as MessageEvent).data) as { cursor: number };
          if (cursor.current === null) cursor.current = d.cursor;
        } catch {}
      });
      for (const kind of ["message", "seen", "channel", "members", "presence", "notification", "tasks", "typing"]) es.addEventListener(kind, onEvent as EventListener);
      es.addEventListener("reconnect", () => {
        es?.close();
        es = null;
        reopenTimer = setTimeout(open, 300);
      });
      es.onerror = () => {
        failures++;
        es?.close();
        es = null;
        if (failures >= 2) {
          setConnection("polling");
          poll();
          // Try the stream again after a while.
          reopenTimer = setTimeout(() => {
            clearTimeout(pollTimer);
            failures = 0;
            setConnection("connecting");
            open();
          }, 60_000);
        } else {
          setConnection("connecting");
          reopenTimer = setTimeout(open, 2000 * failures);
        }
      };
    };

    open();
    const beat = setInterval(() => !document.hidden && refresh(), PULSE_MS);
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      stopped = true;
      es?.close();
      clearTimeout(pollTimer);
      clearTimeout(reopenTimer);
      clearInterval(beat);
      window.removeEventListener("focus", onFocus);
    };
  }, [handle, refresh]);

  const markChannelRead = useCallback((channel: string) => {
    openChannel.current = channel || null;
    if (channel) setPulse((p) => (p.chat[channel] ? { ...p, chat: { ...p.chat, [channel]: 0 } } : p));
  }, []);

  const subscribe = useCallback((fn: Listener) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  return (
    <Ctx.Provider value={{ ...pulse, connection, refresh, markChannelRead, subscribe }}>
      {children}
      <div className="st-toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="st-toast">
            <span className="st-toastIcon" aria-hidden="true">
              <Icon name={ICON[t.kind] ?? "bell"} size={17} />
            </span>
            <span className="st-toastText">
              {t.link ? (
                <Link href={t.link} className="st-toastTitle" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>
                  {t.title}
                </Link>
              ) : (
                <span className="st-toastTitle">{t.title}</span>
              )}
              {t.body && <span className="st-toastBody">{t.body}</span>}
            </span>
            <button type="button" className="st-close" aria-label="Dismiss" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>
              <Icon name="x" size={15} />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
