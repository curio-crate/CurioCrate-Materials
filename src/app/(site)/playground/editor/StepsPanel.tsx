"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import type { Condition, LabSpec, QuestionDef, StepDef } from "@/lib/lab-studio/spec";
import { containers, instruments, objectOptions, stepOptions, useEditor } from "./context";
import styles from "./editor.module.css";
import { Check, Item, NumberField, Row, SelectField, TextField, type Option } from "./fields";
import { freshId, move, removeQuestion, removeStep } from "./ops";

const WHENS: { value: Condition["when"]; label: string }[] = [
  { value: "next", label: "The student presses Next" },
  { value: "transferred", label: "Something is poured or added" },
  { value: "reading", label: "An instrument reaches a value" },
  { value: "param", label: "A control is set" },
  { value: "time", label: "Time passes" },
  { value: "rows", label: "Rows are recorded in a table" },
  { value: "answered", label: "A question is answered" },
];
const OPS = [
  { value: ">=", label: "is at least" },
  { value: "<=", label: "is at most" },
  { value: ">", label: "is above" },
  { value: "<", label: "is below" },
  { value: "~", label: "is close to" },
];

const params = (s: LabSpec): Option[] => s.params.map((p) => ({ value: p.id, label: p.label }));
const tables = (s: LabSpec): Option[] => s.displays.filter((d) => d.kind === "table").map((d) => ({ value: d.id, label: d.title }));
const questions = (s: LabSpec): Option[] => s.questions.map((q) => ({ value: q.id, label: q.ask.slice(0, 50) }));

/** A sensible first version of each finish condition, or why it can't be used yet. */
function fresh(when: Condition["when"], s: LabSpec): Condition | string {
  const c = containers(s);
  switch (when) {
    case "next":
      return { when };
    case "time":
      return { when, atLeast: 10 };
    case "transferred":
      return c.length > 1 ? { when, from: c[0].value, to: c[1].value, atLeast: 1 } : "Put at least two containers on the bench first.";
    case "reading":
      return instruments(s)[0] ? { when, id: instruments(s)[0].value, op: ">=", value: 1 } : "Add an instrument on the bench first.";
    case "param":
      return params(s)[0] ? { when, id: params(s)[0].value, op: ">=", value: 1 } : "Add a student control under Controls and data first.";
    case "rows":
      return tables(s)[0] ? { when, id: tables(s)[0].value, atLeast: 1 } : "Add a table under Controls and data first.";
    case "answered":
      return s.questions[0] ? { when, id: s.questions[0].id } : "Write a question first.";
  }
}

function DoneFields({ done, set }: { done: Condition; set: (c: Condition, tag?: string) => void }) {
  const { spec } = useEditor();
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <>
      <SelectField
        label="This step is done when"
        value={done.when}
        options={WHENS}
        onChange={(v) => {
          const next = fresh(v as Condition["when"], spec);
          if (typeof next === "string") return setProblem(next);
          setProblem(null);
          set(next);
        }}
        hint={problem}
      />
      {done.when === "transferred" && (
        <Row>
          <SelectField label="From" value={done.from} options={containers(spec)} onChange={(from) => set({ ...done, from })} />
          <SelectField label="To" value={done.to} options={containers(spec)} onChange={(to) => set({ ...done, to })} />
          <NumberField label="At least (mL, or g)" min={0} value={done.atLeast} onChange={(v) => v !== undefined && set({ ...done, atLeast: v }, "atLeast")} />
        </Row>
      )}
      {(done.when === "reading" || done.when === "param") && (
        <Row>
          <SelectField label={done.when === "reading" ? "Instrument" : "Control"} value={done.id} options={done.when === "reading" ? instruments(spec) : params(spec)} onChange={(id) => set({ ...done, id })} />
          <SelectField label="Reading" value={done.op} options={OPS} onChange={(op) => set({ ...done, op: op as typeof done.op })} />
          <NumberField label="Value" value={done.value} onChange={(v) => v !== undefined && set({ ...done, value: v }, "value")} />
          {done.op === "~" && <NumberField label="Within" min={0} value={done.tol ?? 0.1} onChange={(tol) => set({ ...done, tol }, "tol")} />}
        </Row>
      )}
      {done.when === "time" && <NumberField label="Seconds on the experiment’s clock" min={0} value={done.atLeast} onChange={(v) => v !== undefined && set({ ...done, atLeast: v }, "atLeast")} />}
      {done.when === "rows" && (
        <Row>
          <SelectField label="Table" value={done.id} options={tables(spec)} onChange={(id) => set({ ...done, id })} />
          <NumberField label="Rows" min={1} max={50} value={done.atLeast} onChange={(v) => v !== undefined && set({ ...done, atLeast: Math.round(v) }, "atLeast")} />
        </Row>
      )}
      {done.when === "answered" && <SelectField label="Question" value={done.id} options={questions(spec)} onChange={(id) => set({ ...done, id })} />}
    </>
  );
}

