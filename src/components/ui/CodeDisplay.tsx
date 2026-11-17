"use client";

import { useState } from "react";
import { Icon } from "./Icon";

/**
 * A class or kit code on a tear-off ticket, with a Copy button that confirms. `size="hero"` is for projecting.
 * `copyValue` copies something other than the code itself (e.g. the join link).
 */
export function CodeDisplay({ code, size = "md", label = "Copy code", copyValue, testId = "join-code" }: { code: string; size?: "md" | "lg" | "hero"; label?: string; copyValue?: string; testId?: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className={`sx-code sx-code-${size}`}>
      <code className="sx-ticket" data-testid={testId}>
        <span className="sr-only">Code: </span>
        {code}
      </code>
      <button
        type="button"
        className={`btn ${size === "md" ? "btn-sm" : ""}`}
        onClick={async () => {
          await navigator.clipboard?.writeText(copyValue ?? code).catch(() => {});
          setDone(true);
          setTimeout(() => setDone(false), 1800);
        }}
      >
        {done ? (
          <>
            <Icon name="check" size={15} /> Copied
          </>
        ) : (
          label
        )}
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
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await navigator.clipboard?.writeText(value).catch(() => {});
        setDone(true);
        setTimeout(() => setDone(false), 1800);
      }}
    >
      {done ? (
        <>
          <Icon name="check" size={15} /> Copied
        </>
      ) : (
        label
      )}
      <span className="sr-only" role="status">
        {done ? "Copied" : ""}
      </span>
    </button>
  );
}
