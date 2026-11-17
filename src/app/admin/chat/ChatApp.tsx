"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { formatBytes } from "@/lib/files";
import type { ChatMessageDTO } from "@/lib/team/chat";
import type { WsEvent } from "@/lib/team/events";
import type { PresenceDTO } from "@/lib/team/presence";
import { CHAT_ACCEPT, CHAT_MAX_MB, CHAT_MAX_MESSAGE, chatFileAllowed, dmChannel, dmMembers, type ChannelDTO } from "@/lib/team/shared";
import { Avatar } from "../Avatar";
import { useConfirm } from "../Confirm";
import { LocalTime } from "../LocalTime";
import { useLive } from "../StudioLive";
import { BrowseDrawer, ChannelInfo, NewChannelDrawer, NewGroupDrawer } from "./ChannelPanels";
import { api, putFile, type PersonLite } from "./client";

type Pending = ChatMessageDTO & { pending?: "sending" | "failed"; pct?: number; error?: string; retry?: () => void };
type Panel = null | "new" | "group" | "browse";

const POLL_MS = 3000;
const GROUP_MS = 5 * 60_000;
const ONLINE_MS = 70_000;

/** Message text with links made clickable. Everything is text: no HTML from messages is ever rendered. */
function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"]+)/g);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer" className="link">
            {p}
          </a>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

const dayKey = (iso: string) => new Date(iso).toDateString();

