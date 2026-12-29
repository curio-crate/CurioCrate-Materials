"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { APPARATUS } from "@/lib/lab-sim";
import type { DisplayDef, LabSpec, ParamDef, Quantity } from "@/lib/lab-studio/spec";
import { containers, objectOptions, quantityKey, quantityLabel, quantityOptions, reactionLabel, stepOptions, toQuantity, useEditor } from "./context";
import styles from "./editor.module.css";
import { Check, Item, NumberField, Row, SelectField, TextField, type Option } from "./fields";
import { freshId, move, removeDisplay, removeParam } from "./ops";

type Bind = ParamDef["bind"];

/** Everything in this lab a student control could change, as one flat list. */
function targets(s: LabSpec): (Option & { bind: Bind; suggest: Partial<ParamDef> })[] {
  const out: (Option & { bind: Bind; suggest: Partial<ParamDef> })[] = [
    { value: "ambient:tempC", label: "Room temperature", group: "Room", bind: { to: "ambient", field: "tempC" }, suggest: { label: "Room temperature", unit: "°C", min: 0, max: 60, step: 1, value: s.ambient.tempC } },
    { value: "ambient:pressureAtm", label: "Air pressure", group: "Room", bind: { to: "ambient", field: "pressureAtm" }, suggest: { label: "Pressure", unit: "atm", min: 0.5, max: 2, step: 0.05, value: s.ambient.pressureAtm } },
    { value: "clock", label: "Clock speed", group: "Room", bind: { to: "clock" }, suggest: { label: "Speed", unit: "×", min: 1, max: 60, step: 1, value: s.ambient.speed } },
  ];
  for (const o of s.objects) {
    const a = APPARATUS[o.kind];
    if (!a) continue;
    if (a.holds?.length) out.push({ value: `object:${o.id}:tempC`, label: "Starting temperature", group: o.label, bind: { to: "object", id: o.id, field: "tempC" }, suggest: { label: `${o.label} temperature`, unit: "°C", min: 0, max: 100, step: 1, value: o.tempC ?? s.ambient.tempC } });
    if (a.sealable) out.push({ value: `object:${o.id}:sealed`, label: "Sealed or open", group: o.label, bind: { to: "object", id: o.id, field: "sealed" }, suggest: { label: `Seal the ${o.label.toLowerCase()}`, kind: "toggle", unit: "", value: !!o.sealed } });
    if (a.holds?.includes("g") && (a.group === "Gas handling" || a.sealable)) out.push({ value: `object:${o.id}:volumeMl`, label: "Gas volume", group: o.label, bind: { to: "object", id: o.id, field: "volumeMl" }, suggest: { label: `${o.label} volume`, unit: "mL", min: Math.max(1, Math.round((a.capacityMl ?? 100) / 10)), max: a.capacityMl ?? 100, step: 1, value: a.capacityMl ?? 100 } });
    o.contents.forEach((c, i) => {
      out.push({ value: `content:${o.id}:${i}:qty`, label: `Amount of ${c.sp}`, group: o.label, bind: { to: "content", id: o.id, index: i, field: "qty" }, suggest: { label: `${c.sp} amount`, unit: c.unit, min: 0, max: Math.max(1, c.qty * 2), step: Number((Math.max(1, c.qty) / 20).toPrecision(1)), value: c.qty } });
      if (c.phase === "aq") out.push({ value: `content:${o.id}:${i}:M`, label: `Molarity of ${c.sp}`, group: o.label, bind: { to: "content", id: o.id, index: i, field: "M" }, suggest: { label: `${c.sp} concentration`, unit: "mol/L", min: 0, max: Math.max(0.1, (c.M ?? 0.1) * 2), step: Number((Math.max(0.1, c.M ?? 0.1) / 20).toPrecision(1)), value: c.M ?? 0.1 } });
    });
    for (const k of a.config) {
      if (k.type === "number") out.push({ value: `config:${o.id}:${k.key}`, label: k.label, group: o.label, bind: { to: "config", id: o.id, key: k.key }, suggest: { label: k.label, unit: k.unit ?? "", min: k.min ?? 0, max: k.max ?? 100, step: k.step ?? 1, value: Number(o.config[k.key] ?? k.default) } });
      if (k.type === "toggle") out.push({ value: `config:${o.id}:${k.key}`, label: k.label, group: o.label, bind: { to: "config", id: o.id, key: k.key }, suggest: { label: k.label, kind: "toggle", unit: "", value: (o.config[k.key] ?? k.default) === true } });
    }
  }
  for (const r of s.reactions) {
    for (const [field, label] of [["k", "Rate constant k"], ["K", "Equilibrium constant K"], ["Ea", "Activation energy"], ["dH", "Heat of reaction"]] as const) {
      const v = r[field];
      if (v !== undefined) out.push({ value: `reaction:${r.id}:${field}`, label, group: reactionLabel(s, r.id), bind: { to: "reaction", id: r.id, field }, suggest: { label, unit: field === "Ea" || field === "dH" ? "kJ/mol" : "", min: Math.min(0, v * 2), max: Math.max(v * 2, 1e-9), step: Math.abs(v) / 20 || 1, value: v } });
    }
  }
  return out;
}

