"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./teacher-lesson.module.css";

export type Slide = { kind: "title" | "step" | "ask" | "safety"; heading: string; text: string; n?: number };

/**
 * Present: the lesson full screen for the projector, one slide at a time. Arrow keys, space or a click move on;
 * Home/End jump to start/end, F toggles fullscreen, B toggles blackout, Esc closes.
 */
export function Presenter({ slides, title }: { slides: Slide[]; title: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ i: number; dir: 1 | -1 }>({ i: 0, dir: 1 });
  const [blackout, setBlackout] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const fsByKeyRef = useRef(false);

  const go = useCallback(
    (next: number) => {
      setPos((p) => {
        const clamped = Math.max(0, Math.min(slides.length - 1, next));
        if (clamped === p.i) return p;
        return { i: clamped, dir: clamped > p.i ? 1 : -1 };
      });
    },
    [slides.length],
  );

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      fsByKeyRef.current = true;
      void document.exitFullscreen().catch(() => {
        fsByKeyRef.current = false;
      });
    } else {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setBlackout(false);
    setQuiet(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    opener.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    box.current?.focus();

    let quietTimer: ReturnType<typeof setTimeout> | null = null;
    const armQuiet = () => {
      if (quietTimer) clearTimeout(quietTimer);
      quietTimer = setTimeout(() => setQuiet(true), 3000);
    };
    const wake = () => {
      setQuiet(false);
      armQuiet();
    };
    armQuiet();

    const key = (e: KeyboardEvent) => {
      wake();
      if (e.key === "Escape") {
        close();
      } else if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") {
        setPos((p) => (p.i < slides.length - 1 ? { i: p.i + 1, dir: 1 } : p));
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        setPos((p) => (p.i > 0 ? { i: p.i - 1, dir: -1 } : p));
      } else if (e.key === "Home") {
        go(0);
      } else if (e.key === "End") {
        go(slides.length - 1);
      } else if ((e.key === "f" || e.key === "F") && !e.metaKey && !e.ctrlKey && !e.altKey) {
        toggleFullscreen();
      } else if ((e.key === "b" || e.key === "B") && !e.metaKey && !e.ctrlKey && !e.altKey) {
        setBlackout((b) => !b);
      } else {
        return;
      }
      e.preventDefault();
    };

    const fs = () => {
      if (!document.fullscreenElement) {
        if (fsByKeyRef.current) {
          fsByKeyRef.current = false;
          return;
        }
        setOpen(false);
        setBlackout(false);
        setQuiet(false);
        opener.current?.focus();
      }
    };

    document.addEventListener("keydown", key);
    document.addEventListener("pointermove", wake, { passive: true });
    document.addEventListener("fullscreenchange", fs);
    return () => {
      if (quietTimer) clearTimeout(quietTimer);
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointermove", wake);
      document.removeEventListener("fullscreenchange", fs);
    };
  }, [open, slides.length, close, go, toggleFullscreen]);

  const s = slides[pos.i];
  const progress = slides.length > 0 ? (pos.i + 1) / slides.length : 1;

  return (
    <>
      <button
        ref={opener}
        type="button"
        className="btn btn-solid"
        onClick={() => {
          setPos({ i: 0, dir: 1 });
          setBlackout(false);
          setQuiet(false);
          setOpen(true);
          void document.documentElement.requestFullscreen?.().catch(() => {});
        }}
      >
        Present
      </button>
      {open && s && (
        <div
          ref={box}
          className={styles.present}
          role="dialog"
          aria-modal="true"
          aria-label={`Presenting ${title}`}
          tabIndex={-1}
          onClick={() => {
            if (blackout) setBlackout(false);
            else go(pos.i + 1);
          }}
        >
          <div className={styles.presentProgress} aria-hidden="true">
            <span style={{ transform: `scaleX(${progress})` }} />
          </div>
          <div
            key={pos.i}
            className={styles.slide}
            data-kind={s.kind}
            data-dir={pos.dir > 0 ? "next" : "prev"}
            aria-live="polite"
          >
            {s.kind === "step" && <p className={styles.slideKicker}>Step {s.n}</p>}
            {s.kind === "ask" && <p className={styles.slideKicker}>Ask the class</p>}
            {s.kind === "safety" && <p className={styles.slideKicker}>Safety</p>}
            <h2 className={styles.slideHeading}>{s.heading}</h2>
            {s.text && <p className={styles.slideText}>{s.text}</p>}
          </div>
          {blackout && (
            <div className={styles.presentBlackout} role="status" aria-live="polite">
              <span>Blackout · press B to resume</span>
            </div>
          )}
          <div
            className={styles.presentBar}
            data-quiet={quiet || undefined}
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" onClick={() => go(pos.i - 1)} disabled={pos.i === 0}>
              ← Back
            </button>
            {slides.length <= 16 ? (
              <div className={styles.presentDots} role="group" aria-label="Slide navigation">
                {slides.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={styles.presentDot}
                    aria-label={`Slide ${idx + 1} of ${slides.length}`}
                    aria-current={idx === pos.i ? "true" : undefined}
                    onClick={() => go(idx)}
                  />
                ))}
              </div>
            ) : null}
            <span className={styles.presentCount}>
              {pos.i + 1} / {slides.length}
            </span>
            <button type="button" onClick={() => go(pos.i + 1)} disabled={pos.i === slides.length - 1}>
              Next →
            </button>
            <button
              type="button"
              onClick={() => setBlackout((b) => !b)}
              aria-pressed={blackout}
              title="Blackout screen (B)"
            >
              {blackout ? "Resume (B)" : "Blackout (B)"}
            </button>
            <button type="button" onClick={toggleFullscreen} title="Toggle fullscreen (F)">
              Fullscreen (F)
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
