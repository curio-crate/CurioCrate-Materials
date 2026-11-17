"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import type { ChannelDTO } from "@/lib/team/shared";
import { Avatar } from "../Avatar";
import { useConfirm } from "../Confirm";
import { api, type PersonLite } from "./client";

// Channel management for the chat page (PR 1b): new channel, new group chat, browse public channels, and the
// conversation's info column (members, topic, join/leave, add people, archive).

/** The Studio drawer (same shell as the lesson panel): scrim, slide-in, Esc closes. */
export function Drawer({ title, onClose, children, foot }: { title: ReactNode; onClose: () => void; children: ReactNode; foot?: ReactNode }) {
  const uid = useId();
  const [closing, setClosing] = useState(false);
  const close = () => {
    setClosing(true);
    setTimeout(onClose, 200);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("dialog[open]") && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className={closing ? "st-closing" : undefined}>
      <div className="st-scrim" onClick={close} aria-hidden="true" />
      <div className="st-drawer" role="dialog" aria-modal="true" aria-labelledby={`${uid}-h`} style={{ width: "min(520px, 100vw)" }}>
        <div className="st-drawerHead">
          <h2 id={`${uid}-h`} className="st-h2" style={{ margin: 0 }}>
            {title}
          </h2>
          <button type="button" className="st-close" onClick={close} aria-label="Close">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="st-drawerBody">{children}</div>
        {foot && <div className="st-drawerFoot">{foot}</div>}
      </div>
    </div>
  );
}

function PeoplePicker({ people, picked, onChange, exclude = [] }: { people: PersonLite[]; picked: Set<string>; onChange: (next: Set<string>) => void; exclude?: string[] }) {
  const [q, setQ] = useState("");
  const list = people.filter((p) => !exclude.includes(p.id) && (!q || p.name.toLowerCase().includes(q.toLowerCase())));
  return (
    <div className="st-step" style={{ gap: 8 }}>
      <div className="st-search" style={{ width: "100%" }}>
        <Icon name="search" size={15} />
        <input className="input" placeholder="Find a teammate" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a teammate" />
      </div>
      <div className="st-checkList" role="group" aria-label="People">
        {list.map((p) => (
          <label key={p.id} className="st-checkRow">
            <input
              type="checkbox"
              checked={picked.has(p.id)}
              onChange={(e) => {
                const next = new Set(picked);
                if (e.target.checked) next.add(p.id);
                else next.delete(p.id);
                onChange(next);
              }}
            />
            <Avatar person={p} size={24} />
            <span style={{ minWidth: 0 }}>
              {p.name} <span className="hint">· {p.role}</span>
            </span>
          </label>
        ))}
        {!list.length && <p className="hint" style={{ padding: 10 }}>Nobody matches.</p>}
      </div>
    </div>
  );
}