function bindKey(b: Bind) {
  if (b.to === "clock") return "clock";
  if (b.to === "ambient") return `ambient:${b.field}`;
  if (b.to === "content") return `content:${b.id}:${b.index}:${b.field}`;
  if (b.to === "config") return `config:${b.id}:${b.key}`;
  return `${b.to}:${b.id}:${b.field}`;
}

export function DataPanel() {
  return (
    <>
      <Controls />
      <Displays />
    </>
  );
}

function Controls() {
  const { spec, edit } = useEditor();
  const [open, setOpen] = useState<string | null>(null);
  const list = targets(spec);
  const set = (id: string, patch: Partial<ParamDef>, tag?: string) => edit((s) => ({ ...s, params: s.params.map((p) => (p.id === id ? { ...p, ...patch } : p)) }), tag && `${id}.${tag}`);
  const add = () => {
    const used = new Set(spec.params.map((p) => bindKey(p.bind)));
    const t = list.find((x) => x.group !== "Room" && !used.has(x.value)) ?? list.find((x) => !used.has(x.value)) ?? list[0];
    const id = freshId(spec, "control");
    edit((s) => ({ ...s, params: [...s.params, { id, label: t.label, kind: "slider", unit: "", value: 0, ...t.suggest, bind: t.bind } as ParamDef] }));
    setOpen(id);
  };
  return (
    <section className={styles.block}>
      <h3>Student controls</h3>
      <p className={styles.fieldHint}>Sliders, choices and switches students use to change the experiment.</p>
      <ul className={styles.items}>
        {spec.params.map((p, i) => (
          <Item key={p.id} title={p.label || "Control"} meta={p.kind} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} onUp={i ? () => edit((s) => ({ ...s, params: move(s.params, i, i - 1) })) : undefined} onRemove={() => edit((s) => removeParam(s, p.id))} removeLabel={`Remove ${p.label || "control"}`}>
            <SelectField
              label="Changes"
              value={bindKey(p.bind)}
              options={list}
              onChange={(v) => {
                const t = list.find((x) => x.value === v);
                if (t) set(p.id, { kind: "slider", options: undefined, ...t.suggest, bind: t.bind });
              }}
            />
            <TextField label="Label" value={p.label} max={60} onChange={(label) => set(p.id, { label }, "label")} />
            {typeof p.value === "number" ? (
              <>
                <SelectField
                  label="Looks like"
                  value={p.kind}
                  options={[{ value: "slider", label: "Slider" }, { value: "choice", label: "Buttons to choose from" }]}
                  onChange={(v) => set(p.id, v === "choice" ? { kind: "choice", options: p.options ?? [{ label: `${p.min ?? 0} ${p.unit}`.trim(), value: p.min ?? 0 }, { label: `${p.max ?? 1} ${p.unit}`.trim(), value: p.max ?? 1 }], value: p.min ?? 0 } : { kind: "slider", options: undefined })}
                />
                {p.kind === "slider" ? (
                  <Row>
                    <NumberField label="From" value={p.min} onChange={(min) => min !== undefined && set(p.id, { min }, "min")} />
                    <NumberField label="To" value={p.max} onChange={(max) => max !== undefined && set(p.id, { max }, "max")} />
                    <NumberField label="Step" min={1e-12} value={p.step} onChange={(step) => step !== undefined && set(p.id, { step }, "step")} />
                  </Row>
                ) : (
                  <fieldset className={styles.lines}>
                    <legend>Choices</legend>
                    {(p.options ?? []).map((o, k) => (
                      <div key={k} className={styles.line}>
                        <TextField label="Label" max={40} value={o.label} onChange={(label) => set(p.id, { options: p.options!.map((x, n) => (n === k ? { ...x, label } : x)) }, `ol${k}`)} />
                        <NumberField label="Value" value={o.value} onChange={(value) => value !== undefined && set(p.id, { options: p.options!.map((x, n) => (n === k ? { ...x, value } : x)) }, `ov${k}`)} />
                        <button type="button" className={styles.iconBtn} aria-label={`Remove choice ${k + 1}`} disabled={p.options!.length < 3} onClick={() => set(p.id, { options: p.options!.filter((_, n) => n !== k) })}>
                          <Icon name="x" size={14} />
                        </button>
                      </div>
                    ))}
                    {(p.options?.length ?? 0) < 8 && (
                      <button type="button" className="btn btn-xs" onClick={() => set(p.id, { options: [...(p.options ?? []), { label: "New choice", value: p.max ?? 1 }] })}>
                        <Icon name="plus" size={13} /> Add a choice
                      </button>
                    )}
                  </fieldset>
                )}
                <Row>
                  <NumberField label="Starts at" value={p.value} onChange={(value) => value !== undefined && set(p.id, { value }, "value")} />
                  <TextField label="Unit" max={16} value={p.unit} onChange={(unit) => set(p.id, { unit }, "unit")} />
                </Row>
              </>
            ) : (
              <Check label="On at the start" checked={p.value} onChange={(value) => set(p.id, { value })} />
            )}
            <SelectField label="Appears" value={p.from ?? ""} empty="From the start" options={stepOptions(spec)} onChange={(v) => set(p.id, { from: v || undefined })} />
          </Item>
        ))}
      </ul>
      {spec.params.length < 10 && (
        <button type="button" className="btn btn-sm" onClick={add}>
          <Icon name="plus" size={14} /> Add a control
        </button>
      )}
    </section>
  );
}

