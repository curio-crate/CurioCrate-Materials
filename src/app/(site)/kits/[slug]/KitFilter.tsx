"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./kit.module.css";

/**
 * Filter chips over a kit's material groups. The groups are rendered on the server inside this wrapper; choosing a
 * chip hides the others with CSS (data-filter), and the ContentRows that stay replay `.sx-item-in` staggered by `--i`.
 * Without JavaScript everything simply shows.
 */
export function KitFilter({ groups, children }: { groups: { id: string; title: string; count: number }[]; children: ReactNode }) {
  const [filter, setFilter] = useState("all");
  const groupsRef = useRef<HTMLDivElement>(null);
  const prevFilterRef = useRef(filter);
  const total = groups.reduce((n, g) => n + g.count, 0);
  const chips = [{ id: "all", title: "Everything", count: total }, ...groups];

  useEffect(() => {
    if (prevFilterRef.current === filter) return;
    prevFilterRef.current = filter;
    const root = groupsRef.current;
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const rows = Array.from(root.querySelectorAll<HTMLElement>("[data-group] > ul > li")).filter(
      (li) => filter === "all" || li.closest("[data-group]")?.getAttribute("data-group") === filter,
    );
    for (const li of rows) {
      li.classList.remove("sx-item-in");
    }
    void root.offsetWidth;
    rows.forEach((li, idx) => {
      li.style.setProperty("--i", String(idx));
      li.classList.add("sx-item-in");
    });
  }, [filter]);

  return (
    <>
      {groups.length > 1 && (
        <div className={styles.toolbar} role="group" aria-label="Show">
          <ul className="sx-chips">
            {chips.map((c) => (
              <li key={c.id}>
                <button type="button" className="sx-chip" aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}>
                  {c.title} <span className="sx-chip-count">{c.count}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div ref={groupsRef} className={styles.groups} data-filter={filter}>
        {children}
      </div>
    </>
  );
}