export function ChatApp({
  me,
  people,
  everyone,
  channels: initialChannels,
  presence: initialPresence,
  initialChannel,
}: {
  me: { id: string; name: string; isAdmin: boolean; canEdit: boolean; isStaff: boolean };
  people: PersonLite[];
  everyone: { id: string; name: string; avatarKey: string | null }[];
  channels: ChannelDTO[];
  presence: PresenceDTO[];
  initialChannel: string;
}) {
  const live = useLive();
  const { markChannelRead, subscribe, connection } = live;
  const confirm = useConfirm();
  const [channel, setChannel] = useState(initialChannel);
  const [channels, setChannels] = useState(initialChannels);
  const [panel, setPanel] = useState<Panel>(null);
  const [info, setInfo] = useState(false);
  const [messages, setMessages] = useState<Pending[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [over, setOver] = useState(false);
  const [online, setOnline] = useState<Record<string, boolean>>(() => Object.fromEntries(initialPresence.map((p) => [p.adminId, p.online])));
  const since = useRef<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const input = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const lastSeen = useRef<string | null>(null);
  const byId = useMemo(() => new Map(everyone.map((p) => [p.id, p])), [everyone]);
  const channelById = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);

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

  const merge = useCallback((incoming: ChatMessageDTO[]) => {
    setMessages((list) => {
      const map = new Map(list.filter((m) => !m.pending).map((m) => [m.id, m] as const));
      for (const m of incoming) {
        if (m.deleted) map.delete(m.id);
        else map.set(m.id, m);
      }
      const pending = list.filter((m) => m.pending);
      return [...[...map.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)), ...pending];
    });
  }, []);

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

  // Load the conversation once; then live events (or, without the stream, polls) keep it current.
  useEffect(() => {
    let stop = false;
    since.current = null;
    lastSeen.current = null;
    atBottom.current = true;
    markChannelRead(channel);
    const url = new URL(window.location.href);
    url.searchParams.set("c", channel);
    window.history.replaceState(null, "", url);
    (async () => {
      try {
        const r = await api<{ now: string; messages: ChatMessageDTO[] }>(`/api/admin/chat/messages?channel=${encodeURIComponent(channel)}`);
        if (stop) return;
        setMessages(r.messages);
        since.current = r.now;
        setLoading(false);
        setError(null);
      } catch (e) {
        if (!stop) {
          setError((e as Error).message);
          setLoading(false);
        }
      }
    })();
    return () => {
      stop = true;
    };
  }, [channel, markChannelRead]);

  // Without the stream, poll the open conversation for changes.
  useEffect(() => {
    if (connection !== "polling") return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const r = await api<{ now: string; messages: ChatMessageDTO[] }>(`/api/admin/chat/messages?channel=${encodeURIComponent(channel)}${since.current ? `&since=${encodeURIComponent(since.current)}` : ""}`);
        if (stop) return;
        if (!since.current) setMessages(r.messages);
        else if (r.messages.length) merge(r.messages);
        since.current = r.now;
      } catch {}
      if (!stop) timer = setTimeout(tick, document.hidden ? POLL_MS * 5 : POLL_MS);
    };
    timer = setTimeout(tick, POLL_MS);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [connection, channel, merge]);

  // Live events: messages for the open conversation, presence, and anything that changes the channel list.
  useEffect(
    () =>
      subscribe((e: WsEvent) => {
        if (e.kind === "message") {
          const m = e.payload.message as ChatMessageDTO;
          if (m.channel !== channel) {
            if (!channelById.has(m.channel) && dmMembers(m.channel)) reloadChannels();
            return;
          }
          merge([m]);
          if (!m.deleted && m.senderId !== me.id && atBottom.current) seen(m.createdAt);
        } else if (e.kind === "presence") {
          const p = e.payload as { adminId: string; online?: boolean };
          if (p.adminId) setOnline((o) => ({ ...o, [p.adminId]: p.online !== false }));
        } else if (e.kind === "channel" || e.kind === "members") {
          reloadChannels();
        }
      }),
    [subscribe, channel, channelById, merge, me.id, seen, reloadChannels],
  );

  // Presence also ages out locally (someone who stopped sending heartbeats goes grey).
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

  // Stay at the bottom when new messages arrive (unless the person scrolled up to read).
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
      setChannel(id);
    },
    [channel],
  );

  const patch = (id: string, p: Partial<Pending>) => setMessages((l) => l.map((m) => (m.id === id ? { ...m, ...p } : m)));

  const sendOne = async (body: string, file: File | null) => {
    const tempId = `tmp-${Math.random().toString(36).slice(2)}`;
    const optimistic: Pending = { id: tempId, channel, senderId: me.id, body, file: file ? { name: file.name, bytes: file.size, isImage: false } : null, createdAt: new Date().toISOString(), deleted: false, pending: "sending", pct: file ? 0 : undefined };
    atBottom.current = true;
    setMessages((l) => [...l, optimistic]);
    const run = async () => {
      patch(tempId, { pending: "sending", error: undefined });
      try {
        let attached: { key: string; name: string } | null = null;
        if (file) {
          const target = await api<{ key: string; url: string; headers: Record<string, string> }>("/api/admin/chat/upload", { method: "POST", body: JSON.stringify({ name: file.name, size: file.size }) });
          await putFile(target.url, file, target.headers, (pct) => patch(tempId, { pct }));
          attached = { key: target.key, name: file.name };
        }
        const r = await api<{ message: ChatMessageDTO }>("/api/admin/chat/messages", { method: "POST", body: JSON.stringify({ channel, body, file: attached }) });
        setMessages((l) => {
          const rest = l.filter((m) => m.id !== tempId && m.id !== r.message.id);
          const next: Pending[] = [...rest.filter((m) => !m.pending), r.message, ...rest.filter((m) => m.pending)];
          return next.sort((a, b) => Number(!!a.pending) - Number(!!b.pending) || a.createdAt.localeCompare(b.createdAt));
        });
      } catch (e) {
        patch(tempId, { pending: "failed", error: (e as Error).message, retry: run });
      }
    };
    await run();
  };

  const send = async () => {
    const body = text.trim();
    if (!body && !files.length) return;
    if (body.length > CHAT_MAX_MESSAGE) return setError(`Messages can be up to ${CHAT_MAX_MESSAGE} characters.`);
    const queue = files;
    setText("");
    setFiles([]);
    input.current?.focus();
    // The text goes with the first file (or alone); each further file is its own message.
    if (!queue.length) await sendOne(body, null);
    else await Promise.all(queue.map((f, i) => sendOne(i === 0 ? body : "", f)));
  };

  const addFiles = (list: FileList | File[] | null) => {
    if (!list) return;
    const ok: File[] = [];
    for (const f of Array.from(list)) {
      if (!chatFileAllowed(f.name)) setError(`“${f.name}” can't be sent in chat. Zip it first.`);
      else if (f.size > CHAT_MAX_MB * 1024 * 1024) setError(`“${f.name}” is over ${CHAT_MAX_MB} MB.`);
      else ok.push(f);
    }
    setFiles((cur) => [...cur, ...ok].slice(0, 10));
  };

  const remove = async (m: Pending) => {
    if (m.pending) return setMessages((l) => l.filter((x) => x.id !== m.id));
    const what = m.file ? `“${m.file.name}”` : "this message";
    if (!(await confirm({ title: `Are you sure you want to delete ${what}?`, message: "It disappears from the conversation for everyone. An admin can restore it from Recently deleted for 30 days." }))) return;
    try {
      await api(`/api/admin/chat/messages/${m.id}`, { method: "DELETE" });
      setMessages((l) => l.filter((x) => x.id !== m.id));
    } catch (e) {
      setError((e as Error).message);
    }
  };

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
  const groups = channels.filter((c) => c.kind === "group");
  const readOnly = current.archived;
  const notJoined = current.kind === "public" && !current.joined;

  const afterCreated = async (id: string) => {
    setPanel(null);
    await reloadChannels();
    openChannel(id);
  };

  return (
    <div className="st-chat">
      <aside className="st-chatSide" aria-label="Conversations">
        <h1 className="st-chatTitle">Chat</h1>
        <div className="st-chatLabelRow">
          <p className="st-chatLabel" id="chan-h">
            Channels
          </p>
          <span className="st-miniBtns">
            <button type="button" className="st-miniBtn" aria-label="Browse channels" title="Browse channels" onClick={() => setPanel("browse")}>
              <Icon name="search" size={14} />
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
          {groups.map((c) => channelButton(c.id, groupName(c), live.chat[c.id] ?? 0, <Icon name="users" size={16} />))}
          {!groups.length && <li className="hint" style={{ padding: "2px 10px" }}>None yet.</li>}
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
          if (!readOnly) addFiles(e.dataTransfer.files);
        }}
      >
        <header className="st-chatHead">
          <h2 className="st-chatHeadName">{title.name}</h2>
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
            <button type="button" className="btn btn-xs" aria-pressed={info} onClick={() => setInfo((v) => !v)} aria-label="Details and members">
              <Icon name="users" size={14} /> {current.memberIds.length}
            </button>
          </span>
        </header>

        <div className="st-chatBody" data-info={info || undefined}>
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
                {messages.map((m, i) => {
                  const prev = messages[i - 1];
                  const newDay = !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt);
                  const grouped = !newDay && prev && prev.senderId === m.senderId && new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < GROUP_MS;
                  const who = byId.get(m.senderId) ?? { id: m.senderId, name: "Former member", avatarKey: null };
                  const mine = m.senderId === me.id;
                  return (
                    <Fragment key={m.id}>
                      {newDay && (
                        <li className="st-msgDay" aria-hidden="true">
                          <LocalTime iso={m.createdAt} format="date" />
                        </li>
                      )}
                      <li className={`st-msg ${grouped ? "st-msgGrouped" : ""} ${m.pending ? "st-msgPending" : ""}`}>
                        <span className="st-msgAvatar">{!grouped && <Avatar person={who} size={34} />}</span>
                        <div className="st-msgBody">
                          {!grouped && (
                            <div className="st-msgMeta">
                              <span className="st-msgName">{mine ? "You" : who.name}</span>
                              <span className="st-msgTime">
                                <LocalTime iso={m.createdAt} format="time" />
                              </span>
                            </div>
                          )}
                          {grouped && <span className="sr-only">{mine ? "You" : who.name}: </span>}
                          {m.body && (
                            <p className="st-msgText">
                              <Linkified text={m.body} />
                            </p>
                          )}
                          {m.file &&
                            (m.file.isImage && !m.pending ? (
                              <a href={`/api/admin/chat/file/${m.id}`} target="_blank" rel="noopener noreferrer" className="st-msgImage">
                                {/* eslint-disable-next-line @next/next/no-img-element -- served from our own signed route, any size */}
                                <img src={`/api/admin/chat/file/${m.id}`} alt={m.file.name} loading="lazy" />
                              </a>
                            ) : (
                              <a className="st-msgFile" href={m.pending ? undefined : `/api/admin/chat/file/${m.id}?download=1`} aria-disabled={m.pending ? true : undefined}>
                                <Icon name="pdf" size={20} />
                                <span className="st-msgFileName">{m.file.name}</span>
                                <span className="hint">{m.pending === "sending" && m.pct !== undefined && m.pct < 100 ? `${m.pct}%` : formatBytes(m.file.bytes)}</span>
                                {!m.pending && <Icon name="download" size={16} />}
                              </a>
                            ))}
                          {m.pending === "failed" && (
                            <p className="st-msgFail" role="alert">
                              Not sent: {m.error}{" "}
                              {m.retry && (
                                <button type="button" className="text-link" onClick={m.retry}>
                                  Retry
                                </button>
                              )}
                            </p>
                          )}
                        </div>
                        {(mine || me.isAdmin) && m.pending !== "sending" && (
                          <button type="button" className="st-msgDelete" onClick={() => remove(m)} aria-label={`Delete ${m.file ? m.file.name : "message"}`}>
                            <Icon name="trash" size={15} />
                          </button>
                        )}
                      </li>
                    </Fragment>
                  );
                })}
              </ol>
            </div>

            {error && (
              <p className="st-chatError" role="alert">
                {error}{" "}
                <button type="button" className="text-link" onClick={() => setError(null)}>
                  Dismiss
                </button>
              </p>
            )}

            {readOnly ? (
              <p className="st-composerHint hint" style={{ padding: "14px 22px" }}>
                This channel is archived. You can read it, but nobody can post.
              </p>
            ) : (
              <form
                className="st-composer"
                onSubmit={(e) => {
                  e.preventDefault();
                  send();
                }}
              >
                {!!files.length && (
                  <ul className="st-composerFiles" aria-label="Files to send">
                    {files.map((f, i) => (
                      <li key={`${f.name}-${i}`} className="st-composerFile">
                        <Icon name="clip" size={14} />
                        <span>{f.name}</span>
                        <span className="hint">{formatBytes(f.size)}</span>
                        <button type="button" className="st-close" aria-label={`Don't send ${f.name}`} onClick={() => setFiles((l) => l.filter((_, j) => j !== i))}>
                          <Icon name="x" size={13} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="st-composerRow">
                  <button type="button" className="st-composerBtn" onClick={() => fileInput.current?.click()} aria-label="Attach files">
                    <Icon name="clip" size={19} />
                  </button>
                  <input ref={fileInput} type="file" multiple accept={CHAT_ACCEPT} hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ""))} />
                  <label htmlFor="chat-input" className="sr-only">
                    Message {title.name}
                  </label>
                  <textarea
                    id="chat-input"
                    ref={input}
                    className="st-composerInput"
                    rows={1}
                    value={text}
                    maxLength={CHAT_MAX_MESSAGE}
                    placeholder={`Message ${title.name}`}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        send();
                      }
                    }}
                    onPaste={(e) => {
                      if (e.clipboardData.files.length) {
                        e.preventDefault();
                        addFiles(e.clipboardData.files);
                      }
                    }}
                  />
                  <button type="submit" className="st-composerSend" disabled={!text.trim() && !files.length} aria-label="Send">
                    <Icon name="send" size={18} />
                  </button>
                </div>
                <p className="st-composerHint hint">Enter to send · Shift+Enter for a new line · drop or paste files (up to {CHAT_MAX_MB} MB)</p>
              </form>
            )}
          </div>

          {info && (
            <ChannelInfo
              key={current.id}
              channel={current}
              me={me}
              people={people}
              everyone={everyone}
              online={online}
              onClose={() => setInfo(false)}
              onChanged={reloadChannels}
              onLeft={() => {
                setInfo(false);
                openChannel("all");
              }}
              onOpenDm={(id) => openChannel(dmChannel(me.id, id))}
            />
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
    </div>
  );
}
