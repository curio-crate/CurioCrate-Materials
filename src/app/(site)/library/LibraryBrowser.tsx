"use client";

import Link from "next/link";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/ui/Feedback";
import { Icon } from "@/components/ui/Icon";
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
export type LibraryKit = { slug: string; name: string; fullName: string; cap: string; grades: string; owned: boolean; soon: boolean; /** labs that need no kit: nothing to activate */ noKit?: boolean };

export function LibraryBrowser({ items, kits, initialQuery, initialKit }: { items: LibraryItem[]; kits: LibraryKit[]; initialQuery: string; initialKit: string }) {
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
      <div className={styles.bar} role="search">
        <div className={styles.searchBox}>
          <Icon name="search" size={18} className={styles.searchIcon} />
          <label className="sr-only" htmlFor="lib-q">
            Search lessons
          </label>
          <input ref={box} id="lib-q" className={styles.searchInput} type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" placeholder="Search lessons, labs, standards (e.g. luminol, MS-PS1-2)" />
          <kbd className={styles.kbd} aria-hidden="true">
            /
          </kbd>
        </div>
        <div className={styles.filters}>
          <div className={styles.kitChips} role="group" aria-label="Kit">
            <button type="button" className={styles.chip} aria-pressed={!kit} onClick={() => setKit("")}>
              All kits
            </button>
            {kits.map((k) => (
              <button key={k.slug} type="button" className={styles.chip} data-cap={k.cap} aria-pressed={kit === k.slug} onClick={() => setKit(kit === k.slug ? "" : k.slug)}>
                <span className="sx-dot" aria-hidden="true" /> {k.name}
              </button>
            ))}
          </div>
          <label className="sr-only" htmlFor="lib-type">
            Type
          </label>
          <select id="lib-type" className={styles.select} value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Every type</option>
            {types.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="lib-std">
            Standard
          </label>
          <select id="lib-std" className={styles.select} value={standard} onChange={(e) => setStandard(e.target.value)}>
            <option value="">Any standard</option>
            {standards.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="lib-time">
            Time
          </label>
          <select id="lib-time" className={styles.select} value={time} onChange={(e) => setTime(e.target.value)}>
            {TIME.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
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
        <div className={styles.groups}>
          {[...kits]
            .sort((a, b) => Number(b.owned) - Number(a.owned) || Number(a.soon) - Number(b.soon))
            .map((k) => {
              const mine = results.filter((i) => i.kitSlug === k.slug);
              if (!mine.length) return null;
              const locked = mine.filter((i) => i.locked).length;
              return (
                <section key={k.slug} className={styles.group} data-cap={k.cap} aria-labelledby={`kit-${k.slug}`}>
                  <header className={styles.groupHead}>
                    <span className={styles.groupMark} aria-hidden="true">
                      <Icon name="lab" size={20} />
                    </span>
                    <div className={styles.groupText}>
                      <h2 id={`kit-${k.slug}`}>{k.fullName}</h2>
                      <p>
                        {k.grades && `${k.grades} · `}
                        {mine.length} {mine.length === 1 ? "item" : "items"}
                        {locked && !k.owned ? ` · ${locked} locked` : ""}
                      </p>
                    </div>
                    {k.noKit ? null : k.owned ? (
                      <span className={styles.on}>
                        <Icon name="check" size={14} /> Active
                      </span>
                    ) : k.soon ? (
                      <span className={styles.soon}>Coming soon · preview</span>
                    ) : (
                      <Link href="/redeem" className="btn btn-sm btn-solid">
                        <Icon name="key" size={14} /> Activate the {k.name} kit
                      </Link>
                    )}
                  </header>
                  <ul className={styles.cards}>
                    {mine.map((i) => (
                      <li key={i.id}>
                        <Link href={i.href} className={styles.card} data-locked={i.locked || undefined}>
                          <span className={styles.cardTop}>
                            <span className={styles.typeIcon} data-type={i.type} aria-hidden="true">
                              <Icon name={i.type} size={18} />
                            </span>
                            <span className={styles.typeLabel}>
                              {i.typeLabel}
                              {i.minutes ? ` · ${i.minutes} min` : ""}
                            </span>
                            <Icon name={i.locked ? "lock" : "arrow"} size={15} className={styles.cardGo} />
                            {i.locked && <span className="sr-only">Locked</span>}
                          </span>
                          <strong className={styles.cardTitle}>{i.title}</strong>
                          <span className={styles.cardSummary}>{i.summary}</span>
                          {i.ngss.length > 0 && (
                            <span className={styles.ngss}>
                              {i.ngss.slice(0, 3).map((n) => (
                                <span key={n}>{n}</span>
                              ))}
                              {i.ngss.length > 3 && <span>+{i.ngss.length - 3}</span>}
                            </span>
                          )}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
        </div>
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
