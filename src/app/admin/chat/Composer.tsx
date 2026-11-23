"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { formatBytes } from "@/lib/files";
import { CHAT_ACCEPT, CHAT_MAX_MB, CHAT_MAX_MESSAGE, chatFileAllowed, MAX_MESSAGE_FILES } from "@/lib/team/shared";
import { connectUrl, NotConnected, openPicker, uploadToDrive, type Picked } from "../drive/client";

export type MentionOption = { kind: "user" | "group" | "channel" | "here"; id?: string; handle?: string; label: string; hint: string };
export type Outgoing = { body: string; files: File[]; drive: Picked[] };

const WRAPS = [
  { label: "Bold", icon: "B", before: "**", after: "**" },
  { label: "Italic", icon: "I", before: "_", after: "_" },
  { label: "Strikethrough", icon: "S", before: "~", after: "~" },
  { label: "Code", icon: "</>", before: "`", after: "`" },
  { label: "Code block", icon: "{ }", before: "```\n", after: "\n```" },
  { label: "Quote", icon: "❝", before: "> ", after: "" },
  { label: "Bulleted list", icon: "•", before: "- ", after: "" },
  { label: "Link", icon: "🔗", before: "[", after: "](https://)" },
];

const nextAt = (days: number, hour: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d;
};
const nextMonday = () => {
  const d = new Date();
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  d.setHours(9, 0, 0, 0);
  return d;
};

/** Converts the readable "@Name" the composer shows into the stored <@id> token. */
function encodeMentions(text: string, picked: Map<string, string>) {
  let out = text;
  for (const [label, id] of [...picked].sort((a, b) => b[0].length - a[0].length)) out = out.split(`@${label}`).join(`<@${id}>`);
  return out;
}

