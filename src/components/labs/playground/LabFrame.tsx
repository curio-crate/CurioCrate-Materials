"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, type Ref } from "react";
import type { FrameMode, FromFrame, LabSpec, ToFrame } from "@/lib/lab-studio/spec";
import styles from "./LabFrame.module.css";

type CommandName = Extract<ToFrame, { type: "command" }>["name"];
export type LabFrameHandle = { command: (name: CommandName) => void };

type Theme = "light" | "dark";
const DARK = "(prefers-color-scheme: dark)";
const siteTheme = (): Theme => {
  const set = document.querySelector(".site, .studio")?.getAttribute("data-theme");
  return set === "light" || set === "dark" ? set : window.matchMedia(DARK).matches ? "dark" : "light";
};
function watchTheme(changed: () => void) {
  const media = window.matchMedia(DARK);
  const seen = new MutationObserver(changed);
  media.addEventListener("change", changed);
  seen.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-theme"] });
  return () => {
    media.removeEventListener("change", changed);
    seen.disconnect();
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isString = (v: unknown): v is string => typeof v === "string" && v.length <= 2000;

/** The frame may be running a designer's own code, so a message is used only if it has exactly the expected shape. */
function readMessage(d: unknown): FromFrame | null {
  if (!isObject(d) || d.cc !== "lab") return null;
  switch (d.type) {
    case "ready":
    case "loaded":
      return { cc: "lab", type: d.type };
    case "select":
      return d.id === null || isString(d.id) ? { cc: "lab", type: "select", id: d.id } : null;
    case "move":
      return isString(d.id) && isNumber(d.x) && isNumber(d.y) ? { cc: "lab", type: "move", id: d.id, x: Math.min(1000, Math.max(0, d.x)), y: Math.min(580, Math.max(0, d.y)) } : null;
    case "readings": {
      if (!isNumber(d.t) || !isObject(d.values)) return null;
      const values = Object.entries(d.values).slice(0, 60);
      const ok = values.every(([, r]) => isObject(r) && (r.ok === true ? isNumber(r.value) && isString(r.unit) && isString(r.text) : r.ok === false && isString(r.reason)));
      return ok ? ({ cc: "lab", type: "readings", t: d.t, values: Object.fromEntries(values) } as FromFrame) : null;
    }
    case "limit": {
      if (!Array.isArray(d.issues)) return null;
      const ok = d.issues.length <= 60 && d.issues.every((i) => isObject(i) && isString(i.message) && isString(i.code) && isString(i.level) && isString(i.area));
      return ok ? ({ cc: "lab", type: "limit", issues: d.issues } as FromFrame) : null;
    }
    case "step":
      return isString(d.id) && isNumber(d.index) && isNumber(d.total) ? { cc: "lab", type: "step", id: d.id, index: d.index, total: d.total } : null;
    case "finished": {
      const r = d.result;
      if (!isObject(r) || !isNumber(r.steps) || !isNumber(r.correct) || !isNumber(r.asked) || !isObject(r.answers)) return null;
      const answers: Record<string, number | boolean> = {};
      for (const [k, v] of Object.entries(r.answers).slice(0, 60)) if (isNumber(v) || typeof v === "boolean") answers[k] = v;
      return { cc: "lab", type: "finished", result: { steps: r.steps, correct: r.correct, asked: r.asked, answers } };
    }
    case "error":
      return typeof d.message === "string" ? { cc: "lab", type: "error", message: d.message.slice(0, 2000) } : null;
    default:
      return null;
  }
}

/**
 * Runs a lab in its sandboxed page (/api/lab-frame). The sandbox has no allow-same-origin on purpose: a designer's code
 * must never reach this site's cookies, storage or pages. Do not add it.
 */
export function LabFrame({
  spec,
  mode,
  theme,
  selected = null,
  onEvent,
  className,
  title,
  ref,
}: {
  spec: LabSpec;
  mode: FrameMode;
  /** Left out: follows the site. */
  theme?: Theme;
  selected?: string | null;
  onEvent?: (e: FromFrame) => void;
  className?: string;
  title: string;
  ref?: Ref<LabFrameHandle>;
}) {
  const site = useSyncExternalStore(watchTheme, siteTheme, () => "light" as const);
  const look = theme ?? site;
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<"loading" | "shown" | "slow">("loading");

  // An opaque origin has no name to address, so "*" is the only target that works. Labs hold nothing private.
  const post = useCallback((m: ToFrame) => frame.current?.contentWindow?.postMessage(m, "*"), []);

  const latest = useRef({ onEvent, load: () => {} });
  useEffect(() => {
    const load = () => {
      post({ cc: "lab", type: "load", spec, mode, theme: look });
      if (mode === "edit") post({ cc: "lab", type: "select", id: selected });
    };
    latest.current = { onEvent, load };
  });

  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const m = readMessage(e.data);
      if (!m) return;
      if (m.type === "ready") latest.current.load();
      if (m.type === "loaded" || m.type === "error") setState("shown");
      latest.current.onEvent?.(m);
    };
    window.addEventListener("message", hear);
    const slow = setTimeout(() => setState((s) => (s === "loading" ? "slow" : s)), 15_000);
    return () => {
      window.removeEventListener("message", hear);
      clearTimeout(slow);
    };
  }, []);

  // Also covers a frame that said "ready" before this component was listening.
  useEffect(() => {
    latest.current.load();
  }, [spec, mode, look]);

  useEffect(() => {
    if (mode === "edit") post({ cc: "lab", type: "select", id: selected });
  }, [post, mode, selected]);

  useImperativeHandle(ref, () => ({ command: (name) => post({ cc: "lab", type: "command", name }) }), [post]);

  return (
    <div className={`${styles.wrap}${className ? ` ${className}` : ""}`}>
      <iframe ref={frame} src="/api/lab-frame" sandbox="allow-scripts" title={title} referrerPolicy="no-referrer" />
      {state !== "shown" && (
        <p className={styles.note} role="status">
          {state === "loading" ? "Setting up the lab…" : "The lab is taking a long time to load. Check your connection and reload the page."}
        </p>
      )}
    </div>
  );
}
