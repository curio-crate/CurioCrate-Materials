"use client";

import Link from "next/link";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { LabFrame, type LabFrameHandle } from "@/components/labs/playground/LabFrame";
import { Icon } from "@/components/ui/Icon";
import { validateLab } from "@/lib/lab-sim";
import type { EditorData } from "@/lib/lab-studio/editor-data";
import type { FromFrame, Issue, LabSpec, Reading } from "@/lib/lab-studio/spec";
import { AboutPanel, NotesPanel } from "./AboutPanel";
import { BenchPanel } from "./BenchPanel";
import { ChecksPanel, ReadingsPanel } from "./ChecksPanel";
import { ChemistryPanel } from "./ChemistryPanel";
import { CodePanel } from "./CodePanel";
import { Editor, type Section } from "./context";
import { DataPanel } from "./DataPanel";
import styles from "./editor.module.css";
import { place } from "./ops";
import { QuestionsPanel, StepsPanel } from "./StepsPanel";
import { TeamPanel } from "./TeamPanel";
import { useDraft } from "./useDraft";

const SECTIONS: { id: Section; label: string; icon: string; visualOnly?: boolean }[] = [
  { id: "bench", label: "Bench", icon: "lab", visualOnly: true },
  { id: "chemistry", label: "Chemistry", icon: "spark", visualOnly: true },
  { id: "data", label: "Controls and data", icon: "chart", visualOnly: true },
  { id: "steps", label: "Steps", icon: "list", visualOnly: true },
  { id: "questions", label: "Questions", icon: "todo", visualOnly: true },
  { id: "notes", label: "Labels", icon: "pdf", visualOnly: true },
  { id: "about", label: "About and safety", icon: "shield" },
  { id: "code", label: "Code", icon: "interactive" },
  { id: "checks", label: "Checks", icon: "check" },
  { id: "team", label: "Versions and review", icon: "users" },
];
type View = "edit" | "test" | "student";
const VIEWS: { id: View; label: string }[] = [
  { id: "edit", label: "Build" },
  { id: "test", label: "Test" },
  { id: "student", label: "Student view" },
];

