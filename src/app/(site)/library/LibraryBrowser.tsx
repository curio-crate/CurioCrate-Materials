"use client";

import Link from "next/link";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/ui/Feedback";
import { Icon } from "@/components/ui/Icon";
import { LessonCard } from "@/components/ui/LessonCard";
import styles from "./library.module.css";

export type LibraryItem = {
  id: string;
  title: string;
  summary: string;
  type: string;
  typeLabel: string;
  minutes: number | null;
  kitSlug: string;
  kitName: string;
  cap: string;
  ngss: string[];
  href: string;
  locked: boolean;
  order: number;
};

const TIME = [
  { id: "", label: "Any length" },
  { id: "20", label: "20 min or less" },
  { id: "45", label: "45 min or less" },
];

/**
 * Search and filters that answer instantly. Every filter is a plain select or button group (no hidden gestures),
 * the result count is always shown and announced, and "Clear" brings everything back in one click.
 * "/" focuses the search box from anywhere on the page.
 */
export function LibraryBrowser({ items, kits, initialQuery, initialKit }: { items: LibraryItem[]; kits: { slug: string; name: string; cap: string }[]; initialQuery: string; initialKit: string }) {
  const [q, setQ] = useState(initialQuery);
  const [kit, setKit] = useState(kits.some((k) => k.slug === initialKit) ? initialKit : "");
  const [type, setType] = useState("");
  const [standard, setStandard] = useState("");
  const [time, setTime] = useState("");
  const query = useDeferredValue(q.trim().toLowerCase());
  const box = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || t.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      box.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const types = useMemo(() => [...new Map(items.map((i) => [i.type, i.typeLabel])).entries()], [items]);
  const standards = useMemo(() => [...new Set(items.flatMap((i) => i.ngss))].sort(), [items]);
  const results = useMemo(() => {
    const words = query.split(/\s+/).filter(Boolean);
    return items
      .filter((i) => (!kit || i.kitSlug === kit) && (!type || i.type === type) && (!standard || i.ngss.includes(standard)) && (!time || (i.minutes !== null && i.minutes <= Number(time))))
      .filter((i) => {
        if (!words.length) return true;
        const hay = `${i.title} ${i.summary} ${i.kitName} ${i.typeLabel} ${i.ngss.join(" ")}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .sort((a, b) => Number(a.locked) - Number(b.locked) || a.kitName.localeCompare(b.kitName) || a.order - b.order);
  }, [items, query, kit, type, standard, time]);
  const filtering = !!(q || kit || type || standard || time);
  const lockedCount = results.filter((r) => r.locked).length;
  const clear = () => {
    setQ("");
    setKit("");
    setType("");
    setStandard("");
    setTime("");
    box.current?.focus();
  };

  return (
    <div className={styles.wrap}>
      <div className="sx-filters" role="search">
        <div className="field field-search">
          <label className="label" htmlFor="lib-q">
            Search
          </label>
          <div className={styles.searchBox}>
            <Icon name="search" size={18} className={styles.searchIcon} />
            <input ref={box} id="lib-q" className={`input ${styles.searchInput}`} type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" aria-describedby="lib-q-hint" />
          </div>
          <span className="hint" id="lib-q-hint">
            For example: dilution, circuits, MS-PS1-2. Press / to jump here.
          </span>
        </div>
        <div className="sx-filters-row">
          <div className="field">
            <label className="label" htmlFor="lib-kit">
              Kit
            </label>
            <select id="lib-kit" className="select" value={kit} onChange={(e) => setKit(e.target.value)}>
              <option value="">All kits</option>
              {kits.map((k) => (
                <option key={k.slug} value={k.slug}>
                  {k.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="lib-type">
              Type
            </label>
            <select id="lib-type" className="select" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">Everything</option>
              {types.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="lib-std">
              Standard
            </label>
            <select id="lib-std" className="select" value={standard} onChange={(e) => setStandard(e.target.value)}>
              <option value="">Any standard</option>
              {standards.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <fieldset className={styles.time}>
            <legend className="label">Time</legend>
            <div className="sx-chips">
              {TIME.map((t) => (
                <button key={t.id} type="button" className="sx-chip" aria-pressed={time === t.id} onClick={() => setTime(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      </div>

      <div className={styles.resultsHead}>
        <p role="status" aria-live="polite">
          <strong>{results.length}</strong> {results.length === 1 ? "result" : "results"}
          {lockedCount > 0 && <span className="hint"> · {lockedCount} need a kit you haven&apos;t activated</span>}
        </p>
        {filtering && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={clear}>
            <Icon name="x" size={14} /> Clear search and filters
          </button>
        )}
      </div>

      {results.length ? (
        <ul className={styles.list}>
          {results.map((i) => (
            <li key={i.id}>
              <LessonCard
                item={i}
                state={i.locked ? "locked" : "open"}
                action={
                  i.locked ? (
                    <Link href="/redeem" className="btn btn-sm" aria-label={`Activate the ${i.kitName} kit to open ${i.title}`}>
                      <Icon name="key" size={14} /> Activate kit
                    </Link>
                  ) : (
                    <Link href={i.href} className="btn btn-sm" aria-label={`Open ${i.title}`}>
                      Open <Icon name="arrow" size={14} />
                    </Link>
                  )
                }
              />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title="Nothing matches that."
          action={
            <button type="button" className="btn btn-sm btn-solid" onClick={clear}>
              Clear search and filters
            </button>
          }
        >
          Try fewer words, or a different kit or type.
        </EmptyState>
      )}
    </div>
  );
}
