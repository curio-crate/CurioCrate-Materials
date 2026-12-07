"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef } from "react";
import styles from "./teacher-lesson.module.css";

export function TeacherTabs({
  slug,
  current,
  tabs,
}: {
  slug: string;
  current: string;
  tabs: readonly { id: string; label: string; href: string }[];
}) {
  const navRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const active = nav.querySelector<HTMLElement>('a[aria-selected="true"]');
    if (!active) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const key = `cc-tl-tab:${slug}`;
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
      nav.dataset.ready = "init";
      nav.style.setProperty("--tab-x", `${prev.left}px`);
      nav.style.setProperty("--tab-w", `${prev.width}px`);
      void nav.offsetWidth;
    }

    nav.dataset.ready = "on";
    nav.style.setProperty("--tab-x", `${left}px`);
    nav.style.setProperty("--tab-w", `${width}px`);
  }, [slug, current, tabs]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const active = nav.querySelector<HTMLElement>('a[aria-selected="true"]');
      if (!active) return;
      nav.style.setProperty("--tab-x", `${active.offsetLeft}px`);
      nav.style.setProperty("--tab-w", `${active.offsetWidth}px`);
    });
    ro.observe(nav);
    return () => ro.disconnect();
  }, [current]);

  return (
    <nav ref={navRef} className={styles.tabs} role="tablist" aria-label="Lesson">
      {tabs.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          role="tab"
          aria-selected={current === t.id}
          className={styles.tab}
          scroll={false}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
