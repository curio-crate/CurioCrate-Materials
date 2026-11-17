"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import type { ChatMessageDTO } from "@/lib/team/chat";
import type { WsEvent } from "@/lib/team/events";
import type { LinkCard } from "@/lib/team/linkcards";
import type { PresenceDTO } from "@/lib/team/presence";
import { dmChannel, dmMembers, type ChannelDTO } from "@/lib/team/shared";
import { Avatar } from "../Avatar";
import { useConfirm } from "../Confirm";
import { LocalTime } from "../LocalTime";
import { useLive } from "../StudioLive";
import { BrowseDrawer, ChannelInfo, Drawer, NewChannelDrawer, NewGroupDrawer } from "./ChannelPanels";
import { api, putFile, type PersonLite } from "./client";
import { Composer, type MentionOption, type Outgoing } from "./Composer";
import { HuddleButton, HuddlePanel } from "./Huddle";
import { MessageItem, type Pending, type Person } from "./MessageItem";

type Panel = null | "new" | "group" | "browse";
type Side = null | "info" | "thread" | "pins" | "saved" | "later";
type Group = { handle: string; name: string };

const POLL_MS = 3000;
const GROUP_MS = 5 * 60_000;
const ONLINE_MS = 70_000;
const TYPING_MS = 6000;

const dayKey = (iso: string) => new Date(iso).toDateString();

/** Merges messages by id (deleted ones leave unless they still carry a thread), keeping pending ones at the end. */
function mergeInto(list: Pending[], incoming: ChatMessageDTO[], keepDeletedRoots = true) {
  const map = new Map(list.filter((m) => !m.pending).map((m) => [m.id, m] as const));
  for (const m of incoming) {
    if (m.deleted && !(keepDeletedRoots && m.replyCount > 0 && map.has(m.id))) map.delete(m.id);
    else map.set(m.id, { ...map.get(m.id), ...m, saved: m.saved || (map.get(m.id)?.saved ?? false) });
  }
  return [...[...map.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)), ...list.filter((m) => m.pending)];
}

async function uploadAll(files: File[], onPct: (pct: number) => void) {
  const out: { key: string; name: string }[] = [];
  const total = files.reduce((a, f) => a + f.size, 0) || 1;
  let done = 0;
  for (const f of files) {
    const target = await api<{ key: string; url: string; headers: Record<string, string> }>("/api/admin/chat/upload", { method: "POST", body: JSON.stringify({ name: f.name, size: f.size }) });
    await putFile(target.url, f, target.headers, (pct) => onPct(Math.round(((done + (f.size * pct) / 100) / total) * 100)));
    done += f.size;
    out.push({ key: target.key, name: f.name });
  }
  return out;
}

