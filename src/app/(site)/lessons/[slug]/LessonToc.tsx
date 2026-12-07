"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import styles from "./lesson-page.module.css";

export type TocItem = { id: string; label: string; icon?: string };

/**
 * "On this page" with a position marker: the section nearest the top of the screen is highlighted, and the marker
 * slides to it. Uses data-active (not aria-current) so it never collides with the video transcript's current cue.
 */
export function LessonToc({ items }: { items: TocItem[] }) {
  const [active, setActive] = useState(items[0]?.id);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const els = items.map((i) => document.getElementById(i.id)).filter((el): el is HTMLElement => !!el);
    if (!els.length) return;

    const pickFromScroll = () => {
      const doc = document.documentElement;
      const maxScroll = doc.scrollHeight - window.innerHeight;
      doc.style.setProperty("--read-p", maxScroll > 0 ? String(Math.min(1, Math.max(0, window.scrollY / maxScroll))) : "0");
      if (window.innerHeight + window.scrollY >= doc.scrollHeight - 24) {
        setActive(els[els.length - 1].id);
        return;
      }
      const threshold = window.innerHeight * 0.35;
      let current = els[0];
      for (let idx = els.length - 1; idx >= 0; idx--) {
        if (els[idx].getBoundingClientRect().top <= threshold) {
          current = els[idx];
          break;
        }
      }
      setActive(current.id);
    };

    const io = new IntersectionObserver(
      (entries) => {
        if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 24) {
          setActive(els[els.length - 1].id);
          return;
        }
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "0px 0px -65% 0px" },
    );

    els.forEach((el) => io.observe(el));
    window.addEventListener("scroll", pickFromScroll, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", pickFromScroll);
      document.documentElement.style.removeProperty("--read-p");
    };
  }, [items]);

  useLayoutEffect(() => {
    const ul = listRef.current;
    if (!ul) return;
    const link = ul.querySelector<HTMLElement>("a[data-active]") ?? ul.querySelector<HTMLElement>("a");
    if (!link) return;
    ul.style.setProperty("--toc-y", `${link.offsetTop}px`);
    ul.style.setProperty("--toc-h", `${link.offsetHeight}px`);
  }, [active, items]);

  useEffect(() => {
    const ul = listRef.current;
    if (!ul || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const link = ul.querySelector<HTMLElement>("a[data-active]") ?? ul.querySelector<HTMLElement>("a");
      if (!link) return;
      ul.style.setProperty("--toc-y", `${link.offsetTop}px`);
      ul.style.setProperty("--toc-h", `${link.offsetHeight}px`);
    });
    ro.observe(ul);
    return () => ro.disconnect();
  }, []);

  if (!items.length) return null;

  return (
    <nav className={styles.tocBlock} aria-labelledby="toc-h">
      <h2 id="toc-h" className={styles.asideTitle}>
        On this page
      </h2>
      <ul ref={listRef} className={styles.toc}>
        {items.map((i) => (
          <li key={i.id}>
            <a href={`#${i.id}`} data-active={i.id === active || undefined} onClick={() => setActive(i.id)}>
              {i.icon && <Icon name={i.icon} size={14} />} <span>{i.label}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
