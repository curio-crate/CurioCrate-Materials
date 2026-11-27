"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { CHIPS } from "@/lib/curie-teacher/chips";
import { TeacherCurie } from "./TeacherCurie";
import styles from "./curie-panel.module.css";

const lastClass = () => document.cookie.match(/(?:^|; )cc_last_class=([^;]+)/)?.[1] ?? null;

/** Curie's mark: a small flask with a spark, drawn in SVG (no emoji). */
function Mark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M12 4h8M13.5 4v8.2L7.6 23.4A3 3 0 0 0 10.3 28h11.4a3 3 0 0 0 2.7-4.6L18.5 12.2V4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10.2 21h11.6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity=".55" />
      <path d="M25 3.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" fill="currentColor" />
    </svg>
  );
}

/**
 * Curie, the teaching assistant: a round button in the bottom-right corner. It opens a small chat card anchored to the
 * corner (a sheet on phones), never the whole screen. "/" opens it from anywhere when you're not typing; Esc closes.
 * It knows the page and the class you're looking at, and its starter questions change with them.
 */
export function CuriePanel() {
  const path = usePathname() ?? "/";
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(false);
  const [classId, setClassId] = useState<string | null>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  // Rendered into the site's top-level element, not where it's placed in the page: a page-transition transform on an
  // ancestor would otherwise make "position: fixed" scroll with the page. Only after hydration (no server markup).
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const card = useRef<HTMLDivElement>(null);

  const classFromPage = () => params.get("class") ?? path.match(/^\/classes\/([0-9a-f-]{36})/)?.[1] ?? lastClass();
  const show = () => {
    setClassId(classFromPage());
    setOpen(true);
    setSeen(true);
  };
  const hide = () => {
    setOpen(false);
    launcher.current?.focus();
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
      if (e.key === "/" && !typing && !open && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        show();
      } else if (e.key === "Escape" && open) hide();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- show/hide read the latest state when called
  }, [open, params, path]);

  useEffect(() => {
    if (open) card.current?.querySelector("textarea")?.focus();
  }, [open]);

  if (path.startsWith("/curie") || !mounted) return null;
  const chips = path.startsWith("/lessons") ? CHIPS.lesson : path.startsWith("/order") ? CHIPS.orders : path.startsWith("/classes") ? CHIPS.teach : CHIPS.general;
  const page = path.startsWith("/lessons/") ? `lesson ${path.slice(9)}` : path.slice(1) || "home";

  return createPortal(
    <div className={styles.dock}>
      {open && (
        <div ref={card} id="curie-card" className={styles.card} role="dialog" aria-label="Curie, your teaching assistant" aria-modal="false">
          <div className={styles.head}>
            <span className={styles.avatar}>
              <Mark size={22} />
            </span>
            <span className={styles.who}>
              <strong>Curie</strong>
              <span>Your teaching assistant</span>
            </span>
            <Link href="/curie/teaching" className={styles.headLink}>
              My teaching
            </Link>
            <button type="button" className={styles.close} onClick={hide} aria-label="Close Curie">
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <div className={styles.body}>
            <TeacherCurie chips={chips} classId={classId} page={page} compact />
          </div>
        </div>
      )}
      <button
        ref={launcher}
        type="button"
        className={styles.launcher}
        data-open={open || undefined}
        aria-expanded={open}
        aria-controls="curie-card"
        aria-keyshortcuts="/"
        aria-label={open ? "Close Curie" : "Ask Curie, your teaching assistant (press /)"}
        onClick={() => (open ? hide() : show())}
      >
        {open ? (
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : (
          <Mark />
        )}
        {!open && !seen && path === "/dashboard" && <span className={styles.hint}>Ask Curie</span>}
      </button>
    </div>,
    document.querySelector(".site") ?? document.body,
  );
}
