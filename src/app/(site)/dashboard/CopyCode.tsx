"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import styles from "./dashboard.module.css";

/** A code on a tear-off ticket with a copy button. "Copied" springs in and reverts after 1.8s. */
export function CopyCode({ code, label = "Copy" }: { code: string; label?: string }) {
  const [done, setDone] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  async function handleCopy() {
    await navigator.clipboard?.writeText(code).catch(() => {});
    setDone(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setDone(false), 1800);
  }

  return (
    <div className={styles.copy} data-copied={done || undefined}>
      <code
        className={`sx-ticket ${styles.code}`}
        data-testid="join-code"
        data-copied={done || undefined}
        title="Click to copy"
        onClick={handleCopy}
      >
        {code}
      </code>
      <button type="button" className="btn btn-sm" onClick={handleCopy} aria-label={done ? "Copied" : label}>
        <span className={styles.copySwap} data-copied={done || undefined}>
          <span className={styles.copyIdle}>{label}</span>
          <span className={styles.copyDone} aria-hidden="true">
            <Icon name="check" size={14} className={styles.copyCheck} /> Copied
          </span>
        </span>
      </button>
      <span className="sr-only" role="status">
        {done ? `${code} copied` : ""}
      </span>
    </div>
  );
}
