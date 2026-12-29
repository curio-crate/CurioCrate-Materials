"use client";

import Link from "next/link";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/ui/Feedback";
import { Icon } from "@/components/ui/Icon";
import { groupItems, matches, unitMatches, type LibraryItem, type Unit } from "./group";
import styles from "./library.module.css";

const TIME = [
  { id: "", label: "Any length" },
  { id: "20", label: "20 min or less" },
  { id: "45", label: "45 min or less" },
];

/**
 * Search and filters that answer instantly. Every filter is a plain select or button group (no hidden gestures),
 * the result count is always shown and announced, and "Clear" brings everything back in one click.
 * "/" focuses the search box from anywhere on the page.
 * Kits fold: the first one starts open, and while searching or filtering every kit with a match is open.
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
  const grouped = useMemo(() => kits.map((k) => ({ kit: k, ...groupItems(items.filter((i) => i.kitSlug === k.slug)) })), [items, kits]);
  const sections = useMemo(() => {
    const f = { words: query.split(/\s+/).filter(Boolean), type, standard, time };
    return grouped
      .filter((g) => !kit || g.kit.slug === kit)
      .map((g) => ({ kit: g.kit, units: g.units.filter((u) => unitMatches(u, f)).sort((a, b) => Number(a.main.locked) - Number(b.main.locked)), wide: g.wide.filter((i) => matches(i, f)) }))
      .filter((g) => g.units.length || g.wide.length)
      .sort((a, b) => Number(b.kit.owned) - Number(a.kit.owned) || Number(a.kit.soon) - Number(b.kit.soon));
  }, [grouped, query, kit, type, standard, time]);
  const filtering = !!(q || kit || type || standard || time);
  const shown = sections.flatMap((s) => [...s.units.map((u) => u.main), ...s.wide]);
  const lockedCount = shown.filter((i) => i.locked).length;
  // What the teacher folded or unfolded, remembered per search so a new search never hides its results.
  const [folds, setFolds] = useState<Record<string, boolean>>({});
  const view = [query, kit, type, standard, time].join("|");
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
          <strong>{shown.length}</strong> {shown.length === 1 ? "result" : "results"}
          {lockedCount > 0 && <span className="hint"> · {lockedCount} need a kit you haven&apos;t activated</span>}
        </p>
        {filtering && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={clear}>
            <Icon name="x" size={14} /> Clear search and filters
          </button>
        )}
      </div>

      {sections.length ? (
        <div className={styles.groups}>
          {sections.map(({ kit: k, units, wide }, idx) => {
            const key = `${view}|${k.slug}`;
            const open = folds[key] ?? (filtering || idx === 0);
            const locked = [...units.map((u) => u.main), ...wide].filter((i) => i.locked).length;
            return (
              <section key={k.slug} className={styles.group} data-cap={k.cap} aria-labelledby={`kit-${k.slug}`}>
                <header className={styles.groupHead}>
                  <span className={styles.groupMark} aria-hidden="true">
                    <Icon name="lab" size={20} />
                  </span>
                  <div className={styles.groupText}>
                    <h2 id={`kit-${k.slug}`}>
                      <button type="button" className={styles.fold} aria-expanded={open} aria-controls={`items-${k.slug}`} onClick={() => setFolds((f) => ({ ...f, [key]: !open }))}>
                        {k.fullName}
                      </button>
                    </h2>
                    <p>
                      {[k.grades, ...counts(units)].filter(Boolean).join(" · ")}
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
                    <Link href="/redeem" className={`btn btn-sm btn-solid ${styles.above}`}>
                      <Icon name="key" size={14} /> Activate the {k.name} kit
                    </Link>
                  )}
                  <Icon name="chevron" size={18} className={styles.foldMark} />
                </header>
                <div id={`items-${k.slug}`} className={styles.groupBody} hidden={!open}>
                  {wide.length > 0 && (
                    <div className={styles.wide}>
                      <span className={styles.wideLabel}>For the whole kit</span>
                      <PartLinks items={wide} />
                    </div>
                  )}
                  {units.length > 0 && (
                    <ul className={styles.cards}>
                      {units.map((u) => (
                        <UnitCard key={u.main.id} unit={u} />
                      ))}
                    </ul>
                  )}
                </div>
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

/** "7 lessons", "1 online lab": what a kit holds, counting lessons that sit on a lab's card too. */
function counts(units: Unit[]) {
  const all = units.flatMap((u) => [u.main, ...u.parts]);
  const say = (n: number, one: string) => (n ? [`${n} ${one}${n === 1 ? "" : "s"}`] : []);
  return [...say(all.filter((i) => i.type === "instructions" || i.type === "interactive").length, "lesson"), ...say(all.filter((i) => i.type === "lab").length, "online lab")];
}

/** A lesson or lab with everything that goes with it. The title's link covers the card; the materials sit above it. */
function UnitCard({ unit: { main: i, parts } }: { unit: Unit }) {
  const supplies = i.supplies;
  return (
    <li>
      <article className={styles.card} data-locked={i.locked || undefined}>
        <span className={styles.cardTop}>
          <span className={styles.typeIcon} data-type={i.type} aria-hidden="true">
            <Icon name={i.type} size={18} />
          </span>
          <span className={styles.typeLabel}>
            {i.typeLabel}
            {i.number ? ` ${i.number}` : ""}
            {i.minutes ? ` · ${i.minutes} min` : ""}
          </span>
          <Icon name={i.locked ? "lock" : "arrow"} size={15} className={styles.cardGo} />
        </span>
        <h3 className={styles.cardTitle}>
          <Link href={i.href}>
            {i.title}
            {i.locked && <span className="sr-only"> (locked)</span>}
          </Link>
        </h3>
        <span className={styles.cardSummary}>{i.summary}</span>
        {i.ngss.length > 0 && (
          <span className={styles.ngss}>
            {i.ngss.slice(0, 3).map((n) => (
              <span key={n}>{n}</span>
            ))}
            {i.ngss.length > 3 && <span>+{i.ngss.length - 3}</span>}
          </span>
        )}
        {(parts.length > 0 || supplies) && (
          <div className={styles.materials}>
            <PartLinks items={parts} />
            {supplies && (
              <details className={styles.supplies}>
                <summary>
                  What you need<span className="sr-only"> for {i.title}</span>
                </summary>
                <ul>
                  {supplies.kit.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
                {supplies.school && (
                  <>
                    <p>From your school</p>
                    <ul>
                      {supplies.school.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </>
                )}
              </details>
            )}
          </div>
        )}
      </article>
    </li>
  );
}

function PartLinks({ items }: { items: LibraryItem[] }) {
  if (!items.length) return null;
  return (
    <ul className={styles.parts}>
      {items.map((p) => (
        <li key={p.id}>
          <Link href={p.href} className={styles.part} data-locked={p.locked || undefined}>
            <Icon name={p.locked ? "lock" : p.type} size={15} />
            <span>
              <span className="sr-only">{p.typeLabel}: </span>
              {p.title}
              {p.locked && <span className="sr-only"> (locked)</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