export function NewChannelDrawer({ people, onClose, onCreated }: { people: PersonLite[]; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"public" | "private">("public");
  const [topic, setTopic] = useState("");
  const [purpose, setPurpose] = useState("");
  const [picked, setPicked] = useState(new Set<string>());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uid = useId();
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ id: string }>("/api/admin/chat/channels", { method: "POST", body: JSON.stringify({ name, kind, topic, purpose, memberIds: [...picked] }) });
      onCreated(r.id);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Drawer
      title="New channel"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-sm btn-solid" disabled={busy || name.trim().length < 2} onClick={submit}>
            {busy ? "Creating…" : "Create channel"}
          </button>
        </>
      }
    >
      <div className="st-step" style={{ gap: 18 }}>
        {error && (
          <p className="alert alert-danger" role="alert">
            {error}
          </p>
        )}
        <div className="field">
          <label className="label" htmlFor={`${uid}-n`}>
            Name
          </label>
          <input id={`${uid}-n`} className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. luminol-v2" autoFocus />
        </div>
        <div className="field">
          <span className="label" id={`${uid}-k`}>
            Who can see it
          </span>
          <div className="st-choices" role="group" aria-labelledby={`${uid}-k`}>
            {(
              [
                ["public", "Public", "Anyone in Studio can find and join it."],
                ["private", "Private", "Only people you add can see it exists."],
              ] as const
            ).map(([v, label, blurb]) => (
              <label key={v} className="st-role">
                <input type="radio" name="kind" value={v} checked={kind === v} onChange={() => setKind(v)} />
                <span className="st-tileIcon" aria-hidden="true">
                  <Icon name={v === "public" ? "chat" : "lock"} size={18} />
                </span>
                <span>
                  <span className="st-roleName" style={{ display: "block", fontWeight: 700 }}>
                    {label}
                  </span>
                  <span className="st-roleText hint">{blurb}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
        <div className="field">
          <label className="label" htmlFor={`${uid}-t`}>
            Topic <span className="hint">(optional, shown in the header)</span>
          </label>
          <input id={`${uid}-t`} className="input" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={250} />
        </div>
        <div className="field">
          <label className="label" htmlFor={`${uid}-p`}>
            Purpose <span className="hint">(optional)</span>
          </label>
          <input id={`${uid}-p`} className="input" value={purpose} onChange={(e) => setPurpose(e.target.value)} maxLength={250} placeholder="What this channel is for" />
        </div>
        <div className="field">
          <span className="label">Add people {picked.size ? `(${picked.size})` : ""}</span>
          <PeoplePicker people={people} picked={picked} onChange={setPicked} />
        </div>
      </div>
    </Drawer>
  );
}

export function NewGroupDrawer({ people, onClose, onCreated }: { people: PersonLite[]; onClose: () => void; onCreated: (id: string) => void }) {
  const [picked, setPicked] = useState(new Set<string>());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ id: string }>("/api/admin/chat/channels", { method: "POST", body: JSON.stringify({ group: [...picked] }) });
      onCreated(r.id);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Drawer
      title="New group chat"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-sm btn-solid" disabled={busy || picked.size < 2} onClick={submit}>
            {busy ? "Starting…" : `Start chat${picked.size ? ` with ${picked.size}` : ""}`}
          </button>
        </>
      }
    >
      <div className="st-step" style={{ gap: 14 }}>
        {error && (
          <p className="alert alert-danger" role="alert">
            {error}
          </p>
        )}
        <p className="hint">Pick at least two teammates. A chat with the same people is reused, so nothing gets duplicated.</p>
        <PeoplePicker people={people} picked={picked} onChange={setPicked} />
      </div>
    </Drawer>
  );
}

type Browse = ChannelDTO & { members: number };

