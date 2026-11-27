"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CHIPS } from "@/lib/curie-teacher/chips";
import { TeacherCurie } from "./TeacherCurie";
import styles from "./curie-panel.module.css";

const lastClass = () => document.cookie.match(/(?:^|; )cc_last_class=([^;]+)/)?.[1] ?? null;

/**
 * Curie on any teacher page: press "/" (when not typing) or the Curie button. It knows the page and the class the
 * teacher is looking at, and its starter prompts change with them.
 */
export function CuriePanel() {
  const path = usePathname() ?? "/";
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [classId, setClassId] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
      if (e.key === "/" && !typing && !open && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setClassId(params.get("class") ?? lastClass());
        setOpen(true);
      } else if (e.key === "Escape" && open) {
        setOpen(false);
        opener.current?.focus();
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open, params]);

  useEffect(() => {
    if (open) panel.current?.querySelector("textarea")?.focus();
  }, [open]);

  if (path.startsWith("/curie")) return null;
  const chips = path.startsWith("/lessons") ? CHIPS.lesson : path.startsWith("/orders") ? CHIPS.orders : path.startsWith("/teach") ? CHIPS.teach : CHIPS.general;
  const page = path.startsWith("/lessons/") ? `lesson ${path.slice(9)}` : path.slice(1) || "home";

  return (
    <>
      <button
        ref={opener}
        type="button"
        className={styles.fab}
        aria-expanded={open}
        aria-keyshortcuts="/"
        onClick={() => {
          setClassId(params.get("class") ?? lastClass());
          setOpen((o) => !o);
        }}
      >
        Curie <kbd className={styles.kbd}>/</kbd>
      </button>
      {open && (
        <div ref={panel} className={styles.panel} role="dialog" aria-label="Curie" aria-modal="false">
          <div className={styles.head}>
            <strong>Curie</strong>
            <button
              type="button"
              className={styles.close}
              onClick={() => {
                setOpen(false);
                opener.current?.focus();
              }}
            >
              Close
            </button>
          </div>
          <TeacherCurie chips={chips} classId={classId} page={page} compact />
        </div>
      )}
    </>
  );
}
