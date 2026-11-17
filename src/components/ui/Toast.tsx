"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";

type Toast = { id: number; text: string; undo?: () => void };
const Ctx = createContext<(text: string, undo?: () => void) => void>(() => {});

/** `const toast = useToast(); toast("Assigned to Period 3", undoFn)`: a short confirmation, with Undo where possible. */
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const next = useRef(1);
  const dismiss = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), []);
  const push = useCallback(
    (text: string, undo?: () => void) => {
      const id = next.current++;
      setItems((list) => [...list.slice(-2), { id, text, undo }]);
      setTimeout(() => dismiss(id), undo ? 7000 : 4000);
    },
    [dismiss],
  );
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="sx-toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="sx-toast">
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
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
