"use client";

import { useSyncExternalStore } from "react";
import styles from "./teacher-lesson.module.css";

const EMPTY = "{}";
const listeners = new Set<() => void>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

function getSnapshot(key: string) {
  try {
    return sessionStorage.getItem(key) ?? EMPTY;
  } catch {
    return EMPTY;
  }
}

function parseMap(raw: string): Record<string, boolean> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

/** Interactive materials checklist persisted in sessionStorage per lesson slug. */
export function PrepChecklist({ slug, items }: { slug: string; items: string[] }) {
  const key = `cc-prep:${slug}`;
  const raw = useSyncExternalStore(subscribe, () => getSnapshot(key), () => EMPTY);
  const checked = parseMap(raw);
  const readyCount = items.filter((m) => Boolean(checked[m])).length;

  function toggle(item: string) {
    const next = { ...parseMap(getSnapshot(key)) };
    if (next[item]) delete next[item];
    else next[item] = true;
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
    } catch {
      // sessionStorage may be unavailable
    }
    listeners.forEach((l) => l());
  }

  return (
    <>
      <h3 className={styles.h3}>
        You&apos;ll need{" "}
        <span className={styles.prepBadge} data-ready={readyCount === items.length ? "true" : undefined}>
          {readyCount} of {items.length} ready
        </span>
      </h3>
      <ul className={styles.check}>
        {items.map((m) => {
          const isChecked = Boolean(checked[m]);
          return (
            <li key={m} data-checked={isChecked ? "true" : undefined}>
              <label>
                <input type="checkbox" checked={isChecked} onChange={() => toggle(m)} />
                <span>{m}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </>
  );
}
