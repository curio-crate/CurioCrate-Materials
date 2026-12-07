"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";

type Toast = { id: number; text: string; undo?: () => void; duration: number; leaving?: boolean };
type TimerEntry = { timer: ReturnType<typeof setTimeout>; remaining: number; startedAt: number };
const Ctx = createContext<(text: string, undo?: () => void) => void>(() => {});

/** `const toast = useToast(); toast("Assigned to Period 3", undoFn)`: a short confirmation, with Undo where possible. */
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const next = useRef(1);
  const timers = useRef<Map<number, TimerEntry>>(new Map());
  const leaveTimers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const clearItemTimers = useCallback((id: number) => {
    const entry = timers.current.get(id);
    if (entry) {
      clearTimeout(entry.timer);
      timers.current.delete(id);
    }
    const lt = leaveTimers.current.get(id);
    if (lt) {
      clearTimeout(lt);
      leaveTimers.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: number) => {
      clearItemTimers(id);
      const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced) {
        setItems((list) => list.filter((t) => t.id !== id));
        return;
      }
      setItems((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
      const lt = setTimeout(() => {
        leaveTimers.current.delete(id);
        setItems((list) => list.filter((t) => t.id !== id));
      }, 170);
      leaveTimers.current.set(id, lt);
    },
    [clearItemTimers],
  );

  const startTimer = useCallback(
    (id: number, ms: number) => {
      const existing = timers.current.get(id);
      if (existing) clearTimeout(existing.timer);
      const timer = setTimeout(() => dismiss(id), ms);
      timers.current.set(id, { timer, remaining: ms, startedAt: Date.now() });
    },
    [dismiss],
  );

  const pauseTimer = useCallback((id: number) => {
    const entry = timers.current.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    const elapsed = Date.now() - entry.startedAt;
    entry.remaining = Math.max(400, entry.remaining - elapsed);
  }, []);

  const resumeTimer = useCallback(
    (id: number) => {
      const entry = timers.current.get(id);
      if (!entry) return;
      startTimer(id, entry.remaining);
    },
    [startTimer],
  );

  useEffect(() => {
    const tMap = timers.current;
    const lMap = leaveTimers.current;
    return () => {
      for (const e of tMap.values()) clearTimeout(e.timer);
      for (const t of lMap.values()) clearTimeout(t);
      tMap.clear();
      lMap.clear();
    };
  }, []);

  const push = useCallback(
    (text: string, undo?: () => void) => {
      const id = next.current++;
      const duration = undo ? 7000 : 4000;
      setItems((list) => {
        const dropped = list.slice(0, Math.max(0, list.length - 2));
        for (const d of dropped) clearItemTimers(d.id);
        return [...list.slice(-2), { id, text, undo, duration }];
      });
      startTimer(id, duration);
    },
    [clearItemTimers, startTimer],
  );

  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="sx-toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div
            key={t.id}
            className="sx-toast"
            data-leaving={t.leaving ? "true" : undefined}
            onPointerEnter={() => pauseTimer(t.id)}
            onPointerLeave={() => resumeTimer(t.id)}
            onFocus={() => pauseTimer(t.id)}
            onBlur={() => resumeTimer(t.id)}
          >
            <Icon name="check" size={16} />
            <span>{t.text}</span>
            {t.undo && (
              <button
                type="button"
                className="sx-toast-undo"
                onClick={() => {
                  t.undo?.();
                  dismiss(t.id);
                }}
              >
                Undo
              </button>
            )}
            <button type="button" className="sx-toast-x" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
              <Icon name="x" size={14} />
            </button>
            {t.undo && <span className="sx-toast-bar" style={{ animationDuration: `${t.duration}ms` }} aria-hidden="true" />}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
