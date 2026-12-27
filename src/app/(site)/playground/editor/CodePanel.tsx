"use client";

import { useRef, useState } from "react";
import { MAX_CODE_CHARS, parseSpec } from "@/lib/lab-studio/spec";
import { useEditor } from "./context";
import styles from "./editor.module.css";

export const STARTER_CODE = `// A lab written in JavaScript on the Curiocrate lab engine.
// It runs in a sealed frame: no network, no accounts, no page access.
// To see full examples, start a new lab from any "Code" template.
Pondera.lab({
  big: "One or two sentences: the idea of the lab.",
  goals: ["What students can do afterwards."],
  safety: "Wear goggles.",
  model: ["Say what your model assumes or leaves out."],
  takeaway: "The big idea, shown at the end.",

  setup(api) {
    const { Art: A } = api;
    const s = { level: 0.3 }; // everything that changes lives here, so Reset works

    api.add({
      id: "beaker", label: "Beaker", x: 500, y: 510, z: 5,
      box: { x: -60, y: -150, w: 120, h: 150 },
      tap: () => { s.level = Math.min(0.9, s.level + 0.1); },
      draw: (g) => A.vessel(g, { x: 500, y: 510, s: 1.4, shape: "beaker", liquid: { level: s.level, color: "#7FB2F0", alpha: 0.6 } }),
    });

    return {
      state: s,
      update() {},
      draw() {},
      steps: [
        { id: "fill", say: "Tap the beaker to fill it.", hint: { tap: "beaker" }, done: () => s.level > 0.6, auto: () => { s.level = 0.7; } },
        { id: "end", say: "Now change the code and run it again." },
      ],
      check: [],
    };
  },
});
`;

function CodeArea({ label, value, onChange, max }: { label: string; value: string; onChange: (v: string) => void; max: number }) {
  const gutter = useRef<HTMLPreElement>(null);
  const lines = value.split("\n").length;
  return (
    <div className={styles.code}>
      <pre ref={gutter} aria-hidden="true">
        {Array.from({ length: lines }, (_, i) => i + 1).join("\n")}
      </pre>
      <textarea
        aria-label={label}
        value={value}
        maxLength={max}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        wrap="off"
        onChange={(e) => onChange(e.target.value)}
        onScroll={(e) => gutter.current && (gutter.current.scrollTop = e.currentTarget.scrollTop)}
        onKeyDown={(e) => {
          // Tab indents. Escape first, then Tab, leaves the box (keyboard users are never trapped).
          const t = e.currentTarget;
          if (e.key === "Escape") return void (t.dataset.leave = "1");
          if (e.key !== "Tab" || e.shiftKey || t.dataset.leave) return;
          e.preventDefault();
          t.setRangeText("  ", t.selectionStart, t.selectionEnd, "end");
          onChange(t.value);
        }}
        onBlur={(e) => delete e.currentTarget.dataset.leave}
      />
    </div>
  );
}

export function CodePanel({ error }: { error: string | null }) {
  const { spec, edit, readOnly } = useEditor();
  const js = spec.mode === "code";
  return (
    <section className={styles.block}>
      <h3>Edit in code</h3>
      <div className={styles.seg} role="group" aria-label="How this lab is built">
        <button type="button" aria-pressed={!js} disabled={readOnly} onClick={() => edit((s) => ({ ...s, mode: "visual" }))}>
          Visual lab
        </button>
        <button type="button" aria-pressed={js} disabled={readOnly} onClick={() => edit((s) => ({ ...s, mode: "code", code: s.code || STARTER_CODE }))}>
          JavaScript lab
        </button>
      </div>
      {js ? (
        <>
          <p className={styles.fieldHint}>Your JavaScript runs instead of the visual lab. Switching back keeps both. The simulation’s automatic science checks can’t read JavaScript, so reviewers check it by hand.</p>
          {error && (
            <p className={styles.inlineIssue} data-level="error" role="alert">
              {error}
            </p>
          )}
          <CodeArea label="Lab JavaScript" value={spec.code ?? ""} max={MAX_CODE_CHARS} onChange={(code) => edit((s) => ({ ...s, code }), "code")} />
        </>
      ) : (
        <SpecSource key="spec" />
      )}
      <p className={styles.fieldHint}>Press Escape, then Tab, to leave the code box with the keyboard.</p>
    </section>
  );
}

/** The whole visual lab as JSON: edit anything the panels don't cover, or copy a lab in and out. */
function SpecSource() {
  const { spec, edit, readOnly } = useEditor();
  const current = JSON.stringify(spec, null, 2);
  const [draft, setDraft] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const apply = () => {
    let raw: unknown;
    try {
      raw = JSON.parse(draft ?? current);
    } catch (e) {
      return setProblems([`This isn’t valid JSON: ${(e as Error).message}`]);
    }
    const r = parseSpec(raw);
    if (!r.ok) return setProblems(r.problems);
    setProblems([]);
    setDraft(null);
    edit(r.spec);
  };
  return (
    <>
      <p className={styles.fieldHint}>This is the whole lab as data. Change it here and apply, or paste in another lab.</p>
      {problems.map((p) => (
        <p key={p} className={styles.inlineIssue} data-level="error" role="alert">
          {p}
        </p>
      ))}
      <CodeArea label="Lab data (JSON)" value={draft ?? current} max={1_000_000} onChange={setDraft} />
      <div className={styles.actions}>
        <button type="button" className="btn btn-sm btn-solid" disabled={draft === null || readOnly} onClick={apply}>
          Apply changes
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={draft === null}
          onClick={() => {
            setDraft(null);
            setProblems([]);
          }}
        >
          Discard
        </button>
      </div>
    </>
  );
}