export function Composer({
  id,
  placeholder,
  options,
  disabled,
  autoFocus,
  allowDrive = true,
  onSend,
  onSchedule,
  onTyping,
  onEditLast,
  dropped,
}: {
  id: string;
  placeholder: string;
  options: MentionOption[];
  disabled?: boolean;
  autoFocus?: boolean;
  allowDrive?: boolean;
  onSend: (o: Outgoing) => Promise<void> | void;
  onSchedule?: (body: string, at: Date) => Promise<boolean>;
  onTyping?: () => void;
  onEditLast?: () => void;
  /** Files dropped on the conversation (outside the composer). */
  dropped?: { files: File[]; n: number } | null;
}) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [drive, setDrive] = useState<Picked[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [sel, setSel] = useState(0);
  const [menu, setMenu] = useState<null | "schedule" | "drive">(null);
  const [custom, setCustom] = useState("");
  const [uploading, setUploading] = useState<{ name: string; pct: number }[]>([]);
  const picked = useRef(new Map<string, string>());
  const input = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const driveInput = useRef<HTMLInputElement>(null);
  const lastTyping = useRef(0);

  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus, id]);

  const addFiles = (list: FileList | File[] | null) => {
    if (!list) return;
    const ok: File[] = [];
    for (const f of Array.from(list)) {
      if (!chatFileAllowed(f.name)) setError(`“${f.name}” can't be sent in chat. Zip it first, or upload it to Drive.`);
      else if (f.size > CHAT_MAX_MB * 1024 * 1024) setError(`“${f.name}” is over ${CHAT_MAX_MB} MB. Upload it to Drive instead.`);
      else ok.push(f);
    }
    setFiles((cur) => [...cur, ...ok].slice(0, MAX_MESSAGE_FILES));
  };

  const lastDrop = useRef(0);
  useEffect(() => {
    if (dropped && dropped.n !== lastDrop.current) {
      lastDrop.current = dropped.n;
      addFiles(dropped.files);
    }
  }, [dropped]);

  const matches = useMemo(() => {
    if (query === null) return [];
    const q = query.toLowerCase();
    return options.filter((o) => o.label.toLowerCase().includes(q) || (o.handle ?? "").includes(q)).slice(0, 8);
  }, [query, options]);

  const onChange = (v: string) => {
    setText(v);
    const caret = input.current?.selectionStart ?? v.length;
    const m = /(^|[\s(])@([\w.-]{0,30})$/.exec(v.slice(0, caret));
    setQuery(m ? m[2] : null);
    setSel(0);
    if (onTyping && Date.now() - lastTyping.current > 3000 && v.trim()) {
      lastTyping.current = Date.now();
      onTyping();
    }
  };

  const choose = (o: MentionOption) => {
    const el = input.current;
    const caret = el?.selectionStart ?? text.length;
    const before = text.slice(0, caret).replace(/@([\w.-]{0,30})$/, "");
    const label = o.kind === "user" ? o.label : o.kind === "group" ? o.handle! : o.kind;
    if (o.kind === "user" && o.id) picked.current.set(o.label, o.id);
    const next = `${before}@${label} ${text.slice(caret)}`;
    setText(next);
    setQuery(null);
    requestAnimationFrame(() => {
      const pos = before.length + label.length + 2;
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  };

  const wrap = (before: string, after: string) => {
    const el = input.current;
    if (!el) return;
    const a = el.selectionStart;
    const b = el.selectionEnd;
    const next = text.slice(0, a) + before + text.slice(a, b) + after + text.slice(b);
    setText(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + before.length, b + before.length);
    });
  };

  const body = () => encodeMentions(text.trim(), picked.current);

  const send = async () => {
    const b = body();
    if (!b && !files.length && !drive.length) return;
    if (b.length > CHAT_MAX_MESSAGE) return setError(`Messages can be up to ${CHAT_MAX_MESSAGE} characters.`);
    const out = { body: b, files, drive };
    setText("");
    setFiles([]);
    setDrive([]);
    picked.current.clear();
    setError(null);
    input.current?.focus();
    await onSend(out);
  };

  const schedule = async (at: Date) => {
    setMenu(null);
    const b = body();
    if (!b) return setError("Write the message first, then schedule it.");
    if (files.length || drive.length) return setError("Scheduled messages are text only. Send files now, or share a Drive link.");
    if (onSchedule && (await onSchedule(b, at))) {
      setText("");
      picked.current.clear();
    }
  };

  const pickDrive = async () => {
    setMenu(null);
    setError(null);
    try {
      const p = await openPicker({ multi: true });
      setDrive((d) => [...d, ...p.filter((x) => !d.some((y) => y.id === x.id))].slice(0, 10));
    } catch (e) {
      setError(e instanceof NotConnected ? "Connect Google Drive first: My account → Google Drive." : (e as Error).message);
    }
  };

  const uploadDrive = async (list: FileList | null) => {
    setMenu(null);
    if (!list) return;
    for (const f of Array.from(list).slice(0, 10)) {
      setUploading((u) => [...u, { name: f.name, pct: 0 }]);
      try {
        const r = await uploadToDrive(f, (pct) => setUploading((u) => u.map((x) => (x.name === f.name ? { ...x, pct } : x))));
        setDrive((d) => [...d, { id: r.id, name: r.name || f.name, mimeType: f.type }]);
      } catch (e) {
        setError(e instanceof NotConnected ? "Connect Google Drive first: My account → Google Drive." : (e as Error).message);
      } finally {
        setUploading((u) => u.filter((x) => x.name !== f.name));
      }
    }
  };

  return (
    <form
      className="st-composer"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      {(!!files.length || !!drive.length || !!uploading.length) && (
        <ul className="st-composerFiles" aria-label="Attachments to send">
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
          {drive.map((f) => (
            <li key={f.id} className="st-composerFile">
              <Icon name="folder" size={14} />
              <span>{f.name}</span>
              <span className="hint">Google Drive</span>
              <button type="button" className="st-close" aria-label={`Don't share ${f.name}`} onClick={() => setDrive((l) => l.filter((x) => x.id !== f.id))}>
                <Icon name="x" size={13} />
              </button>
            </li>
          ))}
          {uploading.map((u) => (
            <li key={u.name} className="st-composerFile">
              <Icon name="upload" size={14} />
              <span>{u.name}</span>
              <span className="hint">to Drive {u.pct}%</span>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className="st-chatError" role="alert" style={{ margin: "0 0 6px" }}>
          {error}{" "}
          {error.startsWith("Connect Google Drive") && (
            <a href={connectUrl()} className="text-link">
              Connect now
            </a>
          )}{" "}
          <button type="button" className="text-link" onClick={() => setError(null)}>
            Dismiss
          </button>
        </p>
      )}
      <div className="st-composerTools" role="toolbar" aria-label="Formatting">
        {WRAPS.map((w) => (
          <button key={w.label} type="button" className="st-toolBtn" title={w.label} aria-label={w.label} onClick={() => wrap(w.before, w.after)} disabled={disabled}>
            {w.icon}
          </button>
        ))}
        <button type="button" className="st-toolBtn" title="Mention someone" aria-label="Mention someone" onClick={() => (onChange(text + (text && !/\s$/.test(text) ? " @" : "@")), input.current?.focus())} disabled={disabled}>
          @
        </button>
      </div>
      <div className="st-composerRow" style={{ position: "relative" }}>
        <button type="button" className="st-composerBtn" onClick={() => fileInput.current?.click()} aria-label="Attach files" title="Attach files" disabled={disabled}>
          <Icon name="clip" size={19} />
        </button>
        {allowDrive && (
          <span style={{ position: "relative" }}>
            <button type="button" className="st-composerBtn" onClick={() => setMenu(menu === "drive" ? null : "drive")} aria-label="Google Drive" title="Google Drive" aria-expanded={menu === "drive"} disabled={disabled}>
              <Icon name="folder" size={19} />
            </button>
            {menu === "drive" && (
              <span className="st-popover st-popUp" role="menu">
                <button type="button" role="menuitem" onClick={pickDrive}>
                  Attach from Google Drive…
                </button>
                <button type="button" role="menuitem" onClick={() => driveInput.current?.click()}>
                  Upload from computer to Drive…
                </button>
              </span>
            )}
            <input ref={driveInput} type="file" multiple hidden onChange={(e) => (uploadDrive(e.target.files), (e.target.value = ""))} />
          </span>
        )}
        <input ref={fileInput} type="file" multiple accept={CHAT_ACCEPT} hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ""))} />
        <label htmlFor={id} className="sr-only">
          {placeholder}
        </label>
        <textarea
          id={id}
          ref={input}
          className="st-composerInput"
          rows={Math.min(8, Math.max(1, text.split("\n").length))}
          value={text}
          maxLength={CHAT_MAX_MESSAGE}
          placeholder={placeholder}
          disabled={disabled}
          aria-autocomplete="list"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (matches.length) {
              if (e.key === "ArrowDown") return (e.preventDefault(), setSel((s) => (s + 1) % matches.length));
              if (e.key === "ArrowUp") return (e.preventDefault(), setSel((s) => (s - 1 + matches.length) % matches.length));
              if (e.key === "Enter" || e.key === "Tab") return (e.preventDefault(), choose(matches[sel]));
              if (e.key === "Escape") return (e.preventDefault(), setQuery(null));
            }
            if (e.key === "ArrowUp" && !text && onEditLast) {
              e.preventDefault();
              onEditLast();
              return;
            }
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === "b" || e.key === "i")) {
              e.preventDefault();
              return e.key === "b" ? wrap("**", "**") : wrap("_", "_");
            }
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
        {!!matches.length && (
          <ul className="st-popover st-mentionPop" role="listbox" aria-label="People and groups">
            {matches.map((o, i) => (
              <li key={`${o.kind}-${o.id ?? o.handle ?? o.kind}`} role="option" aria-selected={i === sel}>
                <button type="button" onMouseDown={(e) => (e.preventDefault(), choose(o))}>
                  <strong>{o.kind === "user" ? o.label : `@${o.handle ?? o.kind}`}</strong> <span className="hint">{o.hint}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {onSchedule && (
          <span style={{ position: "relative" }}>
            <button type="button" className="st-composerBtn" aria-label="Schedule message" title="Schedule for later" aria-expanded={menu === "schedule"} onClick={() => setMenu(menu === "schedule" ? null : "schedule")} disabled={disabled}>
              <Icon name="clock" size={18} />
            </button>
            {menu === "schedule" && (
              <span className="st-popover st-popUp st-popRight" role="menu">
                <button type="button" role="menuitem" onClick={() => schedule(nextAt(1, 9))}>
                  Tomorrow at 9:00
                </button>
                <button type="button" role="menuitem" onClick={() => schedule(nextMonday())}>
                  Monday at 9:00
                </button>
                <span className="st-popRow">
                  <label className="sr-only" htmlFor={`${id}-when`}>
                    Custom time
                  </label>
                  <input id={`${id}-when`} type="datetime-local" className="input input-sm" value={custom} onChange={(e) => setCustom(e.target.value)} />
                  <button type="button" className="btn btn-xs btn-solid" disabled={!custom} onClick={() => schedule(new Date(custom))}>
                    Schedule
                  </button>
                </span>
              </span>
            )}
          </span>
        )}
        <button type="submit" className="st-composerSend" disabled={disabled || (!text.trim() && !files.length && !drive.length)} aria-label="Send">
          <Icon name="send" size={18} />
        </button>
      </div>
      <p className="st-composerHint hint">Enter to send · Shift+Enter for a new line · **bold** _italic_ `code` · @ to mention · ↑ edits your last message</p>
    </form>
  );
}