export function ChatApp({
  me,
  people,
  everyone,
  groups,
  channels: initialChannels,
  presence: initialPresence,
  initialChannel,
  initialThread,
}: {
  me: { id: string; name: string; isAdmin: boolean; canEdit: boolean; isStaff: boolean };
  people: PersonLite[];
  everyone: Person[];
  groups: Group[];
  channels: ChannelDTO[];
  presence: PresenceDTO[];
  initialChannel: string;
  initialThread: string | null;
}) {
  const live = useLive();
  const { markChannelRead, subscribe, connection } = live;
  const confirm = useConfirm();
  const [channel, setChannel] = useState(initialChannel);
  const [channels, setChannels] = useState(initialChannels);
  const [panel, setPanel] = useState<Panel>(null);
  const [side, setSide] = useState<Side>(initialThread ? "thread" : null);
  const [threadId, setThreadId] = useState<string | null>(initialThread);
  const [thread, setThread] = useState<{ root: Pending | null; replies: Pending[] }>({ root: null, replies: [] });
  const [list, setList] = useState<{ title: string; messages: Pending[] } | null>(null);
  const [later, setLater] = useState<{ scheduled: { id: string; channel: string; body: string; dueAt: string }[]; reminders: { id: string; text: string; messageId: string | null; dueAt: string }[] } | null>(null);
  const [messages, setMessages] = useState<Pending[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [dropped, setDropped] = useState<{ files: File[]; n: number } | null>(null);
  const [online, setOnline] = useState<Record<string, boolean>>(() => Object.fromEntries(initialPresence.map((p) => [p.adminId, p.online])));
  const [typingBy, setTypingBy] = useState<Record<string, { channel: string; parentId: string | null; until: number }>>({});
  const [huddle, setHuddle] = useState<string[]>([]);
  const [joined, setJoined] = useState<{ channel: string; url: string; token: string } | null>(null);
  const [bookmarks, setBookmarks] = useState<{ id: string; title: string; url: string; card: LinkCard | null }[]>([]);
  const [setting, setSetting] = useState<{ level: string; mutedUntil: string | null }>({ level: "all", mutedUntil: null });
  const [history, setHistory] = useState<null | { current: { body: string; at: string; deletedAt: string | null }; versions: { body: string; replacedAt: string }[] }>(null);
  const since = useRef<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const lastSeen = useRef<string | null>(null);
  const byId = useMemo(() => new Map(everyone.map((p) => [p.id, p])), [everyone]);
  const channelById = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const names = useMemo(() => ({ person: (id: string) => byId.get(id)?.name ?? null, meId: me.id }), [byId, me.id]);

  const mentionOptions = useMemo<MentionOption[]>(
    () => [
      ...people.map((p) => ({ kind: "user" as const, id: p.id, label: p.name, hint: p.role })),
      ...groups.map((g) => ({ kind: "group" as const, handle: g.handle, label: g.name, hint: "Group" })),
      { kind: "group", handle: "curriculum", label: "Curriculum department", hint: "Department" },
      { kind: "group", handle: "production", label: "Production department", hint: "Department" },
      { kind: "group", handle: "admins", label: "Admins", hint: "Everyone with the Admin role" },
      { kind: "channel", label: "channel", hint: "Everyone in this conversation" },
      { kind: "here", label: "here", hint: "Everyone here who is online" },
    ],
    [people, groups],
  );

  const reloadChannels = useCallback(async () => {
    try {
      const r = await api<{ mine: ChannelDTO[] }>("/api/admin/chat/channels");
      setChannels(r.mine);
    } catch {}
  }, []);

  const groupName = useCallback((c: ChannelDTO) => c.memberIds.filter((id) => id !== me.id).map((id) => byId.get(id)?.name ?? "Former member").join(", ") || "Group chat", [byId, me.id]);

  const current = useMemo<ChannelDTO>(() => {
    const c = channelById.get(channel);
    if (c) return c;
    const m = dmMembers(channel) ?? [me.id, me.id];
    return { id: channel, kind: "dm", name: "Direct message", topic: "", purpose: "", memberIds: [...new Set(m)], archived: false, joined: true };
  }, [channel, channelById, me.id]);

  const title = useMemo(() => {
    const c = current;
    if (c.kind === "public") return { name: `# ${c.name}`, hint: c.topic || c.purpose };
    if (c.kind === "private") return { name: `# ${c.name}`, hint: `Private: ${c.memberIds.length} member${c.memberIds.length === 1 ? "" : "s"}${c.topic ? ` · ${c.topic}` : ""}` };
    if (c.kind === "group") return { name: groupName(c), hint: "Group chat: only its members can read this" };
    const other = dmMembers(channel)?.find((x) => x !== me.id);
    const p = people.find((x) => x.id === other) ?? (other ? byId.get(other) : null);
    return { name: p?.name ?? "Private chat", hint: `Private: only you and ${p?.name ?? "them"} can read this` };
  }, [current, channel, groupName, people, byId, me.id]);

  const merge = useCallback((incoming: ChatMessageDTO[]) => setMessages((l) => mergeInto(l, incoming)), []);

  /** Tells the server this conversation has been seen (only while the tab is visible and focused). */
  const seen = useCallback(
    (at: string) => {
      if (document.hidden || !document.hasFocus()) return;
      if (lastSeen.current && lastSeen.current >= at) return;
      lastSeen.current = at;
      markChannelRead(channel);
      fetch("/api/admin/chat/seen", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channel, at }) }).catch(() => {});
    },
    [channel, markChannelRead],
  );

  // Load the conversation once (plus its bookmarks, huddle and your notification setting); then live events keep it current.
  useEffect(() => {
    let stop = false;
    since.current = null;
    lastSeen.current = null;
    atBottom.current = true;
    markChannelRead(channel);
    const url = new URL(window.location.href);
    url.searchParams.set("c", channel);
    if (!threadId) url.searchParams.delete("t");
    window.history.replaceState(null, "", url);
    (async () => {
      try {
        const r = await api<{ now: string; messages: ChatMessageDTO[] }>(`/api/admin/chat/messages?channel=${encodeURIComponent(channel)}`);
        if (stop) return;
        setMessages(r.messages);
        since.current = r.now;
        setLoading(false);
        setError(null);
        const hash = window.location.hash.slice(1);
        if (hash.startsWith("m-")) requestAnimationFrame(() => document.getElementById(hash)?.scrollIntoView({ block: "center" }));
      } catch (e) {
        if (!stop) {
          setError((e as Error).message);
          setLoading(false);
        }
      }
    })();
    api<{ bookmarks: typeof bookmarks }>(`/api/admin/chat/more?what=bookmarks&channel=${encodeURIComponent(channel)}`)
      .then((r) => !stop && setBookmarks(r.bookmarks))
      .catch(() => {});
    api<{ level: string; mutedUntil: string | null }>(`/api/admin/chat/more?what=settings&channel=${encodeURIComponent(channel)}`)
      .then((r) => !stop && setSetting({ level: r.level, mutedUntil: r.mutedUntil }))
      .catch(() => {});
    api<{ huddle: { participants: string[] } | null }>(`/api/admin/workspace?what=huddle&channel=${encodeURIComponent(channel)}`)
      .then((r) => !stop && setHuddle(r.huddle?.participants ?? []))
      .catch(() => {});
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel, markChannelRead]);

  // The open thread.
  useEffect(() => {
    if (!threadId) return;
    let stop = false;
    const url = new URL(window.location.href);
    url.searchParams.set("t", threadId);
    window.history.replaceState(null, "", url);
    api<{ root: ChatMessageDTO; replies: ChatMessageDTO[] }>(`/api/admin/chat/thread/${threadId}`)
      .then((r) => !stop && setThread({ root: r.root, replies: r.replies }))
      .catch((e) => !stop && setError((e as Error).message));
    return () => {
      stop = true;
    };
  }, [threadId]);

  // Without the stream, poll the open conversation for changes.
  useEffect(() => {
    if (connection !== "polling") return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const r = await api<{ now: string; messages: ChatMessageDTO[] }>(`/api/admin/chat/messages?channel=${encodeURIComponent(channel)}${since.current ? `&since=${encodeURIComponent(since.current)}` : ""}`);
        if (stop) return;
        const top = r.messages.filter((m) => !m.parentId);
        if (!since.current) setMessages(top);
        else if (top.length) merge(top);
        const replies = r.messages.filter((m) => m.parentId && m.parentId === threadId);
        if (replies.length) setThread((t) => ({ ...t, replies: mergeInto(t.replies, replies, false) }));
        since.current = r.now;
      } catch {}
      if (!stop) timer = setTimeout(tick, document.hidden ? POLL_MS * 5 : POLL_MS);
    };
    timer = setTimeout(tick, POLL_MS);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [connection, channel, merge, threadId]);

  // Live events.
  useEffect(
    () =>
      subscribe((e: WsEvent) => {
        if (e.kind === "message") {
          const m = e.payload.message as ChatMessageDTO;
          if (m.channel !== channel) {
            if (!channelById.has(m.channel) && dmMembers(m.channel)) reloadChannels();
            return;
          }
          setTypingBy((t) => (t[m.senderId] ? Object.fromEntries(Object.entries(t).filter(([k]) => k !== m.senderId)) : t));
          if (m.parentId) {
            if (m.parentId === threadId) setThread((t) => ({ ...t, replies: mergeInto(t.replies, [m], false) }));
            return;
          }
          merge([m]);
          if (m.id === threadId) setThread((t) => ({ ...t, root: { ...m, saved: m.saved || !!t.root?.saved } }));
          if (!m.deleted && m.senderId !== me.id && atBottom.current) seen(m.createdAt);
        } else if (e.kind === "typing") {
          const p = e.payload as { adminId: string; channel: string; parentId: string | null };
          if (p.adminId !== me.id) setTypingBy((t) => ({ ...t, [p.adminId]: { channel: p.channel, parentId: p.parentId, until: Date.now() + TYPING_MS } }));
        } else if (e.kind === "huddle") {
          const p = e.payload as { channel: string; participants: string[] };
          if (p.channel === channel) setHuddle(p.participants);
        } else if (e.kind === "bookmarks") {
          if ((e.payload as { channel: string }).channel === channel)
            api<{ bookmarks: typeof bookmarks }>(`/api/admin/chat/more?what=bookmarks&channel=${encodeURIComponent(channel)}`)
              .then((r) => setBookmarks(r.bookmarks))
              .catch(() => {});
        } else if (e.kind === "presence") {
          const p = e.payload as { adminId: string; online?: boolean };
          if (p.adminId) setOnline((o) => ({ ...o, [p.adminId]: p.online !== false }));
        } else if (e.kind === "channel" || e.kind === "members") {
          reloadChannels();
        }
      }),
    [subscribe, channel, channelById, merge, me.id, seen, reloadChannels, threadId],
  );

  // Typing indicators fade; presence ages out locally.
  useEffect(() => {
    const t = setInterval(() => setTypingBy((cur) => (Object.values(cur).some((x) => x.until < Date.now()) ? Object.fromEntries(Object.entries(cur).filter(([, x]) => x.until >= Date.now())) : cur)), 1500);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const t = setInterval(() => {
      const now = Date.now();
      setOnline((o) => {
        const next = { ...o };
        for (const p of initialPresence) if (now - new Date(p.lastSeenAt).getTime() > ONLINE_MS && !o[p.adminId]) next[p.adminId] = false;
        return next;
      });
    }, ONLINE_MS);
    return () => clearInterval(t);
  }, [initialPresence]);

  useEffect(() => () => markChannelRead(""), [markChannelRead]);

  // Seen when the latest message is on screen and the tab comes to the front.
  useEffect(() => {
    const latest = [...messages].reverse().find((m) => !m.pending);
    if (latest && atBottom.current && !loading) seen(latest.createdAt);
  }, [messages, loading, seen]);
  useEffect(() => {
    const onShow = () => {
      const latest = [...messages].reverse().find((m) => !m.pending);
      if (latest && atBottom.current) seen(latest.createdAt);
    };
    window.addEventListener("focus", onShow);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.removeEventListener("focus", onShow);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [messages, seen]);

  useEffect(() => {
    const el = scroller.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  /** Switches conversation; the effect above then loads it. */
  const openChannel = useCallback(
    (id: string) => {
      if (id === channel) return;
      setMessages([]);
      setLoading(true);
      setError(null);
      setThreadId(null);
      setThread({ root: null, replies: [] });
      if (side === "thread" || side === "pins") setSide(null);
      setChannel(id);
    },
    [channel, side],
  );

  // Keyboard: Alt+↑/↓ moves between conversations, Esc closes the side panel.
  const order = useMemo(
    () => [
      ...channels.filter((c) => c.kind === "public" && (c.joined || c.id === channel)),
      ...channels.filter((c) => c.kind === "private"),
      ...channels.filter((c) => c.kind === "group"),
    ]
      .map((c) => c.id)
      .concat(people.map((p) => dmChannel(me.id, p.id))),
    [channels, channel, people, me.id],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        const ids = order;
        const i = ids.indexOf(channel);
        const next = ids[(i + (e.key === "ArrowDown" ? 1 : -1) + ids.length) % ids.length];
        if (next) {
          e.preventDefault();
          openChannel(next);
        }
      } else if (e.key === "Escape" && side && !document.querySelector(".st-drawer, dialog[open]")) {
        setSide(null);
        setThreadId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [channel, openChannel, side, order]);

  // ---------- Actions ----------

  const sendTo = async (o: Outgoing, parentId: string | null) => {
    const tempId = `tmp-${Math.random().toString(36).slice(2)}`;
    const optimistic: Pending = {
      id: tempId,
      channel,
      senderId: me.id,
      body: o.body,
      file: null,
      files: o.files.map((f, i) => ({ id: `p${i}`, name: f.name, bytes: f.size, isImage: false })),
      createdAt: new Date().toISOString(),
      deleted: false,
      parentId,
      replyCount: 0,
      lastReplyAt: null,
      editedAt: null,
      mentions: [],
      reactions: [],
      pinned: false,
      saved: false,
      cards: [],
      drive: [],
      pending: "sending",
      pct: o.files.length ? 0 : undefined,
    };
    const put = (fn: (l: Pending[]) => Pending[]) => (parentId ? setThread((t) => ({ ...t, replies: fn(t.replies) })) : setMessages(fn));
    const patch = (p: Partial<Pending>) => put((l) => l.map((m) => (m.id === tempId ? { ...m, ...p } : m)));
    atBottom.current = true;
    put((l) => [...l, optimistic]);
    const run = async () => {
      patch({ pending: "sending", error: undefined });
      try {
        const files = o.files.length ? await uploadAll(o.files, (pct) => patch({ pct })) : [];
        const r = await api<{ message: ChatMessageDTO; warning?: string }>("/api/admin/chat/messages", { method: "POST", body: JSON.stringify({ channel, body: o.body, files, parentId, driveIds: o.drive.map((d) => d.id) }) });
        if (r.warning) setError(r.warning);
        put((l) => mergeInto(l.filter((m) => m.id !== tempId), [r.message], !parentId));
      } catch (e) {
        patch({ pending: "failed", error: (e as Error).message, retry: run });
      }
    };
    await run();
  };

  const schedule = async (body: string, at: Date, parentId: string | null) => {
    try {
      await api("/api/admin/chat/more", { method: "POST", body: JSON.stringify({ what: "schedule", channel, body, dueAt: at.toISOString(), parentId }) });
      setNotice(`Scheduled for ${at.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}. See it under Later.`);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  const typing = (parentId: string | null) => fetch("/api/admin/chat/more", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ what: "typing", channel, parentId }) }).catch(() => {});

  const edit = async (m: Pending, body: string) => {
    try {
      await api(`/api/admin/chat/messages/${m.id}`, { method: "PATCH", body: JSON.stringify({ body }) });
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  const remove = async (m: Pending) => {
    if (m.pending) return setMessages((l) => l.filter((x) => x.id !== m.id));
    const what = m.file ? `“${m.file.name}”` : "this message";
    if (!(await confirm({ title: `Are you sure you want to delete ${what}?`, message: "It disappears from the conversation for everyone. An admin can restore it from Recently deleted for 30 days." }))) return;
    try {
      await api(`/api/admin/chat/messages/${m.id}`, { method: "DELETE" });
      setMessages((l) => l.filter((x) => x.id !== m.id || x.replyCount > 0));
      setThread((t) => ({ ...t, replies: t.replies.filter((x) => x.id !== m.id) }));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const act = async (m: Pending, action: "react" | "pin" | "save" | "remind", extra: Record<string, unknown> = {}) => {
    try {
      const r = await api<{ saved?: boolean }>(`/api/admin/chat/messages/${m.id}/action`, { method: "POST", body: JSON.stringify({ action, ...extra }) });
      if (action === "save") {
        const flip = (l: Pending[]) => l.map((x) => (x.id === m.id ? { ...x, saved: !!r.saved } : x));
        setMessages(flip);
        setThread((t) => ({ root: t.root && t.root.id === m.id ? { ...t.root, saved: !!r.saved } : t.root, replies: flip(t.replies) }));
        setNotice(r.saved ? "Saved. Find it under Saved." : "Removed from Saved.");
      }
      if (action === "remind") setNotice("Reminder set. It will show up in Activity.");
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const showHistory = async (m: Pending) => {
    try {
      setHistory(await api(`/api/admin/chat/messages/${m.id}`));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const openThread = (m: Pending) => {
    setThread({ root: m, replies: [] });
    setThreadId(m.id);
    setSide("thread");
  };

  const openList = async (what: "pins" | "saved") => {
    setSide(what);
    setList({ title: what === "pins" ? "Pinned" : "Saved", messages: [] });
    try {
      const r = await api<{ messages: ChatMessageDTO[] }>(`/api/admin/chat/more?what=${what}${what === "pins" ? `&channel=${encodeURIComponent(channel)}` : ""}`);
      setList({ title: what === "pins" ? `Pinned in ${title.name}` : "Saved for later", messages: r.messages });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const openLater = async () => {
    setSide("later");
    try {
      const [a, b] = await Promise.all([api<{ scheduled: NonNullable<typeof later>["scheduled"] }>("/api/admin/chat/more?what=scheduled"), api<{ reminders: NonNullable<typeof later>["reminders"] }>("/api/admin/chat/more?what=reminders")]);
      setLater({ scheduled: a.scheduled, reminders: b.reminders });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const saveSetting = async (patch: { level?: string; mutedUntil?: string | null }) => {
    try {
      const r = await api<{ level: string; mutedUntil: string | null }>("/api/admin/chat/more", { method: "POST", body: JSON.stringify({ what: "settings", channel, ...patch }) });
      setSetting({ level: r.level, mutedUntil: r.mutedUntil });
      live.refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const addBookmark = async () => {
    const url = window.prompt("Link to keep at the top of this conversation (https://… or a Studio page like /admin/kits/…):");
    if (!url) return;
    const t = window.prompt("Name for the bookmark:", "") ?? "";
    try {
      await api("/api/admin/chat/more", { method: "POST", body: JSON.stringify({ what: "bookmark", channel, url, title: t }) });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const editLast = () => {
    const mine = [...messages].reverse().find((m) => m.senderId === me.id && !m.pending && !m.deleted);
    if (mine) window.dispatchEvent(new CustomEvent("st-edit-message", { detail: mine.id }));
  };

  // ---------- Rendering ----------

  const channelButton = (id: string, label: ReactNode, unread: number, extra?: ReactNode) => (
    <li key={id}>
      <button type="button" className="st-chatChan" aria-current={channel === id ? "true" : undefined} onClick={() => openChannel(id)}>
        {extra}
        <span className="st-chatChanName">{label}</span>
        {unread > 0 && channel !== id && (
          <span className="st-badge">
            {unread}
            <span className="sr-only"> unread</span>
          </span>
        )}
      </button>
    </li>
  );

  const publicChannels = channels.filter((c) => c.kind === "public" && (c.joined || c.id === channel));
  const privateChannels = channels.filter((c) => c.kind === "private");
  const groupChats = channels.filter((c) => c.kind === "group");
  const readOnly = current.archived;
  const notJoined = current.kind === "public" && !current.joined;
  const typers = (parentId: string | null) =>
    Object.entries(typingBy)
      .filter(([, t]) => t.channel === channel && t.parentId === parentId && t.until > Date.now())
      .map(([id]) => byId.get(id)?.name ?? "Someone");
  const typingLine = (who: string[]) => (who.length ? `${who.slice(0, 3).join(", ")}${who.length > 3 ? " and others" : ""} ${who.length === 1 ? "is" : "are"} typing…` : " ");
  const muted = setting.level === "nothing" || (setting.mutedUntil && new Date(setting.mutedUntil) > new Date());

  const renderList = (items: Pending[], inThread: boolean) =>
    items.map((m, i) => {
      const prev = items[i - 1];
      const newDay = !inThread && (!prev || dayKey(prev.createdAt) !== dayKey(m.createdAt));
      const grouped = !newDay && !!prev && !prev.deleted && prev.senderId === m.senderId && new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < GROUP_MS && !m.pinned;
      const who = byId.get(m.senderId) ?? { id: m.senderId, name: "Former member", avatarKey: null };
      return (
        <Fragment key={m.id}>
          {newDay && (
            <li className="st-msgDay" aria-hidden="true">
              <LocalTime iso={m.createdAt} format="date" />
            </li>
          )}
          <MessageItem m={m} who={who} names={names} me={me} grouped={grouped} inThread={inThread} byId={byId} onReply={inThread ? undefined : openThread} onEdit={edit} onDelete={remove} onAction={act} onHistory={showHistory} />
        </Fragment>
      );
    });

  const afterCreated = async (id: string) => {
    setPanel(null);
    await reloadChannels();
    openChannel(id);
  };

  return (
    <div className="st-chat">
      <aside className="st-chatSide" aria-label="Conversations">
        <h1 className="st-chatTitle">Chat</h1>
        <div className="st-chatQuick">
          <button type="button" className="st-chatChan" onClick={() => window.dispatchEvent(new Event("st-open-switcher"))}>
            <Icon name="search" size={15} /> <span className="st-chatChanName">Jump to…</span> <kbd className="st-kbd">Ctrl K</kbd>
          </button>
          <button type="button" className="st-chatChan" aria-pressed={side === "saved"} onClick={() => openList("saved")}>
            <Icon name="bell" size={15} /> <span className="st-chatChanName">Saved</span>
          </button>
          <button type="button" className="st-chatChan" aria-pressed={side === "later"} onClick={openLater}>
            <Icon name="clock" size={15} /> <span className="st-chatChanName">Scheduled and reminders</span>
          </button>
        </div>
        <div className="st-chatLabelRow">
          <p className="st-chatLabel" id="chan-h">
            Channels
          </p>
          <span className="st-miniBtns">
            <button type="button" className="st-miniBtn" aria-label="Browse channels" title="Browse channels" onClick={() => setPanel("browse")}>
              <Icon name="list" size={14} />
            </button>
            {me.canEdit && (
              <button type="button" className="st-miniBtn" aria-label="New channel" title="New channel" onClick={() => setPanel("new")}>
                <Icon name="plus" size={14} />
              </button>
            )}
          </span>
        </div>
        <ul className="st-chatList" aria-labelledby="chan-h">
          {publicChannels.map((c) => channelButton(c.id, `# ${c.name}${c.archived ? " (archived)" : ""}`, live.chat[c.id] ?? 0))}
          {privateChannels.map((c) =>
            channelButton(
              c.id,
              <>
                <Icon name="lock" size={12} /> {c.name}
                {c.archived ? " (archived)" : ""}
              </>,
              live.chat[c.id] ?? 0,
            ),
          )}
        </ul>
        <div className="st-chatLabelRow">
          <p className="st-chatLabel" id="grp-h">
            Group chats
          </p>
          <span className="st-miniBtns">
            <button type="button" className="st-miniBtn" aria-label="New group chat" title="New group chat" onClick={() => setPanel("group")}>
              <Icon name="plus" size={14} />
            </button>
          </span>
        </div>
        <ul className="st-chatList" aria-labelledby="grp-h">
          {groupChats.map((c) => channelButton(c.id, groupName(c), live.chat[c.id] ?? 0, <Icon name="users" size={16} />))}
          {!groupChats.length && <li className="hint" style={{ padding: "2px 10px" }}>None yet.</li>}
        </ul>
        <p className="st-chatLabel" id="dm-h">
          Direct messages
        </p>
        <ul className="st-chatList" aria-labelledby="dm-h">
          {people.map((p) => {
            const id = dmChannel(me.id, p.id);
            return channelButton(
              id,
              <>
                {p.name}
                <span className="st-chatRole">{p.role}</span>
              </>,
              live.chat[id] ?? 0,
              <span className="st-presenceWrap">
                <Avatar person={p} size={24} />
                <span className={`st-presence ${online[p.id] ? "st-presenceOn" : ""}`} aria-hidden="true" />
                <span className="sr-only">{online[p.id] ? "online" : "away"}</span>
              </span>,
            );
          })}
          {!people.length && <li className="hint" style={{ padding: "4px 10px" }}>Add teammates in Team &amp; roles.</li>}
        </ul>
        <p className={`st-chatConn ${connection === "live" ? "st-chatConnLive" : ""}`} aria-live="polite">
          <span className="st-presence st-presenceInline" aria-hidden="true" />
          {connection === "live" ? "Live" : connection === "polling" ? "Checking every few seconds" : "Connecting…"}
        </p>
      </aside>

      <section
        className="st-chatMain"
        aria-label={title.name}
        data-over={over || undefined}
        onDragOver={(e) => {
          if (!readOnly && e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setOver(true);
          }
        }}
        onDragLeave={(e) => e.currentTarget === e.target && setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!readOnly && e.dataTransfer.files.length) setDropped({ files: Array.from(e.dataTransfer.files), n: Date.now() });
        }}
      >
        <header className="st-chatHead">
          <h2 className="st-chatHeadName">
            {title.name}
            {muted && (
              <span className="st-pill st-pill-muted" style={{ marginLeft: 8 }}>
                muted
              </span>
            )}
          </h2>
          <span className="hint">{title.hint}</span>
          <span className="st-chatHeadActions">
            {notJoined && !readOnly && (
              <button
                type="button"
                className="btn btn-xs btn-solid"
                onClick={async () => {
                  try {
                    await api(`/api/admin/chat/channels/${channel}`, { method: "POST", body: JSON.stringify({ action: "join" }) });
                    reloadChannels();
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                Join
              </button>
            )}
            {!readOnly && !joined && <HuddleButton channel={channel} participants={huddle} names={(id) => byId.get(id)?.name ?? "Teammate"} onJoined={(j) => setJoined({ channel, ...j })} />}
            <button type="button" className="btn btn-xs" aria-pressed={side === "pins"} onClick={() => (side === "pins" ? setSide(null) : openList("pins"))} aria-label="Pinned messages" title="Pinned messages">
              <Icon name="key" size={14} />
            </button>
            <button type="button" className="btn btn-xs" aria-pressed={side === "info"} onClick={() => setSide((v) => (v === "info" ? null : "info"))} aria-label="Details and members">
              <Icon name="users" size={14} /> {current.memberIds.length}
            </button>
          </span>
        </header>

        {(!!bookmarks.length || me.canEdit) && (
          <nav className="st-bookmarks" aria-label="Bookmarks">
            {bookmarks.map((b) => (
              <span key={b.id} className="st-bookmark">
                <a href={b.card?.kind === "drive" && b.card.refId ? `/admin/drive/${b.card.refId}` : b.url} {...(b.url.startsWith("/admin") || b.card?.kind === "drive" ? {} : { target: "_blank", rel: "noopener noreferrer" })}>
                  <Icon name={b.card?.kind === "drive" ? "folder" : b.card?.kind === "kit" ? "box" : "share"} size={12} /> {b.title}
                </a>
                {me.canEdit && (
                  <button type="button" className="st-close" aria-label={`Remove bookmark ${b.title}`} onClick={() => api("/api/admin/chat/more", { method: "POST", body: JSON.stringify({ what: "unbookmark", id: b.id }) }).catch((e) => setError((e as Error).message))}>
                    <Icon name="x" size={11} />
                  </button>
                )}
              </span>
            ))}
            {me.canEdit && !readOnly && (
              <button type="button" className="st-bookmarkAdd" onClick={addBookmark}>
                <Icon name="plus" size={12} /> Add a bookmark
              </button>
            )}
          </nav>
        )}

        {joined && joined.channel === channel && <HuddlePanel channel={channel} title={title.name} join={joined} onLeave={() => setJoined(null)} />}

        <div className="st-chatBody" data-info={side ? true : undefined} data-wide={side === "thread" || side === "saved" || side === "pins" ? true : undefined}>
          <div className="st-chatColumn">
            <div
              ref={scroller}
              className="st-chatScroll"
              onScroll={(e) => {
                const el = e.currentTarget;
                const was = atBottom.current;
                atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                if (!was && atBottom.current) {
                  const latest = [...messages].reverse().find((m) => !m.pending);
                  if (latest) seen(latest.createdAt);
                }
              }}
            >
              {loading && <p className="st-chatEmpty">Loading…</p>}
              {!loading && !messages.length && <p className="st-chatEmpty">No messages yet. Say hello.</p>}
              <ol className="st-msgs" aria-live="polite" aria-relevant="additions">
                {renderList(messages, false)}
              </ol>
            </div>

            {(error || notice) && (
              <p className={error ? "st-chatError" : "st-chatNotice"} role={error ? "alert" : "status"}>
                {error ?? notice}{" "}
                <button type="button" className="text-link" onClick={() => (setError(null), setNotice(null))}>
                  Dismiss
                </button>
              </p>
            )}

            <p className="st-typing hint" aria-live="polite">
              {typingLine(typers(null))}
            </p>

            {readOnly ? (
              <p className="st-composerHint hint" style={{ padding: "14px 22px" }}>
                This channel is archived. You can read it, but nobody can post.
              </p>
            ) : (
              <Composer key={channel} id="chat-input" placeholder={`Message ${title.name}`} options={mentionOptions} autoFocus dropped={dropped} onSend={(o) => sendTo(o, null)} onSchedule={(b, at) => schedule(b, at, null)} onTyping={() => typing(null)} onEditLast={editLast} />
            )}
          </div>

          {side === "info" && (
            <div className="st-chatInfoStack">
              <ChannelInfo
                key={current.id}
                channel={current}
                me={me}
                people={people}
                everyone={everyone}
                online={online}
                onClose={() => setSide(null)}
                onChanged={reloadChannels}
                onLeft={() => {
                  setSide(null);
                  openChannel("all");
                }}
                onOpenDm={(id) => openChannel(dmChannel(me.id, id))}
              />
              <section className="st-sideSection" aria-labelledby="notif-h">
                <h3 id="notif-h" className="st-chatInfoTitle">
                  Your notifications here
                </h3>
                <label className="field">
                  <span className="label">Notify me about</span>
                  <select className="input input-sm" value={setting.level} onChange={(e) => saveSetting({ level: e.target.value })}>
                    <option value="all">Everything (unread badge, mentions, replies)</option>
                    <option value="mentions">Only mentions and replies (no badge)</option>
                    <option value="nothing">Nothing (muted)</option>
                  </select>
                </label>
                <span className="st-miniBtns">
                  {setting.mutedUntil && new Date(setting.mutedUntil) > new Date() ? (
                    <button type="button" className="btn btn-xs" onClick={() => saveSetting({ mutedUntil: null })}>
                      Unmute (muted until <LocalTime iso={setting.mutedUntil} format="short" />)
                    </button>
                  ) : (
                    <>
                      <button type="button" className="btn btn-xs" onClick={() => saveSetting({ mutedUntil: new Date(Date.now() + 3600_000).toISOString() })}>
                        Mute 1 hour
                      </button>
                      <button type="button" className="btn btn-xs" onClick={() => saveSetting({ mutedUntil: new Date(Date.now() + 86400_000).toISOString() })}>
                        Mute 1 day
                      </button>
                    </>
                  )}
                </span>
              </section>
            </div>
          )}

          {side === "thread" && (
            <div className="st-chatInfo st-thread">
              <div className="st-chatInfoHead">
                <h3 className="st-chatInfoTitle">Thread</h3>
                <button type="button" className="st-close" aria-label="Close thread" onClick={() => (setSide(null), setThreadId(null))}>
                  <Icon name="x" size={16} />
                </button>
              </div>
              <ol className="st-msgs">
                {thread.root && renderList([thread.root], true)}
                {!!thread.replies.length && (
                  <li className="st-msgDay" aria-hidden="true">
                    {thread.replies.length} {thread.replies.length === 1 ? "reply" : "replies"}
                  </li>
                )}
                {renderList(thread.replies, true)}
              </ol>
              <p className="st-typing hint" aria-live="polite">
                {typingLine(typers(threadId))}
              </p>
              {!readOnly && threadId && (
                <Composer key={threadId} id="thread-input" placeholder="Reply in thread" options={mentionOptions} autoFocus onSend={(o) => sendTo(o, threadId)} onSchedule={(b, at) => schedule(b, at, threadId)} onTyping={() => typing(threadId)} />
              )}
            </div>
          )}

          {(side === "pins" || side === "saved") && list && (
            <div className="st-chatInfo">
              <div className="st-chatInfoHead">
                <h3 className="st-chatInfoTitle">{list.title}</h3>
                <button type="button" className="st-close" aria-label="Close" onClick={() => setSide(null)}>
                  <Icon name="x" size={16} />
                </button>
              </div>
              {!list.messages.length && <p className="hint">{side === "pins" ? "Nothing pinned yet. Use ⋯ on a message to pin it." : "Nothing saved yet. Use the bell on a message to save it for later."}</p>}
              <ul className="st-sideList">
                {list.messages.map((m) => (
                  <li key={m.id}>
                    <a
                      href={`/admin/chat?c=${encodeURIComponent(m.channel)}${m.parentId ? `&t=${m.parentId}` : ""}#m-${m.id}`}
                      className="st-card st-sideItem"
                      onClick={(e) => {
                        if (m.channel === channel && !m.parentId) {
                          e.preventDefault();
                          document.getElementById(`m-${m.id}`)?.scrollIntoView({ block: "center" });
                        }
                      }}
                    >
                      <span className="hint">
                        {byId.get(m.senderId)?.name ?? "Former member"} · <LocalTime iso={m.createdAt} format="short" />
                      </span>
                      <span className="st-sideItemText">{m.body.slice(0, 240) || m.files[0]?.name || "Attachment"}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {side === "later" && (
            <div className="st-chatInfo">
              <div className="st-chatInfoHead">
                <h3 className="st-chatInfoTitle">Scheduled and reminders</h3>
                <button type="button" className="st-close" aria-label="Close" onClick={() => setSide(null)}>
                  <Icon name="x" size={16} />
                </button>
              </div>
              {!later && <p className="hint">Loading…</p>}
              {later && (
                <>
                  <h4 className="st-chatLabel">Scheduled messages</h4>
                  {!later.scheduled.length && <p className="hint">None. Use the clock next to Send to schedule one.</p>}
                  <ul className="st-sideList">
                    {later.scheduled.map((s) => (
                      <li key={s.id} className="st-card st-sideItem">
                        <span className="hint">
                          {channelById.get(s.channel)?.kind === "public" || channelById.get(s.channel)?.kind === "private" ? `# ${channelById.get(s.channel)?.name}` : "Conversation"} · <LocalTime iso={s.dueAt} format="short" />
                        </span>
                        <span className="st-sideItemText">{s.body.slice(0, 200)}</span>
                        <button
                          type="button"
                          className="text-link"
                          onClick={async () => {
                            await api("/api/admin/chat/more", { method: "POST", body: JSON.stringify({ what: "unschedule", id: s.id }) }).catch((e) => setError((e as Error).message));
                            openLater();
                          }}
                        >
                          Cancel
                        </button>
                      </li>
                    ))}
                  </ul>
                  <h4 className="st-chatLabel">Reminders</h4>
                  {!later.reminders.length && <p className="hint">None. Use ⋯ → Remind me on a message.</p>}
                  <ul className="st-sideList">
                    {later.reminders.map((r) => (
                      <li key={r.id} className="st-card st-sideItem">
                        <span className="hint">
                          <LocalTime iso={r.dueAt} format="short" />
                        </span>
                        <span className="st-sideItemText">{r.text || "About a message"}</span>
                        <button
                          type="button"
                          className="text-link"
                          onClick={async () => {
                            await api("/api/admin/chat/more", { method: "POST", body: JSON.stringify({ what: "unremind", id: r.id }) }).catch(() => {});
                            openLater();
                          }}
                        >
                          Cancel
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>
      </section>

      {panel === "new" && <NewChannelDrawer people={people} onClose={() => setPanel(null)} onCreated={afterCreated} />}
      {panel === "group" && <NewGroupDrawer people={people} onClose={() => setPanel(null)} onCreated={afterCreated} />}
      {panel === "browse" && (
        <BrowseDrawer
          onClose={() => setPanel(null)}
          onChanged={reloadChannels}
          onOpen={(id) => {
            setPanel(null);
            openChannel(id);
          }}
        />
      )}
      {history && (
        <Drawer title="Message history" onClose={() => setHistory(null)}>
          {history.current.deletedAt && (
            <p className="hint">
              Deleted <LocalTime iso={history.current.deletedAt} format="short" />. Only admins see this.
            </p>
          )}
          <ol className="st-sideList">
            <li className="st-card st-sideItem">
              <span className="hint">
                {history.current.deletedAt ? "Last version" : "Current"} · <LocalTime iso={history.current.at} format="short" />
              </span>
              <span className="st-sideItemText" style={{ whiteSpace: "pre-wrap" }}>
                {history.current.body}
              </span>
            </li>
            {history.versions.map((v, i) => (
              <li key={i} className="st-card st-sideItem">
                <span className="hint">
                  Replaced <LocalTime iso={v.replacedAt} format="short" />
                </span>
                <span className="st-sideItemText" style={{ whiteSpace: "pre-wrap" }}>
                  {v.body}
                </span>
              </li>
            ))}
          </ol>
          {!history.versions.length && <p className="hint">Never edited.</p>}
        </Drawer>
      )}
    </div>
  );
}
