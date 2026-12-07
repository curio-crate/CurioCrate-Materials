"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

/**
 * A class or kit code on a tear-off ticket, with a Copy button that confirms. `size="hero"` is for projecting.
 * `copyValue` copies something other than the code itself (e.g. the join link).
 */
export function CodeDisplay({ code, size = "md", label = "Copy code", copyValue, testId = "join-code" }: { code: string; size?: "md" | "lg" | "hero"; label?: string; copyValue?: string; testId?: string }) {
  const [done, setDone] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  async function copy() {
    await navigator.clipboard?.writeText(copyValue ?? code).catch(() => {});
    setDone(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setDone(false), 1800);
  }

  return (
    <span className={`sx-code sx-code-${size}`} data-copied={done || undefined}>
      <code className="sx-ticket" data-testid={testId} title="Click to copy" onClick={copy}>
        <span className="sr-only">Code: </span>
        {code}
      </code>
      <button type="button" className={`btn ${size === "md" ? "btn-sm" : ""}`} onClick={copy} aria-label={done ? "Copied" : label}>
        <span className="sx-copy-swap" data-copied={done || undefined}>
          <span className="sx-copy-idle">{label}</span>
          <span className="sx-copy-done" aria-hidden="true">
            <Icon name="check" size={15} /> Copied
          </span>
        </span>
      </button>
      <span className="sr-only" role="status">
        {done ? "Copied" : ""}
      </span>
    </span>
  );
}

/** Copies any text (a link, usually) and confirms. Hidden until JavaScript is running, since it can't work without it. */
export function CopyButton({ value, label, className = "btn btn-sm" }: { value: string; label: string; className?: string }) {
  const [done, setDone] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  async function copy() {
    await navigator.clipboard?.writeText(value).catch(() => {});
    setDone(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setDone(false), 1800);
  }

  return (
    <button type="button" className={className} data-copied={done || undefined} onClick={copy} aria-label={done ? "Copied" : label}>
      <span className="sx-copy-swap" data-copied={done || undefined}>
        <span className="sx-copy-idle">{label}</span>
        <span className="sx-copy-done" aria-hidden="true">
          <Icon name="check" size={15} /> Copied
        </span>
      </span>
      <span className="sr-only" role="status">
        {done ? "Copied" : ""}
      </span>
    </button>
  );
}