export function StepsPanel() {
  const { spec, edit, issues } = useEditor();
  const [open, setOpen] = useState<string | null>(spec.steps[0]?.id ?? null);
  const set = (id: string, patch: Partial<StepDef>, tag?: string) => edit((s) => ({ ...s, steps: s.steps.map((x) => (x.id === id ? { ...x, ...patch } : x)) }), tag && `${id}.${tag}`);
  const pointOptions: Option[] = [...objectOptions(spec).map((o) => ({ value: `object:${o.value}`, label: o.label, group: "On the bench" })), ...params(spec).map((o) => ({ value: `param:${o.value}`, label: o.label, group: "Controls" }))];
  return (
    <section className={styles.block}>
      <h3>Procedure</h3>
      <p className={styles.fieldHint}>Students see one step at a time. Say what to do in a few words.</p>
      <ol className={styles.items}>
        {spec.steps.map((st, i) => {
          const mine = issues.filter((x) => x.where?.step === st.id && x.level !== "info");
          const p = st.point;
          return (
            <Item
              key={st.id}
              title={`${i + 1}. ${st.say}`}
              flag={mine.some((x) => x.level === "error") ? "error" : mine.length ? "warning" : undefined}
              open={open === st.id}
              onToggle={() => setOpen(open === st.id ? null : st.id)}
              onUp={i ? () => edit((s) => ({ ...s, steps: move(s.steps, i, i - 1) })) : undefined}
              onDown={i < spec.steps.length - 1 ? () => edit((s) => ({ ...s, steps: move(s.steps, i, i + 1) })) : undefined}
              onRemove={() => edit((s) => removeStep(s, st.id))}
              removeLabel={`Remove step ${i + 1}`}
            >
              {mine.map((x, n) => (
                <p key={n} className={styles.inlineIssue} data-level={x.level}>
                  {x.message}
                </p>
              ))}
              <TextField label="What to do" required value={st.say} max={200} rows={2} onChange={(say) => set(st.id, { say }, "say")} />
              <TextField label="Extra line" value={st.note ?? ""} max={300} placeholder="Optional" onChange={(note) => set(st.id, { note: note || undefined }, "note")} />
              <SelectField
                label="Point at"
                value={p ? ("object" in p ? `object:${p.object}` : `param:${p.param}`) : ""}
                empty="Nothing"
                options={pointOptions}
                onChange={(v) => {
                  const [kind, id] = v.split(":");
                  set(st.id, { point: !v ? undefined : kind === "object" ? { object: id } : { param: id } });
                }}
              />
              {p && "object" in p && <SelectField label="And show it moving to" value={p.to ?? ""} empty="Nowhere" options={objectOptions(spec).filter((o) => o.value !== p.object)} onChange={(v) => set(st.id, { point: { object: p.object, to: v || undefined } })} />}
              <DoneFields done={st.done} set={(done, tag) => set(st.id, { done }, tag && `done.${tag}`)} />
              <TextField label="Hint" value={st.hint ?? ""} max={300} placeholder="Shown when a student asks for help" onChange={(hint) => set(st.id, { hint: hint || undefined }, "hint")} />
              <TextField label="Safety note" value={st.safety ?? ""} max={300} placeholder="Shown when this step begins" onChange={(safety) => set(st.id, { safety: safety || undefined }, "safety")} />
            </Item>
          );
        })}
      </ol>
      {spec.steps.length < 30 && (
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            const id = freshId(spec, "step");
            edit((s) => ({ ...s, steps: [...s.steps, { id, say: "Say what to do", done: { when: "next" } }] }));
            setOpen(id);
          }}
        >
          <Icon name="plus" size={14} /> Add a step
        </button>
      )}
    </section>
  );
}