function Displays() {
  const { spec, edit } = useEditor();
  const [open, setOpen] = useState<string | null>(null);
  const qs = quantityOptions(spec);
  const firstReading = qs.find((x) => x.value.startsWith("instrument:"));
  const set = (id: string, next: DisplayDef, tag?: string) => edit((s) => ({ ...s, displays: s.displays.map((d) => (d.id === id ? next : d)) }), tag && `${id}.${tag}`);
  const add = (kind: "graph" | "table") => {
    const of: Quantity = firstReading ? toQuantity(firstReading.value) : { q: "time" };
    const label = quantityLabel(spec, of);
    const id = freshId(spec, kind);
    const d: DisplayDef = kind === "graph" ? { id, kind, title: `${label} over time`, x: { q: "time" }, y: [{ of, label }], live: true } : { id, kind, title: "Results", cols: [{ of: { q: "time" }, label: "Time" }, { of, label }] };
    edit((s) => ({ ...s, displays: [...s.displays, d] }));
    setOpen(id);
  };
  return (
    <section className={styles.block}>
      <h3>Graphs and tables</h3>
      <p className={styles.fieldHint}>These open in the student’s notebook and fill with real readings.</p>
      {!containers(spec).length || firstReading ? null : <p className={styles.fieldHint}>Add an instrument on the bench first, so there is something to measure.</p>}
      <ul className={styles.items}>
        {spec.displays.map((d) => {
          const lines = d.kind === "graph" ? d.y : d.cols;
          const setLines = (next: { of: Quantity; label: string }[], tag?: string) => set(d.id, d.kind === "graph" ? { ...d, y: next } : { ...d, cols: next }, tag);
          return (
            <Item key={d.id} title={d.title || "Untitled"} meta={d.kind} open={open === d.id} onToggle={() => setOpen(open === d.id ? null : d.id)} onRemove={() => edit((s) => removeDisplay(s, d.id))} removeLabel={`Remove ${d.title || d.kind}`}>
              <TextField label="Title" value={d.title} max={80} onChange={(title) => set(d.id, { ...d, title }, "title")} />
              {d.kind === "graph" && <SelectField label="Along the bottom" value={quantityKey(d.x)} options={qs} onChange={(v) => set(d.id, { ...d, x: toQuantity(v) })} />}
              <fieldset className={styles.lines}>
                <legend>{d.kind === "graph" ? "Lines" : "Columns"}</legend>
                {lines.map((l, i) => (
                  <div key={i} className={styles.line}>
                    <SelectField label="Shows" value={quantityKey(l.of)} options={qs} onChange={(v) => setLines(lines.map((x, k) => (k === i ? { of: toQuantity(v), label: quantityLabel(spec, toQuantity(v)).slice(0, 40) } : x)))} />
                    <TextField label="Label" max={40} value={l.label} onChange={(label) => setLines(lines.map((x, k) => (k === i ? { ...x, label } : x)), `l${i}`)} />
                    <button type="button" className={styles.iconBtn} disabled={lines.length < 2} aria-label={`Remove ${l.label}`} onClick={() => setLines(lines.filter((_, k) => k !== i))}>
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                ))}
                {lines.length < (d.kind === "graph" ? 4 : 5) && (
                  <button type="button" className="btn btn-xs" onClick={() => setLines([...lines, { of: toQuantity(firstReading?.value ?? "time"), label: firstReading?.label.slice(0, 40) ?? "Time" }])}>
                    <Icon name="plus" size={13} /> {d.kind === "graph" ? "Add a line" : "Add a column"}
                  </button>
                )}
              </fieldset>
              {d.kind === "graph" && <Check label="Draws by itself while the experiment runs" checked={d.live} onChange={(live) => set(d.id, { ...d, live })} />}
            </Item>
          );
        })}
      </ul>
      {spec.displays.length < 6 && (
        <div className={styles.actions}>
          <button type="button" className="btn btn-sm" onClick={() => add("graph")}>
            <Icon name="chart" size={14} /> Add a graph
          </button>
          <button type="button" className="btn btn-sm" onClick={() => add("table")}>
            <Icon name="list" size={14} /> Add a table
          </button>
        </div>
      )}
      {!objectOptions(spec).length && <p className={styles.empty}>Your bench is empty.</p>}
    </section>
  );
}
