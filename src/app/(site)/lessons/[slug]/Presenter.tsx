"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./teacher-lesson.module.css";

export type Slide = { kind: "title" | "step" | "ask" | "safety"; heading: string; text: string; n?: number };

/**
 * Present: the lesson full screen for the projector, one slide at a time. Arrow keys, space or a click move on;
 * Esc closes. Slides come from the lesson itself (its steps, questions and safety box), never written here.
 */
export function Presenter({ slides, title }: { slides: Slide[]; title: string }) {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    opener.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    box.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") setI((x) => Math.min(slides.length - 1, x + 1));
      else if (e.key === "ArrowLeft" || e.key === "PageUp") setI((x) => Math.max(0, x - 1));
      else return;
      e.preventDefault();
    };
    const fs = () => !document.fullscreenElement && setOpen(false);
    document.addEventListener("keydown", key);
    document.addEventListener("fullscreenchange", fs);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("fullscreenchange", fs);
    };
  }, [open, slides.length, close]);

  const s = slides[i];
  return (
    <>
      <button
        ref={opener}
        type="button"
        className="btn btn-solid"
        onClick={() => {
          setI(0);
          setOpen(true);
          void document.documentElement.requestFullscreen?.().catch(() => {});
        }}
      >
        Present
      </button>
      {open && s && (
        <div ref={box} className={styles.present} role="dialog" aria-modal="true" aria-label={`Presenting ${title}`} tabIndex={-1} onClick={() => setI((x) => Math.min(slides.length - 1, x + 1))}>
          <div className={styles.slide} data-kind={s.kind} aria-live="polite">
            {s.kind === "step" && <p className={styles.slideKicker}>Step {s.n}</p>}
            {s.kind === "ask" && <p className={styles.slideKicker}>Ask the class</p>}
            {s.kind === "safety" && <p className={styles.slideKicker}>Safety</p>}
            <h2 className={styles.slideHeading}>{s.heading}</h2>
            {s.text && <p className={styles.slideText}>{s.text}</p>}
          </div>
          <div className={styles.presentBar} onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => setI((x) => Math.max(0, x - 1))} disabled={i === 0}>
              ← Back
            </button>
            <span>
              {i + 1} / {slides.length}
            </span>
            <button type="button" onClick={() => setI((x) => Math.min(slides.length - 1, x + 1))} disabled={i === slides.length - 1}>
              Next →
            </button>
            <button type="button" onClick={close}>
              Close (Esc)
            </button>
          </div>
        </div>
      )}
    </>
  );
}
