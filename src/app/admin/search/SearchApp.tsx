"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import type { DriveCardDTO } from "@/lib/team/chat";
import type { SearchHit } from "@/lib/team/search";
import { Avatar } from "../Avatar";
import { DriveCard } from "../drive/DriveCard";
import { LocalTime } from "../LocalTime";
import { Markdown } from "../chat/Markdown";
import { RecordHits } from "./RecordHits";

type Person = { id: string; name: string; avatarKey: string | null };

const HELP = [
  ["in:#production", "in one channel"],
  ["from:ana", "sent by someone"],
  ["after:2026-11-01", "after a date (also before:, on:)"],
  ["has:file", "with an attachment (also has:link)"],
  ["is:thread", "in a thread (also is:pinned)"],
  ['"exact words"', "a phrase"],
  ["-word", "leave a word out"],
];

export function SearchApp({ initial, meId, people }: { initial: string; meId: string; people: Person[] }) {
  const [q, setQ] = useState(initial);
  const [asked, setAsked] = useState(initial);
  const [res, setRes] = useState<{ hits: SearchHit[]; drive: DriveCardDTO[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const names = useMemo(() => ({ person: (id: string) => byId.get(id)?.name ?? null, meId }), [byId, meId]);

  useEffect(() => {
    if (!asked.trim()) return;
    let stop = false;
    const url = new URL(window.location.href);
    url.searchParams.set("q", asked);
    window.history.replaceState(null, "", url);
    fetch(`/api/admin/workspace?what=search&q=${encodeURIComponent(asked)}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error);
        if (!stop) setRes(d);
      })
      .catch((e) => !stop && setError((e as Error).message || "Search failed."))
      .finally(() => !stop && setBusy(false));
    return () => {
      stop = true;
    };
  }, [asked]);

  return (
    <div className="stack" style={{ gap: 16 }}>
      <form
        role="search"
        className="st-searchBar"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          setBusy(true);
          setAsked(q);
        }}
      >
        <label className="sr-only" htmlFor="ws-search">
          Search messages and files
        </label>
        <Icon name="search" size={18} />
        <input id="ws-search" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder='e.g. magnets supplier in:#production has:file' autoFocus />
        <button className="btn btn-solid">Search</button>
      </form>
      <details className="st-details">
        <summary>
          Filters <Icon name="chevron" size={14} />
        </summary>
        <ul className="st-searchHelp">
          {HELP.map(([k, v]) => (
            <li key={k}>
              <button type="button" className="text-link" onClick={() => setQ((cur) => `${cur.trim()} ${k}`.trim())}>
                <code>{k}</code>
              </button>{" "}
              {v}
            </li>
          ))}
        </ul>
      </details>
      {error && (
        <p className="st-chatError" role="alert">
          {error}
        </p>
      )}
      {busy && <p className="hint">Searching…</p>}
      {res && !busy && (
        <>
          <RecordHits q={asked} />
          {!!res.drive.length && (
            <section aria-labelledby="sr-drive" className="stack" style={{ gap: 8 }}>
              <h2 id="sr-drive" className="st-h2">
                Google Drive files
              </h2>
              <div className="st-driveList">
                {res.drive.map((f) => (
                  <DriveCard key={f.id} file={f} />
                ))}
              </div>
            </section>
          )}
          <section aria-labelledby="sr-msgs" className="stack" style={{ gap: 8 }}>
            <h2 id="sr-msgs" className="st-h2">
              Messages <span className="hint">({res.hits.length}{res.hits.length === 50 ? "+" : ""})</span>
            </h2>
            {!res.hits.length && <p className="hint">Nothing found. Try fewer words or another filter.</p>}
            <ul className="st-searchHits">
              {res.hits.map((h) => {
                const who = byId.get(h.senderId) ?? { id: h.senderId, name: "Former member", avatarKey: null };
                const where = h.channelKind === "dm" ? "Direct message" : h.channelKind === "group" ? "Group chat" : `# ${h.channelName}`;
                return (
                  <li key={h.id}>
                    <a className="st-card st-searchHit" href={`/admin/chat?c=${encodeURIComponent(h.channel)}${h.parentId ? `&t=${h.parentId}` : ""}#m-${h.id}`}>
                      <Avatar person={who} size={30} />
                      <span className="st-searchHitBody">
                        <span className="hint">
                          <strong>{who.name}</strong> in {where}
                          {h.parentId ? " (thread)" : ""} · <LocalTime iso={h.createdAt} format="short" />
                        </span>
                        <Markdown text={h.body.length > 600 ? `${h.body.slice(0, 600)}…` : h.body} names={names} />
                        {!!h.files.length && <span className="hint">📎 {h.files.map((f) => f.name).join(", ")}</span>}
                        {!!h.drive.length && <span className="hint">Drive: {h.drive.map((f) => f.name).join(", ")}</span>}
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
