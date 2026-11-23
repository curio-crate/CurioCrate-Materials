"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { formatBytes } from "@/lib/files";
import type { ChatMessageDTO } from "@/lib/team/chat";
import type { LinkCard } from "@/lib/team/linkcards";
import { REACTION_EMOJI } from "@/lib/team/shared";
import { Avatar } from "../Avatar";
import { DriveCard } from "../drive/DriveCard";
import { LocalTime } from "../LocalTime";
import { Markdown, type Names } from "./Markdown";

export type Pending = ChatMessageDTO & { pending?: "sending" | "failed"; pct?: number; error?: string; retry?: () => void };
export type Person = { id: string; name: string; avatarKey: string | null };

const CARD_ICON: Record<LinkCard["kind"], string> = { kit: "box", lesson: "interactive", task: "todo", channel: "chat", drive: "folder", external: "share" };

/** A rich card for a link: a kit, lesson, to-do, channel, Drive file or outside page. */
export function LinkCardView({ card }: { card: LinkCard }) {
  const internal = card.url.startsWith("/admin/") || card.kind !== "external";
  const href = card.kind === "drive" && card.refId ? `/admin/drive/${card.refId}` : card.url;
  return (
    <a className="st-card st-linkCard" href={href} {...(internal ? {} : { target: "_blank", rel: "noopener noreferrer" })}>
      {card.image ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote preview image
        <img src={card.image} alt="" className="st-linkCardImg" referrerPolicy="no-referrer" loading="lazy" />
      ) : (
        <span className="st-linkCardIcon" aria-hidden="true">
          <Icon name={CARD_ICON[card.kind]} size={20} />
        </span>
      )}
      <span className="st-linkCardText">
        <span className="st-linkCardSite">
          {card.site}
          {card.state ? ` · ${card.state.replace(/_/g, " ")}` : ""}
        </span>
        <span className="st-linkCardTitle">{card.title}</span>
        {card.description && <span className="st-linkCardDesc">{card.description}</span>}
      </span>
    </a>
  );
}

const REMIND = [
  { label: "In 20 minutes", at: () => new Date(Date.now() + 20 * 60_000) },
  { label: "In 1 hour", at: () => new Date(Date.now() + 3600_000) },
  { label: "In 3 hours", at: () => new Date(Date.now() + 3 * 3600_000) },
  {
    label: "Tomorrow at 9:00",
    at: () => {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
      return d;
    },
  },
];

