"use client";

import { useCallback, useRef, useState } from "react";
import { LabFrame } from "@/components/labs/playground/LabFrame";
import type { FromFrame, LabSpec } from "@/lib/lab-studio/spec";

type Finished = Extract<FromFrame, { type: "finished" }>["result"];

/**
 * A published Playground lab, running for a student or a teacher. The lab itself is inside a sandboxed frame; the one
 * thing taken from it is "finished", and the server decides what of that is worth keeping.
 */
export function PublishedLab({ slug, spec, title, who }: { slug: string; spec: LabSpec; title: string; who: "class" | "learner" | "teacher" | "preview" }) {
  const [state, setState] = useState<"running" | "saving" | "done" | "failed">("running");
  const last = useRef<{ at: number; result: Finished | null }>({ at: 0, result: null });

  const save = useCallback(
    async (result: Finished) => {
      setState("saving");
      try {
        const r = await fetch(`/api/labs/${slug}/runs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(result) });
        setState(r.ok ? "done" : "failed");
      } catch {
        setState("failed");
      }
    },
    [slug],
  );

  const onEvent = useCallback(
    (e: FromFrame) => {
      if (e.type === "loaded") setState("running");
      if (e.type !== "finished") return;
      const now = Date.now();
      if (now - last.current.at < 5000) return; // one result per finish, however often the lab says so
      last.current = { at: now, result: e.result };
      if (who === "preview") setState("done");
      else void save(e.result);
    },
    [save, who],
  );

  return (
    <>
      <LabFrame spec={spec} mode="student" title={title} onEvent={onEvent} />
      <div aria-live="polite" style={{ marginTop: 16 }}>
        {state === "saving" && <p className="alert">Saving your results…</p>}
        {state === "done" && <p className="alert alert-success">{who === "class" ? "Saved. Your teacher can see your results." : "Lab finished."}</p>}
        {state === "failed" && (
          <p className="alert alert-danger" style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
            <span>Your results didn&apos;t save. Check your connection.</span>
            <button type="button" className="btn btn-sm" onClick={() => last.current.result && void save(last.current.result)}>
              Try again
            </button>
          </p>
        )}
      </div>
    </>
  );
}
