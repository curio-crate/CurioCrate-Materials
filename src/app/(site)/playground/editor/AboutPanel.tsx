"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { limitsOf } from "@/lib/lab-sim";
import type { Annotation, LabSpec, StandardRef } from "@/lib/lab-studio/spec";
import { NGSS_HS } from "@/lib/ngss-hs";
import { AP_CHEM } from "./ap-chem";
import { stepOptions, useEditor } from "./context";
import styles from "./editor.module.css";
import { Item, LineList, NumberField, Row, SelectField, TextField } from "./fields";
import { freshId } from "./ops";

/** What the lab is about: goals, standards, safety and the honest list of what the model leaves out. */
export function AboutPanel() {
  const { spec, edit } = useEditor();
  const set = (patch: Partial<LabSpec>, tag?: string) => edit((s) => ({ ...s, ...patch }), tag && `about.${tag}`);
  const notices = spec.safety.notices;
  const setNotices = (n: typeof notices, tag?: string) => set({ safety: { ...spec.safety, notices: n } }, tag);
  const limits = spec.mode === "visual" ? limitsOf(spec) : [];
  return (
    <>
      <section className={styles.block}>
        <h3>About this lab</h3>
        <TextField label="Title" required max={100} value={spec.title} onChange={(title) => set({ title }, "title")} />
        <TextField label="Summary" rows={2} max={400} value={spec.summary} hint="Teachers see this in the Library." onChange={(summary) => set({ summary }, "summary")} />
        <TextField label="Big idea" rows={2} max={400} value={spec.bigIdea} onChange={(bigIdea) => set({ bigIdea }, "big")} />
        <Row>
          <NumberField label="Minutes" min={1} max={240} value={spec.minutes} onChange={(v) => v !== undefined && set({ minutes: Math.round(v) }, "min")} />
          <TextField label="Grades" max={20} value={spec.gradeBand} onChange={(gradeBand) => set({ gradeBand }, "grade")} />
        </Row>
        <LineList label="Learning goals" lines={spec.goals} max={6} maxChars={200} add="Add a goal" placeholder="Students can…" onChange={(goals) => set({ goals }, "goals")} />
        <TextField label="Takeaway" rows={2} max={400} value={spec.takeaway} hint="Shown when students finish." onChange={(takeaway) => set({ takeaway }, "take")} />
      </section>
      <Standards />
      <section className={styles.block}>
        <h3>Safety</h3>
        <LineList label="Protective equipment" lines={spec.safety.ppe} max={8} maxChars={60} add="Add equipment" placeholder="Goggles" onChange={(ppe) => set({ safety: { ...spec.safety, ppe } }, "ppe")} />
        <fieldset className={styles.lines}>
          <legend>Safety notices</legend>
          {notices.map((n, i) => (
            <div key={i} className={styles.line}>
              <SelectField label="Level" value={n.level} options={[{ value: "info", label: "Note" }, { value: "caution", label: "Caution" }, { value: "danger", label: "Danger" }]} onChange={(v) => setNotices(notices.map((x, k) => (k === i ? { ...x, level: v as typeof n.level } : x)))} />
              <TextField label="Notice" max={300} value={n.text} onChange={(text) => setNotices(notices.map((x, k) => (k === i ? { ...x, text } : x)), `n${i}`)} />
              <button type="button" className={styles.iconBtn} aria-label={`Remove notice ${i + 1}`} onClick={() => setNotices(notices.filter((_, k) => k !== i))}>
                <Icon name="x" size={14} />
              </button>
            </div>
          ))}
          {notices.length < 12 && (
            <button type="button" className="btn btn-xs" onClick={() => setNotices([...notices, { level: "caution", text: "" }])}>
              <Icon name="plus" size={13} /> Add a notice
            </button>
          )}
        </fieldset>
      </section>
      <section className={styles.block}>
        <h3>How this model works</h3>
        <p className={styles.fieldHint}>Students can read this in the Guide.</p>
        {limits.length > 0 && (
          <ul className={styles.limits}>
            {limits.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        )}
        <LineList label="Your notes on the model" lines={spec.assumptions} max={12} maxChars={300} add="Add a note" placeholder="We assume…" onChange={(assumptions) => set({ assumptions }, "assume")} />
      </section>
    </>
  );
}

function Standards() {
  const { spec, edit } = useEditor();
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const all = [
    ...NGSS_HS.map((s) => ({ framework: "NGSS" as const, code: s.code, title: s.title, extra: s.topic })),
    ...AP_CHEM.map((s) => ({ framework: "AP" as const, code: s.code, title: s.title, extra: s.unit })),
  ];
  const has = (s: { framework: string; code: string }) => spec.standards.some((x) => x.framework === s.framework && x.code === s.code);
  const hits = needle ? all.filter((s) => !has(s) && `${s.framework} ${s.code} ${s.title} ${s.extra}`.toLowerCase().includes(needle)).slice(0, 10) : [];
  const add = (s: StandardRef) => {
    edit((x) => ({ ...x, standards: [...x.standards, s].slice(0, 12) }));
    setQ("");
  };
  return (
    <section className={styles.block}>
      <h3>Standards</h3>
      <ul className={styles.standards}>
        {spec.standards.map((s) => (
          <li key={`${s.framework}${s.code}`}>
            <span className="badge">{s.framework === "AP" ? `AP Chemistry ${s.code}` : s.code}</span>
            <span>{s.title}</span>
            <button type="button" className={styles.iconBtn} aria-label={`Remove ${s.code}`} onClick={() => edit((x) => ({ ...x, standards: x.standards.filter((y) => !(y.framework === s.framework && y.code === s.code)) }))}>
              <Icon name="x" size={14} />
            </button>
          </li>
        ))}
      </ul>
      {spec.standards.length < 12 && (
        <div className={styles.picker}>
          <input className="input" type="search" aria-label="Find an NGSS or AP Chemistry standard" placeholder="Search NGSS or AP Chemistry" value={q} onChange={(e) => setQ(e.target.value)} />
          {needle && (
            <ul>
              {hits.map((s) => (
                <li key={`${s.framework}${s.code}`}>
                  <button type="button" onClick={() => add({ framework: s.framework, code: s.code, title: s.title.slice(0, 200) })}>
                    <b>{s.framework === "AP" ? `AP ${s.code}` : s.code}</b> {s.title}
                    <small>{s.extra}</small>
                  </button>
                </li>
              ))}
              {!hits.length && <li className={styles.empty}>No standard matches “{q}”.</li>}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

const KINDS: { value: Annotation["kind"]; label: string }[] = [
  { value: "label", label: "Label" },
  { value: "arrow", label: "Arrow" },
  { value: "callout", label: "Callout" },
  { value: "image", label: "Picture or diagram" },
];
const MAX_IMAGE = 270_000;

/** Shrinks a picture until it fits inside the lab file. */
async function toDataUrl(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  for (const [size, quality] of [[1200, 0.85], [900, 0.8], [700, 0.7], [500, 0.6]] as const) {
    const k = Math.min(1, size / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * k));
    c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL("image/webp", quality);
    if (url.length < MAX_IMAGE && /^data:image\/(webp|png);/.test(url)) return url;
  }
  throw new Error("too large");
}

export function NotesPanel() {
  const { spec, edit, selected, select } = useEditor();
  const [problem, setProblem] = useState<string | null>(null);
  const set = (id: string, patch: Partial<Annotation>, tag?: string) => edit((s) => ({ ...s, annotations: s.annotations.map((a) => (a.id === id ? { ...a, ...patch } : a)) }), tag && `${id}.${tag}`);
  const add = (kind: Annotation["kind"]) => {
    const id = freshId(spec, "note");
    const base = { id, kind, text: kind === "image" ? "" : kind === "arrow" ? "Look here" : "New note", x: 500, y: 200 };
    const a: Annotation = kind === "arrow" ? { ...base, x2: 500, y2: 380 } : kind === "image" ? { ...base, w: 220 } : base;
    edit((s) => ({ ...s, annotations: [...s.annotations, a] }));
    select(id);
  };
  return (
    <section className={styles.block}>
      <h3>Labels and diagrams</h3>
      <p className={styles.fieldHint}>Drag them on the stage to place them.</p>
      <ul className={styles.items}>
        {spec.annotations.map((a) => (
          <Item
            key={a.id}
            title={a.text || a.alt || "Picture"}
            meta={KINDS.find((k) => k.value === a.kind)?.label}
            open={selected === a.id}
            onToggle={() => select(selected === a.id ? null : a.id)}
            onRemove={() => {
              edit((s) => ({ ...s, annotations: s.annotations.filter((x) => x.id !== a.id) }));
              if (selected === a.id) select(null);
            }}
            removeLabel={`Remove ${a.text || "picture"}`}
          >
            {a.kind === "image" ? (
              <>
                <div className={styles.field}>
                  <label htmlFor={`${a.id}-file`}>Picture (PNG, JPEG or WebP)</label>
                  <input
                    id={`${a.id}-file`}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      try {
                        set(a.id, { image: await toDataUrl(f) });
                        setProblem(null);
                      } catch {
                        setProblem("That picture couldn’t be used. Try a smaller PNG or JPEG.");
                      }
                    }}
                  />
                  {problem && (
                    <p className={styles.inlineIssue} data-level="error" role="alert">
                      {problem}
                    </p>
                  )}
                </div>
                <TextField label="Description for screen readers" max={300} value={a.alt ?? ""} onChange={(alt) => set(a.id, { alt }, "alt")} />
                <NumberField label="Width" min={20} max={1000} step={10} value={a.w ?? 220} onChange={(w) => w !== undefined && set(a.id, { w }, "w")} />
                <TextField label="Caption" max={300} value={a.text} onChange={(text) => set(a.id, { text }, "text")} />
              </>
            ) : (
              <TextField label="Text" max={300} rows={2} value={a.text} onChange={(text) => set(a.id, { text }, "text")} />
            )}
            {a.kind === "arrow" && (
              <Row>
                <NumberField label="Points to, across" min={0} max={1000} step={10} value={a.x2} onChange={(x2) => x2 !== undefined && set(a.id, { x2 }, "x2")} />
                <NumberField label="Points to, down" min={0} max={580} step={10} value={a.y2} onChange={(y2) => y2 !== undefined && set(a.id, { y2 }, "y2")} />
              </Row>
            )}
            <Row>
              <SelectField label="Appears" value={a.from ?? ""} empty="From the start" options={stepOptions(spec)} onChange={(v) => set(a.id, { from: v || undefined })} />
              <SelectField label="Goes away after" value={a.until ?? ""} empty="Never" options={stepOptions(spec)} onChange={(v) => set(a.id, { until: v || undefined })} />
            </Row>
          </Item>
        ))}
      </ul>
      {spec.annotations.length < 30 && (
        <div className={styles.actions}>
          {KINDS.map((k) => (
            <button key={k.value} type="button" className="btn btn-xs" onClick={() => add(k.value)}>
              <Icon name="plus" size={13} /> {k.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
