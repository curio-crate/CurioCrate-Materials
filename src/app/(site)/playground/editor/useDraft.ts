"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { saveDraft } from "../actions";
import type { EditorData } from "@/lib/lab-studio/editor-data";
import type { LabSpec } from "@/lib/lab-studio/spec";
import { commit, redo, startHistory, undo, type History } from "./ops";

const SAVE_AFTER_MS = 1200;
const POLL_MS = 10_000;

/** Changes when someone comments, resolves a comment, or a submission is sent or decided. */
const pulse = (comments: number, resolved: number, waiting: string | undefined) => `${comments}:${resolved}:${waiting ?? ""}`;

/**
 * The lab being edited: undo history, autosave, and what happens when two people edit at once. Every save says which
 * revision it started from. If someone else saved in between, the server refuses and the person chooses which to
 * keep; nothing is overwritten silently.
 */
export function useDraft(data: EditorData, readOnly: boolean) {
  const router = useRouter();
  const [hist, setHist] = useState<History>(() => startHistory(data.spec));
  const [saved, setSaved] = useState<LabSpec>(data.spec);
  const [rev, setRev] = useState(data.project.rev);
  const [status, setStatus] = useState<"idle" | "saving" | "failed">("idle");
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<{ rev: number } | null>(null);
  const [takeTheirs, setTakeTheirs] = useState(false);
  const id = data.project.id;
  const spec = hist.now;
  const dirty = spec !== saved;

  // Fresh data from the server (someone else saved, or "load theirs"): take it, unless it would drop unsaved work.
  if (data.project.rev > rev && (takeTheirs || (!dirty && status !== "saving"))) {
    setHist(startHistory(data.spec));
    setSaved(data.spec);
    setRev(data.project.rev);
    setConflict(null);
    setTakeTheirs(false);
    setStatus("idle");
    setError(null);
  }

  const live = useRef({ spec, saved, rev, blocked: false });
  useEffect(() => {
    live.current = { spec, saved, rev, blocked: !!conflict || readOnly };
  }, [spec, saved, rev, conflict, readOnly]);
  const inFlight = useRef<Promise<boolean> | null>(null);

  /** Saves the newest draft. Resolves true once everything on screen is stored. */
  const flush = useCallback(
    async (over?: number): Promise<boolean> => {
      if (inFlight.current) await inFlight.current;
      const now = live.current;
      if (over === undefined && now.blocked) return false;
      if (now.spec === now.saved && over === undefined) return true;
      const target = now.spec;
      const run = (async () => {
        setStatus("saving");
        try {
          const r = await saveDraft({ id, spec: target, rev: over ?? now.rev });
          if (r.ok) {
            live.current = { ...live.current, saved: target, rev: r.rev, blocked: readOnly };
            setSaved(target);
            setRev(r.rev);
            setConflict(null);
            setStatus("idle");
            setError(null);
            return true;
          }
          if (r.conflict && r.rev !== undefined) {
            live.current.blocked = true;
            setConflict({ rev: r.rev });
          }
          setError(r.error);
        } catch {
          setError("We couldn’t save. Check your connection.");
        }
        setStatus("failed");
        return false;
      })();
      inFlight.current = run;
      const ok = await run;
      inFlight.current = null;
      return ok;
    },
    [id, readOnly],
  );

  useEffect(() => {
    if (!dirty || conflict || readOnly) return;
    const t = setTimeout(() => void flush(), SAVE_AFTER_MS);
    return () => clearTimeout(t);
  }, [dirty, spec, conflict, readOnly, flush]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // With other people on the lab, look for their saves, comments and decisions.
  const watch = data.collaborators.length > 0 || data.submissions.some((s) => s.status === "submitted");
  const seen = pulse(data.comments.length, data.comments.filter((c) => c.resolved).length, data.submissions.find((s) => s.status === "submitted")?.id);
  useEffect(() => {
    if (!watch) return;
    const t = setInterval(async () => {
      if (document.hidden) return;
      try {
        const r = await fetch(`/api/lab-studio/projects/${id}/state`);
        if (!r.ok) return;
        const s = (await r.json()) as { rev: number; comments: number; resolved: number; submission: { id: string } | null };
        if (s.rev > live.current.rev || pulse(s.comments, s.resolved, s.submission?.id) !== seen) router.refresh();
      } catch {
        // offline: the next save says so
      }
    }, POLL_MS);
    return () => clearInterval(t);
  }, [watch, id, router, seen]);

  const edit = useCallback(
    (next: LabSpec | ((s: LabSpec) => LabSpec), tag?: string) => {
      if (readOnly) return;
      const at = performance.now();
      setHist((h) => commit(h, typeof next === "function" ? next(h.now) : next, tag ?? null, at));
    },
    [readOnly],
  );

  return {
    spec,
    edit,
    flush,
    saveLabel: readOnly ? "View only" : status === "failed" || conflict ? "Not saved" : status === "saving" || dirty ? "Saving…" : "Saved",
    error: conflict ? null : error,
    conflict,
    canUndo: hist.past.length > 0,
    canRedo: hist.future.length > 0,
    undo: () => setHist(undo),
    redo: () => setHist(redo),
    keepMine: () => conflict && void flush(conflict.rev),
    loadTheirs: () => {
      setTakeTheirs(true);
      router.refresh();
    },
    /** The server replaced the draft (a restored version). */
    replace: (next: LabSpec, nextRev: number) => {
      setHist(startHistory(next));
      setSaved(next);
      setRev(nextRev);
    },
  };
}