export function BrowseDrawer({ onClose, onOpen, onChanged }: { onClose: () => void; onOpen: (id: string) => void; onChanged: () => void }) {
  const [list, setList] = useState<Browse[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () =>
    api<{ browse: Browse[] }>("/api/admin/chat/channels?browse=1")
      .then((r) => setList(r.browse))
      .catch((e) => setError((e as Error).message));
  useEffect(() => {
    load();
  }, []);
  const act = async (id: string, action: "join" | "leave") => {
    try {
      await api(`/api/admin/chat/channels/${id}`, { method: "POST", body: JSON.stringify({ action }) });
      await load();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Drawer title="Browse channels" onClose={onClose}>
      {error && (
        <p className="alert alert-danger" role="alert">
          {error}
        </p>
      )}
      {!list && <p className="hint">Loading…</p>}
      {list && (
        <ul className="st-browseList">
          {list.map((c) => (
            <li key={c.id} className="st-browseRow">
              <span style={{ minWidth: 0 }}>
                <span className="st-browseName">
                  # {c.name}
                  {c.archived && <span className="st-pill st-pill-muted" style={{ marginLeft: 8 }}>Archived</span>}
                </span>
                <span className="hint" style={{ display: "block" }}>
                  {c.purpose || c.topic || "No description yet"} · {c.members} member{c.members === 1 ? "" : "s"}
                </span>
              </span>
              <span className="row" style={{ gap: 6 }}>
                <button type="button" className="btn btn-xs" onClick={() => onOpen(c.id)}>
                  Open
                </button>
                {!c.archived && (c.joined ? (
                  c.id !== "all" && (
                    <button type="button" className="btn btn-xs btn-outline" onClick={() => act(c.id, "leave")}>
                      Leave
                    </button>
                  )
                ) : (
                  <button type="button" className="btn btn-xs btn-solid" onClick={() => act(c.id, "join")}>
                    Join
                  </button>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Drawer>
  );
}

export function ChannelInfo({
  channel,
  me,
  people,
  everyone,
  online,
  onClose,
  onChanged,
  onLeft,
  onOpenDm,
}: {
  channel: ChannelDTO;
  me: { id: string; canEdit: boolean; isStaff: boolean };
  people: PersonLite[];
  everyone: { id: string; name: string; avatarKey: string | null }[];
  online: Record<string, boolean>;
  onClose: () => void;
  onChanged: () => void;
  onLeft: () => void;
  onOpenDm: (personId: string) => void;
}) {
  const confirm = useConfirm();
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState(new Set<string>());
  const [topic, setTopic] = useState(channel.topic);
  const [purpose, setPurpose] = useState(channel.purpose);
  const [name, setName] = useState(channel.name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // When the channel (or its saved topic/purpose/name) changes, the fields start from the saved values again.
  const signature = `${channel.id}|${channel.name}|${channel.topic}|${channel.purpose}`;
  const [seenSignature, setSeenSignature] = useState(signature);
  if (seenSignature !== signature) {
    setSeenSignature(signature);
    setTopic(channel.topic);
    setPurpose(channel.purpose);
    setName(channel.name);
    setAdding(false);
    setPicked(new Set());
  }

  const isDm = channel.kind === "dm";
  const isOriginal = ["all", "curriculum", "production"].includes(channel.id);
  const owner = me.isStaff; // owners are checked on the server too; staff always may
  const members = channel.memberIds.map((id) => {
    const p = everyone.find((x) => x.id === id);
    return { id, name: p?.name ?? "Former member", avatarKey: p?.avatarKey ?? null, role: people.find((x) => x.id === id)?.role ?? (id === me.id ? "You" : "") };
  });
  const act = async (body: Record<string, unknown>, after?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/admin/chat/channels/${channel.id}`, { method: "POST", body: JSON.stringify(body) });
      onChanged();
      after?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/admin/chat/channels/${channel.id}`, { method: "PATCH", body: JSON.stringify({ topic, purpose, ...(isOriginal || channel.kind === "group" ? {} : { name }) }) });
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const dirty = topic !== channel.topic || purpose !== channel.purpose || name !== channel.name;

  return (
    <aside className="st-chatInfo" aria-label="About this conversation">
      <div className="st-chatInfoHead">
        <h3 className="st-chatInfoTitle">{isDm ? "About" : channel.kind === "group" ? "Group chat" : `# ${channel.name}`}</h3>
        <button type="button" className="st-close" onClick={onClose} aria-label="Close details">
          <Icon name="x" size={16} />
        </button>
      </div>
      {error && (
        <p className="alert alert-danger" role="alert">
          {error}
        </p>
      )}
      {channel.archived && <p className="st-pill st-pill-muted">Archived · read-only</p>}

      {!isDm && channel.kind !== "group" && (
        <div className="st-infoBlock">
          {me.canEdit && !isOriginal && (
            <>
              <label className="st-infoLabel" htmlFor="ci-name">
                Name
              </label>
              <input id="ci-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} disabled={channel.archived} />
            </>
          )}
          <label className="st-infoLabel" htmlFor="ci-topic">
            Topic
          </label>
          {me.canEdit ? <input id="ci-topic" className="input" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={250} placeholder="What's happening now" disabled={channel.archived} /> : <p>{channel.topic || <span className="hint">No topic</span>}</p>}
          <label className="st-infoLabel" htmlFor="ci-purpose">
            Purpose
          </label>
          {me.canEdit ? <input id="ci-purpose" className="input" value={purpose} onChange={(e) => setPurpose(e.target.value)} maxLength={250} placeholder="What this channel is for" disabled={channel.archived} /> : <p>{channel.purpose || <span className="hint">No purpose yet</span>}</p>}
          {me.canEdit && dirty && (
            <div>
              <button type="button" className="btn btn-xs btn-solid" disabled={busy} onClick={save}>
                Save
              </button>
            </div>
          )}
        </div>
      )}

      <div className="st-infoBlock">
        <span className="st-infoLabel">
          {isDm ? "People" : `Members · ${members.length}`}
        </span>
        <ul className="st-memberList">
          {members.map((m) => (
            <li key={m.id} className="st-member">
              <span className="st-presenceWrap">
                <Avatar person={m} size={26} />
                <span className={`st-presence ${online[m.id] ? "st-presenceOn" : ""}`} aria-hidden="true" />
              </span>
              <span className="st-memberName">
                {m.id === me.id ? "You" : m.name}
                {m.role && m.id !== me.id && <span className="st-memberRole">{m.role}</span>}
              </span>
              {m.id !== me.id && (
                <button type="button" className="st-miniBtn" aria-label={`Message ${m.name}`} title="Direct message" onClick={() => onOpenDm(m.id)}>
                  <Icon name="chat" size={14} />
                </button>
              )}
              {!isDm && m.id !== me.id && owner && !channel.archived && (
                <button type="button" className="st-miniBtn" aria-label={`Remove ${m.name}`} title="Remove from channel" disabled={busy} onClick={() => act({ action: "remove", memberId: m.id })}>
                  <Icon name="x" size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
        {!isDm && !channel.archived && (channel.kind === "public" || channel.kind === "group" || owner) && (
          <div className="st-step" style={{ gap: 8 }}>
            {adding ? (
              <>
                <PeoplePicker people={people} picked={picked} onChange={setPicked} exclude={channel.memberIds} />
                <div className="row" style={{ gap: 6 }}>
                  <button type="button" className="btn btn-xs btn-solid" disabled={busy || !picked.size} onClick={() => act({ action: "add", memberIds: [...picked] }, () => setAdding(false))}>
                    Add {picked.size || ""}
                  </button>
                  <button type="button" className="btn btn-xs" onClick={() => setAdding(false)}>
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <button type="button" className="st-add" onClick={() => setAdding(true)}>
                <Icon name="plus" size={14} /> Add people
              </button>
            )}
          </div>
        )}
      </div>

      {!isDm && (
        <div className="st-infoBlock" style={{ marginTop: "auto" }}>
          {channel.kind === "public" && !channel.joined && !channel.archived && (
            <button type="button" className="btn btn-sm btn-solid" disabled={busy} onClick={() => act({ action: "join" })}>
              Join channel
            </button>
          )}
          {channel.joined && channel.id !== "all" && (
            <button
              type="button"
              className="btn btn-sm btn-outline"
              disabled={busy}
              onClick={async () => {
                if (channel.kind !== "public" && !(await confirm({ title: `Leave ${channel.kind === "group" ? "this group chat" : `#${channel.name}`}?`, message: "You'll need to be added again to read it.", confirmLabel: "Leave", tone: "neutral" }))) return;
                act({ action: "leave" }, onLeft);
              }}
            >
              Leave
            </button>
          )}
          {!isOriginal && channel.kind !== "group" && owner && (
            <button
              type="button"
              className={`btn btn-sm ${channel.archived ? "" : "btn-danger"}`}
              disabled={busy}
              onClick={async () => {
                if (!channel.archived && !(await confirm({ title: `Archive #${channel.name}?`, message: "Everyone can still read it, but nobody can post. You can unarchive it later.", confirmLabel: "Archive", tone: "neutral" }))) return;
                act({ action: channel.archived ? "unarchive" : "archive" });
              }}
            >
              {channel.archived ? "Unarchive" : "Archive channel"}
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