export function QuestionsPanel() {
  const { spec, edit, issues } = useEditor();
  const [open, setOpen] = useState<string | null>(null);
  const set = (id: string, next: QuestionDef, tag?: string) => edit((s) => ({ ...s, questions: s.questions.map((q) => (q.id === id ? next : q)) }), tag && `${id}.${tag}`);
  const add = (kind: QuestionDef["kind"]) => {
    const id = freshId(spec, "question");
    const q: QuestionDef = kind === "choice" ? { id, kind, ask: "What do you want to ask?", options: [{ text: "Right answer", ok: true, why: "" }, { text: "Wrong answer", ok: false, why: "" }] } : { id, kind, ask: "What do you want to ask?", unit: "", answer: 0, tolPct: 5, why: "" };
    edit((s) => ({ ...s, questions: [...s.questions, q] }));
    setOpen(id);
  };
  return (
    <section className={styles.block}>
      <h3>Questions</h3>
      <p className={styles.fieldHint}>Students choose or type a number. They never type free text, so no personal details are collected.</p>
      <ol className={styles.items}>
        {spec.questions.map((q, i) => {
          const mine = issues.filter((x) => x.where?.question === q.id && x.level !== "info");
          return (
            <Item
              key={q.id}
              title={`${i + 1}. ${q.ask}`}
              meta={q.kind === "choice" ? "Choice" : "Number"}
              flag={mine.some((x) => x.level === "error") ? "error" : mine.length ? "warning" : undefined}
              open={open === q.id}
              onToggle={() => setOpen(open === q.id ? null : q.id)}
              onUp={i ? () => edit((s) => ({ ...s, questions: move(s.questions, i, i - 1) })) : undefined}
              onDown={i < spec.questions.length - 1 ? () => edit((s) => ({ ...s, questions: move(s.questions, i, i + 1) })) : undefined}
              onRemove={() => edit((s) => removeQuestion(s, q.id))}
              removeLabel={`Remove question ${i + 1}`}
            >
              {mine.map((x, n) => (
                <p key={n} className={styles.inlineIssue} data-level={x.level}>
                  {x.message}
                </p>
              ))}
              <TextField label="Question" required rows={2} max={500} value={q.ask} onChange={(ask) => set(q.id, { ...q, ask }, "ask")} />
              {q.kind === "choice" ? (
                <fieldset className={styles.lines}>
                  <legend>Answers</legend>
                  {q.options.map((o, k) => (
                    <div key={k} className={styles.answer} data-ok={o.ok || undefined}>
                      <div className={styles.portionHead}>
                        <label className="checkbox">
                          <input type="radio" name={`${q.id}-ok`} checked={o.ok} onChange={() => set(q.id, { ...q, options: q.options.map((x, n) => ({ ...x, ok: n === k })) })} />
                          <span>Right answer</span>
                        </label>
                        <button type="button" className={styles.iconBtn} disabled={q.options.length < 3} aria-label={`Remove answer ${k + 1}`} onClick={() => set(q.id, { ...q, options: q.options.filter((_, n) => n !== k) })}>
                          <Icon name="x" size={14} />
                        </button>
                      </div>
                      <TextField label={`Answer ${k + 1}`} max={200} value={o.text} onChange={(text) => set(q.id, { ...q, options: q.options.map((x, n) => (n === k ? { ...x, text } : x)) }, `o${k}`)} />
                      <TextField label="Feedback" max={300} value={o.why} placeholder={o.ok ? "Why this is right" : "What this mistake misses"} onChange={(why) => set(q.id, { ...q, options: q.options.map((x, n) => (n === k ? { ...x, why } : x)) }, `w${k}`)} />
                    </div>
                  ))}
                  {q.options.length < 6 && (
                    <button type="button" className="btn btn-xs" onClick={() => set(q.id, { ...q, options: [...q.options, { text: "Another answer", ok: false, why: "" }] })}>
                      <Icon name="plus" size={13} /> Add an answer
                    </button>
                  )}
                </fieldset>
              ) : (
                <>
                  <Check label="Use what an instrument reads as the answer" checked={typeof q.answer === "object"} onChange={(v) => set(q.id, { ...q, answer: v ? { instrument: instruments(spec)[0]?.value ?? "" } : 0 })} />
                  <Row>
                    {typeof q.answer === "object" ? <SelectField label="Instrument" value={q.answer.instrument} options={instruments(spec)} onChange={(instrument) => set(q.id, { ...q, answer: { instrument } })} /> : <NumberField label="Answer" value={q.answer} onChange={(answer) => answer !== undefined && set(q.id, { ...q, answer }, "a")} />}
                    <TextField label="Unit" max={20} value={q.unit} onChange={(unit) => set(q.id, { ...q, unit }, "unit")} />
                    <NumberField label="Accept within" unit="%" min={0} max={100} value={q.tolPct} onChange={(tolPct) => tolPct !== undefined && set(q.id, { ...q, tolPct }, "tol")} />
                  </Row>
                  <TextField label="Explanation" max={300} value={q.why} placeholder="Shown after answering" onChange={(why) => set(q.id, { ...q, why }, "why")} />
                </>
              )}
              <TextField label="Hint" max={300} value={q.hint ?? ""} placeholder="Optional" onChange={(hint) => set(q.id, { ...q, hint: hint || undefined }, "hint")} />
              <SelectField label="Asked" value={q.step ?? ""} empty="At the end" options={stepOptions(spec)} onChange={(v) => set(q.id, { ...q, step: v || undefined })} />
            </Item>
          );
        })}
      </ol>
      {spec.questions.length < 20 && (
        <div className={styles.actions}>
          <button type="button" className="btn btn-sm" onClick={() => add("choice")}>
            <Icon name="plus" size={14} /> Multiple choice
          </button>
          <button type="button" className="btn btn-sm" onClick={() => add("number")}>
            <Icon name="plus" size={14} /> Number answer
          </button>
        </div>
      )}
    </section>
  );
}