export default function LabEditor({ data }: { data: EditorData }) {
  const readOnly = data.project.role === "commenter" || data.project.role === "viewer";
  const draft = useDraft(data, readOnly);
  const { spec, edit } = draft;
  const [section, setSection] = useState<Section>(readOnly ? "team" : spec.mode === "code" ? "code" : "bench");
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<View>("edit");
  const [old, setOld] = useState<{ spec: LabSpec; number: number } | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [run, setRun] = useState<{ t: number; values: Record<string, Reading>; limits: Issue[] }>({ t: 0, values: {}, limits: [] });
  const [finished, setFinished] = useState<string | null>(null);
  const frame = useRef<LabFrameHandle>(null);

  // Checks and the stage follow a beat behind typing, so the fields stay quick.
  const settled = useDeferredValue(spec);
  const issues = useMemo(() => validateLab(settled), [settled]);
  const [staged, setStaged] = useState(spec);
  useEffect(() => {
    // Every keystroke in a script would restart it: wait longer in code mode.
    const t = setTimeout(() => setStaged(spec), spec.mode === "code" ? 900 : 120);
    return () => clearTimeout(t);
  }, [spec]);

  const { undo, redo, flush } = draft;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === "s") {
        e.preventDefault();
        void flush();
      }
      if ((e.target as HTMLElement).closest?.("input, textarea, select")) return;
      if (k === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
      if (k === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, flush]);

  const switchTo = (v: View) => {
    setView(v);
    setOld(null);
    setRun({ t: 0, values: {}, limits: [] });
    setFinished(null);
  };

  const onFrame = useCallback(
    (e: FromFrame) => {
      if (e.type === "select") {
        setSelected(e.id);
        if (e.id) setSection(spec.annotations.some((a) => a.id === e.id) ? "notes" : "bench");
      } else if (e.type === "move") edit((s) => place(s, e.id, e.x, e.y), `${e.id}.move`);
      else if (e.type === "loaded") setCodeError(null);
      else if (e.type === "error") setCodeError(e.message);
      else if (e.type === "readings") setRun((r) => ({ ...r, t: e.t, values: e.values }));
      else if (e.type === "limit") setRun((r) => ({ ...r, limits: [...r.limits, ...e.issues.filter((i) => !r.limits.some((x) => x.code === i.code && x.message === i.message))].slice(-20) }));
      else if (e.type === "finished") setFinished(e.result.asked ? `Finished: ${e.result.correct} of ${e.result.asked} questions right.` : "Finished.");
    },
    [edit, spec.annotations],
  );

  const ctx = useMemo(() => ({ spec, edit, selected, select: setSelected, open: setSection, issues, readOnly }), [spec, edit, selected, issues, readOnly]);
  const errors = issues.filter((i) => i.level === "error").length;
  const warnings = issues.filter((i) => i.level === "warning").length;
  const shown = SECTIONS.filter((s) => !s.visualOnly || spec.mode === "visual");
  const active = shown.some((s) => s.id === section) ? section : "code";
  const testing = view !== "edit" || !!old;

  return (
    <Editor.Provider value={ctx}>
      <div className={styles.editor} data-view={old ? "test" : view}>
        <header className={styles.bar}>
          <Link href="/playground" className="btn btn-xs btn-ghost">
            <Icon name="back" size={14} /> My labs
          </Link>
          <h1 title={spec.title}>{spec.title}</h1>
          <span className={styles.save} data-state={draft.saveLabel === "Not saved" ? "bad" : undefined} role="status">
            {draft.saveLabel}
          </span>
          <span className={styles.barTools}>
            {!readOnly && view === "edit" && (
              <>
                <button type="button" className={styles.iconBtn} aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!draft.canUndo} onClick={undo}>
                  <Icon name="undo" size={17} />
                </button>
                <button type="button" className={`${styles.iconBtn} ${styles.flip}`} aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!draft.canRedo} onClick={redo}>
                  <Icon name="undo" size={17} />
                </button>
              </>
            )}
            <button
              type="button"
              className="sx-chip"
              onClick={() => {
                switchTo("edit");
                setSection("checks");
              }}
            >
              {errors ? `${errors} to fix` : warnings ? `${warnings} to look at` : "No problems"}
            </button>
            <span className={styles.seg} role="group" aria-label="View">
              {VIEWS.map((v) => (
                <button key={v.id} type="button" aria-pressed={view === v.id && !old} onClick={() => switchTo(v.id)}>
                  {v.label}
                </button>
              ))}
            </span>
          </span>
        </header>

        {draft.conflict && (
          <div className="alert alert-warning" role="alert">
            <span>
              <b>Someone else saved this lab while you were editing.</b> Choose which version to keep. Yours isn’t saved yet.
            </span>
            <span className={styles.actions}>
              <button type="button" className="btn btn-xs" onClick={draft.loadTheirs}>
                Load theirs
              </button>
              <button type="button" className="btn btn-xs" onClick={draft.keepMine}>
                Keep mine
              </button>
            </span>
          </div>
        )}
        {draft.error && (
          <div className="alert alert-danger" role="alert">
            <span>{draft.error}</span>
            <button type="button" className="btn btn-xs" onClick={() => void flush()}>
              Try again
            </button>
          </div>
        )}
        {old && (
          <div className="alert" role="status">
            <span>You’re looking at version {old.number}.</span>
            <button type="button" className="btn btn-xs" onClick={() => setOld(null)}>
              Back to the draft
            </button>
          </div>
        )}

        <div className={styles.body}>
          {!testing && (
            <nav className={styles.sections} aria-label="Lab sections">
              {shown.map((s) => (
                <button key={s.id} type="button" aria-current={active === s.id ? "true" : undefined} onClick={() => setSection(s.id)}>
                  <Icon name={s.icon} size={18} />
                  <span>{s.label}</span>
                </button>
              ))}
            </nav>
          )}
          {(!testing || view === "test" || old) && (
            <div className={styles.panel}>
              {testing ? (
                <>
                  <div className={styles.actions} style={{ marginBottom: 16 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setRun({ t: 0, values: {}, limits: [] });
                        setFinished(null);
                        frame.current?.command("reset");
                      }}
                    >
                      Start over
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => frame.current?.command("skip")}>
                      Skip this step
                    </button>
                  </div>
                  {finished && <p className={styles.allGood}>{finished}</p>}
                  {codeError && (
                    <p className={styles.inlineIssue} data-level="error" role="alert">
                      {codeError}
                    </p>
                  )}
                  {(old?.spec ?? spec).mode === "visual" ? <ReadingsPanel t={run.t} values={run.values} limits={run.limits} /> : <p className={styles.fieldHint}>JavaScript labs show their own readings on the stage.</p>}
                </>
              ) : active === "team" ? (
                <TeamPanel
                  data={data}
                  flush={flush}
                  onRestore={draft.replace}
                  onPreview={(s, number) => {
                    switchTo("test");
                    setOld({ spec: s, number });
                  }}
                />
              ) : (
                <fieldset className={styles.fieldset} disabled={readOnly && active !== "checks"}>
                  {active === "bench" && <BenchPanel />}
                  {active === "chemistry" && <ChemistryPanel />}
                  {active === "data" && <DataPanel />}
                  {active === "steps" && <StepsPanel />}
                  {active === "questions" && <QuestionsPanel />}
                  {active === "notes" && <NotesPanel />}
                  {active === "about" && <AboutPanel />}
                  {active === "code" && <CodePanel error={codeError} />}
                  {active === "checks" && <ChecksPanel />}
                </fieldset>
              )}
            </div>
          )}
          <div className={styles.stage}>
            <LabFrame
              key={old ? `v${old.number}` : view}
              ref={frame}
              title={testing ? `${spec.title}, running` : `${spec.title}, bench`}
              spec={old?.spec ?? staged}
              mode={old || view === "test" ? "preview" : view === "student" ? "student" : readOnly || spec.mode === "code" ? "preview" : "edit"}
              selected={selected}
              onEvent={onFrame}
              className={styles.frame}
            />
          </div>
        </div>
      </div>
    </Editor.Provider>
  );
}
