"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef } from "react";

export type Tab = { id: string; label: string; count?: number | string };

/**
 * Tabs for one page, each with its own address (?tab=…), so they work without JavaScript, can be linked to and
 * survive a reload. Rendered as a navigation list; the current tab carries aria-current and a spring-gliding underline.
 */
export function Tabs({ tabs, current, base, label }: { tabs: Tab[]; current: string; base: string; label: string }) {
  const listRef = useRef<HTMLUListElement>(null);

  useLayoutEffect(() => {
    const ul = listRef.current;
    if (!ul) return;
    const active = ul.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!active) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const key = `cc-tab:${base}`;
    const left = active.offsetLeft;
    const width = active.offsetWidth;

    let prev: { left: number; width: number } | null = null;
    try {
      const raw = sessionStorage.getItem(key);
      if (raw) prev = JSON.parse(raw) as { left: number; width: number };
      sessionStorage.setItem(key, JSON.stringify({ left, width }));
    } catch {
      // sessionStorage may be unavailable
    }

    if (!reduced && prev && (prev.left !== left || prev.width !== width)) {
      ul.dataset.ready = "init";
      ul.style.setProperty("--tab-x", `${prev.left}px`);
      ul.style.setProperty("--tab-w", `${prev.width}px`);
      void ul.offsetWidth;
    }

    ul.dataset.ready = "on";
    ul.style.setProperty("--tab-x", `${left}px`);
    ul.style.setProperty("--tab-w", `${width}px`);

    active.scrollIntoView({ inline: "nearest", block: "nearest", behavior: reduced ? "auto" : "smooth" });
  }, [base, current, tabs]);

  useEffect(() => {
    const ul = listRef.current;
    if (!ul || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const active = ul.querySelector<HTMLElement>('a[aria-current="page"]');
      if (!active) return;
      ul.style.setProperty("--tab-x", `${active.offsetLeft}px`);
      ul.style.setProperty("--tab-w", `${active.offsetWidth}px`);
    });
    ro.observe(ul);
    return () => ro.disconnect();
  }, [current]);

  return (
    <nav className="sx-tabs" aria-label={label}>
      <ul ref={listRef}>
        {tabs.map((t, i) => (
          <li key={t.id}>
            <Link href={i === 0 ? base : `${base}?tab=${t.id}`} aria-current={current === t.id ? "page" : undefined} scroll={false}>
              {t.label}
              {t.count !== undefined && <span className="sx-tab-count">{t.count}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
