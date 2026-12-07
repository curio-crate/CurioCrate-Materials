"use client";

import { useEffect } from "react";

/**
 * Focuses `#<inputId>` when the user presses `/` outside form fields, and shows a subtle desktop `/` keycap hint.
 */
export function SearchShortcut({ inputId, className }: { inputId: string; className?: string }) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable) return;
      }
      const input = document.getElementById(inputId) as HTMLInputElement | null;
      if (!input) return;
      e.preventDefault();
      input.focus();
      input.select();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inputId]);

  return (
    <kbd className={className} aria-hidden="true">
      /
    </kbd>
  );
}