export function MessageItem({
  m,
  who,
  names,
  me,
  grouped,
  inThread,
  byId,
  onReply,
  onEdit,
  onDelete,
  onAction,
  onHistory,
}: {
  m: Pending;
  who: Person;
  names: Names;
  me: { id: string; isAdmin: boolean; canEdit: boolean };
  grouped: boolean;
  inThread?: boolean;
  byId: Map<string, Person>;
  onReply?: (m: Pending) => void;
  onEdit: (m: Pending, body: string) => Promise<boolean>;
  onDelete: (m: Pending) => void;
  onAction: (m: Pending, action: "react" | "pin" | "save" | "remind", extra?: Record<string, unknown>) => void;
  onHistory: (m: Pending) => void;
}) {
  const mine = m.senderId === me.id;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(m.body);
  const [menu, setMenu] = useState<null | "emoji" | "remind" | "more">(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const root = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setMenu(null);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);

  useEffect(() => {
    if (editing) {
      box.current?.focus();
      box.current?.setSelectionRange(draft.length, draft.length);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  // The composer's ↑ key asks to edit the last own message.
  useEffect(() => {
    const onEditReq = (e: Event) => {
      if ((e as CustomEvent<string>).detail === m.id) {
        setDraft(m.body);
        setEditing(true);
      }
    };
    window.addEventListener("st-edit-message", onEditReq);
    return () => window.removeEventListener("st-edit-message", onEditReq);
  }, [m.id, m.body]);

  const save = async () => {
    if (await onEdit(m, draft)) setEditing(false);
  };

  if (m.deleted) {
    return (
      <li className="st-msg" id={`m-${m.id}`}>
        <span className="st-msgAvatar" />
        <div className="st-msgBody">
          <p className="st-msgText hint">This message was deleted.</p>
          {!inThread && m.replyCount > 0 && onReply && (
            <button type="button" className="st-threadLink" onClick={() => onReply(m)}>
              {m.replyCount} {m.replyCount === 1 ? "reply" : "replies"}
            </button>
          )}
        </div>
        {me.isAdmin && (
          <span className="st-msgActions">
            <button type="button" className="st-msgAct" onClick={() => onHistory(m)} aria-label="See deleted message">
              <Icon name="clock" size={15} />
            </button>
          </span>
        )}
      </li>
    );
  }

  const nameOf = (id: string) => (id === me.id ? "You" : byId.get(id)?.name ?? "Former member");

  return (
    <li ref={root} id={`m-${m.id}`} className={`st-msg ${grouped ? "st-msgGrouped" : ""} ${m.pending ? "st-msgPending" : ""} ${m.pinned ? "st-msgPinned" : ""}`}>
      <span className="st-msgAvatar">{!grouped && <Avatar person={who} size={34} />}</span>
      <div className="st-msgBody">
        {m.pinned && (
          <span className="st-msgFlag">
            <Icon name="key" size={11} /> Pinned
          </span>
        )}
        {!grouped && (
          <div className="st-msgMeta">
            <span className="st-msgName">{mine ? "You" : who.name}</span>
            <span className="st-msgTime">
              <LocalTime iso={m.createdAt} format="time" />
            </span>
          </div>
        )}
        {grouped && <span className="sr-only">{mine ? "You" : who.name}: </span>}
        {editing ? (
          <div className="st-msgEdit">
            <label className="sr-only" htmlFor={`edit-${m.id}`}>
              Edit message
            </label>
            <textarea
              id={`edit-${m.id}`}
              ref={box}
              className="st-composerInput st-msgEditBox"
              value={draft}
              rows={Math.min(8, draft.split("\n").length + 1)}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  save();
                } else if (e.key === "Escape") {
                  e.stopPropagation();
                  setEditing(false);
                }
              }}
            />
            <span className="st-miniBtns">
              <button type="button" className="btn btn-xs btn-solid" onClick={save}>
                Save
              </button>
              <button type="button" className="btn btn-xs" onClick={() => setEditing(false)}>
                Cancel
              </button>
              <span className="hint">Enter to save · Esc to cancel</span>
            </span>
          </div>
        ) : (
          m.body && (
            <div className="st-msgText">
              <Markdown text={m.body} names={names} />
              {m.editedAt && (
                <button type="button" className="st-edited" onClick={() => onHistory(m)} title="See earlier versions">
                  (edited)
                </button>
              )}
            </div>
          )
        )}
        {m.files.map((f) =>
          f.isImage && !m.pending ? (
            <a key={f.id} href={`/api/admin/chat/file/${m.id}?f=${f.id}`} target="_blank" rel="noopener noreferrer" className="st-msgImage">
              {/* eslint-disable-next-line @next/next/no-img-element -- served from our own signed route, any size */}
              <img src={`/api/admin/chat/file/${m.id}?f=${f.id}`} alt={f.name} loading="lazy" />
            </a>
          ) : (
            <a key={f.id} className="st-msgFile" href={m.pending ? undefined : `/api/admin/chat/file/${m.id}?f=${f.id}&download=1`} aria-disabled={m.pending ? true : undefined}>
              <Icon name="pdf" size={20} />
              <span className="st-msgFileName">{f.name}</span>
              <span className="hint">{m.pending === "sending" && m.pct !== undefined && m.pct < 100 ? `${m.pct}%` : formatBytes(f.bytes)}</span>
              {!m.pending && <Icon name="download" size={16} />}
            </a>
          ),
        )}
        {!!m.drive.length && (
          <div className="st-driveList">
            {m.drive.map((f) => (
              <DriveCard key={f.id} file={f} />
            ))}
          </div>
        )}
        {!!m.cards.length && (
          <div className="st-linkCards">
            {m.cards.map((c) => (
              <LinkCardView key={c.url} card={c} />
            ))}
          </div>
        )}
        {!!m.reactions.length && (
          <div className="st-reactions">
            {m.reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                className="st-reaction"
                aria-pressed={r.ids.includes(me.id)}
                title={r.ids.map(nameOf).join(", ")}
                onClick={() => onAction(m, "react", { emoji: r.emoji })}
              >
                {r.emoji} <span>{r.ids.length}</span>
              </button>
            ))}
          </div>
        )}
        {!inThread && m.replyCount > 0 && onReply && (
          <button type="button" className="st-threadLink" onClick={() => onReply(m)}>
            <Icon name="chat" size={13} /> {m.replyCount} {m.replyCount === 1 ? "reply" : "replies"}
            {m.lastReplyAt && (
              <span className="hint">
                {" "}
                · last <LocalTime iso={m.lastReplyAt} format="short" />
              </span>
            )}
          </button>
        )}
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
      {!m.pending && !editing && (
        <span className="st-msgActions" data-open={menu ? true : undefined}>
          <button type="button" className="st-msgAct" aria-label="Add a reaction" title="React" onClick={() => setMenu(menu === "emoji" ? null : "emoji")}>
            <span aria-hidden="true">☺</span>
          </button>
          {!inThread && onReply && (
            <button type="button" className="st-msgAct" aria-label="Reply in thread" title="Reply in thread" onClick={() => onReply(m)}>
              <Icon name="chat" size={15} />
            </button>
          )}
          <button type="button" className="st-msgAct" aria-pressed={m.saved} aria-label={m.saved ? "Remove from saved" : "Save for later"} title={m.saved ? "Saved" : "Save for later"} onClick={() => onAction(m, "save")}>
            <Icon name={m.saved ? "check" : "bell"} size={15} />
          </button>
          <button type="button" className="st-msgAct" aria-label="More actions" title="More" onClick={() => setMenu(menu === "more" ? null : "more")}>
            <span aria-hidden="true">⋯</span>
          </button>
          {menu === "emoji" && (
            <span className="st-popover st-emojiPop" role="menu">
              {REACTION_EMOJI.map((e) => (
                <button
                  key={e}
                  type="button"
                  role="menuitem"
                  className="st-emojiBtn"
                  onClick={() => {
                    setMenu(null);
                    onAction(m, "react", { emoji: e });
                  }}
                >
                  {e}
                </button>
              ))}
            </span>
          )}
          {menu === "more" && (
            <span className="st-popover" role="menu">
              {mine && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenu(null);
                    setDraft(m.body);
                    setEditing(true);
                  }}
                >
                  Edit message
                </button>
              )}
              {me.canEdit && (
                <button type="button" role="menuitem" onClick={() => (setMenu(null), onAction(m, "pin"))}>
                  {m.pinned ? "Unpin" : "Pin to conversation"}
                </button>
              )}
              <button type="button" role="menuitem" onClick={() => setMenu("remind")}>
                Remind me about this…
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  const url = `${window.location.origin}/admin/chat?c=${encodeURIComponent(m.channel)}${m.parentId ? `&t=${m.parentId}` : ""}#m-${m.id}`;
                  navigator.clipboard?.writeText(url).catch(() => {});
                }}
              >
                Copy link
              </button>
              {m.editedAt && (
                <button type="button" role="menuitem" onClick={() => (setMenu(null), onHistory(m))}>
                  Edit history
                </button>
              )}
              {(mine || me.isAdmin) && (
                <button type="button" role="menuitem" className="st-danger" onClick={() => (setMenu(null), onDelete(m))}>
                  Delete…
                </button>
              )}
            </span>
          )}
          {menu === "remind" && (
            <span className="st-popover" role="menu">
              {REMIND.map((r) => (
                <button key={r.label} type="button" role="menuitem" onClick={() => (setMenu(null), onAction(m, "remind", { dueAt: r.at().toISOString() }))}>
                  {r.label}
                </button>
              ))}
            </span>
          )}
        </span>
      )}
    </li>
  );
}
