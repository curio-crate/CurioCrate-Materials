"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { APPARATUS, speciesOf, type ApparatusInfo } from "@/lib/lab-sim";
import type { LabObject, Phase, Portion } from "@/lib/lab-studio/spec";
import { objectOptions, prettyFormula, useEditor } from "./context";
import styles from "./editor.module.css";
import { Check, NumberField, Row, SelectField, TextField } from "./fields";
import { addObject, duplicateObject, removeObject, removePortion, updateObject } from "./ops";
import { SpeciesPicker } from "./SpeciesPicker";

const GROUPS: ApparatusInfo["group"][] = ["Glassware", "Containers", "Reagents", "Instruments", "Heating and cooling", "Gas handling", "Electrochemistry", "Tools"];

/** The bench: pick equipment to add, or edit whatever is selected on the stage. */
export function BenchPanel() {
  const { spec, selected, select } = useEditor();
  const object = spec.objects.find((o) => o.id === selected);
  if (object) return <ObjectInspector key={object.id} object={object} />;
  return (
    <>
      {spec.objects.length > 0 && (
        <section className={styles.block}>
          <h3>On the bench</h3>
          <ul className={styles.chips}>
            {spec.objects.map((o) => (
              <li key={o.id}>
                <button type="button" className="sx-chip" onClick={() => select(o.id)}>
                  {o.label || o.id}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Palette />
    </>
  );
}

function Palette() {
  const { spec, edit, select, readOnly } = useEditor();
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const all = Object.values(APPARATUS).filter((a) => !needle || `${a.name} ${a.blurb} ${a.group}`.toLowerCase().includes(needle));
  const full = spec.objects.length >= 40;
  return (
    <section className={styles.block}>
      <h3>Add equipment</h3>
      <input className="input" type="search" placeholder="Search equipment" aria-label="Search equipment" value={q} onChange={(e) => setQ(e.target.value)} />
      {full && <p className={styles.fieldHint}>This lab has 40 objects, the most it can hold.</p>}
      {GROUPS.map((g) => {
        const list = all.filter((a) => a.group === g);
        if (!list.length) return null;
        return (
          <div key={g} className={styles.palette}>
            <h4>{g}</h4>
            <ul>
              {list.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    className={styles.paletteItem}
                    disabled={full || readOnly}
                    title={a.blurb}
                    onClick={() => {
                      const r = addObject(spec, a);
                      edit(r.spec);
                      select(r.id);
                    }}
                  >
                    <Icon name="plus" size={14} />
                    <span>
                      <b>{a.name}</b>
                      <small>{a.blurb}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {!all.length && <p className={styles.empty}>Nothing matches “{q}”.</p>}
    </section>
  );
}

function ObjectInspector({ object: o }: { object: LabObject }) {
  const { spec, edit, select, issues } = useEditor();
  const kind = APPARATUS[o.kind];
  const set = (patch: Partial<LabObject>, tag?: string) => edit((s) => updateObject(s, o.id, patch), tag && `${o.id}.${tag}`);
  const mine = issues.filter((i) => i.where?.object === o.id && i.level !== "info");
  return (
    <>
      <div className={styles.inspectHead}>
        <button type="button" className="btn btn-xs btn-ghost" onClick={() => select(null)}>
          <Icon name="back" size={14} /> All equipment
        </button>
        <span>
          <button
            type="button"
            className="btn btn-xs"
            onClick={() => {
              const r = duplicateObject(spec, o.id);
              edit(r.spec);
              select(r.id);
            }}
          >
            Duplicate
          </button>
          <button
            type="button"
            className="btn btn-xs btn-danger"
            onClick={() => {
              edit((s) => removeObject(s, o.id));
              select(null);
            }}
          >
            Remove
          </button>
        </span>
      </div>
      <section className={styles.block}>
        <h3>{kind?.name ?? o.kind}</h3>
        {kind?.blurb && <p className={styles.fieldHint}>{kind.blurb}</p>}
        {mine.map((i, n) => (
          <p key={n} className={styles.inlineIssue} data-level={i.level}>
            {i.message}
          </p>
        ))}
        <TextField label="Label students see" value={o.label} max={60} onChange={(label) => set({ label }, "label")} />
        {kind?.needsTarget && <SelectField label="Attached to" value={o.target ?? ""} empty="Not attached" options={objectOptions(spec).filter((x) => x.value !== o.id)} onChange={(v) => set({ target: v || undefined })} />}
        {kind?.config.map((c) => {
          const value = o.config[c.key] ?? c.default;
          const setCfg = (v: number | string | boolean) => set({ config: { ...o.config, [c.key]: v } }, `cfg.${c.key}`);
          if (c.type === "toggle") return <Check key={c.key} label={c.label} checked={value === true} onChange={setCfg} />;
          if (c.type === "choice") return <SelectField key={c.key} label={c.label} value={String(value)} options={(c.options ?? []).map((x) => ({ value: String(x.value), label: x.label }))} onChange={(v) => setCfg(c.options?.find((x) => String(x.value) === v)?.value ?? v)} />;
          if (c.type === "number") return <NumberField key={c.key} label={c.label} unit={c.unit} min={c.min} max={c.max} step={c.step} value={Number(value)} onChange={(v) => v !== undefined && setCfg(v)} />;
          return <TextField key={c.key} label={c.label} value={String(value)} onChange={setCfg} />;
        })}
      </section>
      {!!kind?.holds?.length && <Contents object={o} holds={kind.holds} capacityMl={kind.capacityMl} set={set} />}
      <section className={styles.block}>
        <h3>Conditions</h3>
        {!!kind?.holds?.length && <NumberField label="Starting temperature" unit="°C" optional min={-273} max={3000} value={o.tempC} hint={`Leave empty for room temperature (${spec.ambient.tempC} °C).`} onChange={(tempC) => set({ tempC }, "temp")} />}
        {kind?.sealable && <Check label="Sealed: no gas gets in or out" checked={!!o.sealed} onChange={(sealed) => set({ sealed })} />}
        <Check label="Students can move and pour it" checked={o.movable} onChange={(movable) => set({ movable })} />
        <Check label="Hidden from students" checked={!!o.hidden} onChange={(hidden) => set({ hidden: hidden || undefined })} />
      </section>
      <section className={styles.block}>
        <h3>Position</h3>
        <Row>
          <NumberField label="Left to right" min={0} max={1000} step={10} value={o.x} onChange={(x) => x !== undefined && set({ x }, "x")} />
          <NumberField label="Top to bottom" min={0} max={580} step={10} value={o.y} onChange={(y) => y !== undefined && set({ y }, "y")} />
          <NumberField label="Size" min={0.4} max={2.5} step={0.1} value={o.scale} onChange={(scale) => scale !== undefined && set({ scale }, "scale")} />
        </Row>
      </section>
    </>
  );
}

const PHASE_LABEL: Record<Phase, string> = { aq: "Dissolved in water", s: "Solid", l: "Liquid", g: "Gas" };

function Contents({ object: o, holds, capacityMl, set }: { object: LabObject; holds: Phase[]; capacityMl?: number; set: (p: Partial<LabObject>, tag?: string) => void }) {
  const { spec, edit } = useEditor();
  const lookup = speciesOf(spec);
  const change = (i: number, patch: Partial<Portion>, tag?: string) => set({ contents: o.contents.map((c, k) => (k === i ? { ...c, ...patch } : c)) }, tag && `content${i}.${tag}`);
  const setPhase = (i: number, phase: Phase) => change(i, phase === "aq" ? { phase, unit: "mL", M: o.contents[i].M ?? 0.1 } : { phase, unit: phase === "l" ? "mL" : "g", M: undefined });
  return (
    <section className={styles.block}>
      <h3>What’s inside</h3>
      {capacityMl !== undefined && <p className={styles.fieldHint}>Holds up to {capacityMl} mL.</p>}
      {o.contents.map((c, i) => {
        const sp = lookup[c.sp];
        return (
          <div key={i} className={styles.portion}>
            <div className={styles.portionHead}>
              <b>{sp ? `${sp.name} (${prettyFormula(sp.formula)})` : `${c.sp} (missing)`}</b>
              <button type="button" className={styles.iconBtn} aria-label={`Remove ${sp?.name ?? c.sp}`} onClick={() => edit((s) => removePortion(s, o.id, i))}>
                <Icon name="trash" size={15} />
              </button>
            </div>
            <Row>
              <SelectField label="Form" value={c.phase} options={holds.map((p) => ({ value: p, label: PHASE_LABEL[p] }))} onChange={(v) => setPhase(i, v as Phase)} />
              <NumberField label="Amount" min={0} value={c.qty} onChange={(qty) => qty !== undefined && change(i, { qty }, "qty")} />
              {c.phase === "aq" ? (
                <NumberField label="Molarity" unit="mol/L" min={0} step={0.05} value={c.M} onChange={(M) => M !== undefined && change(i, { M }, "M")} />
              ) : (
                <SelectField label="Unit" value={c.unit} options={["g", "mol", "mmol", "mL"].map((u) => ({ value: u, label: u }))} onChange={(v) => change(i, { unit: v as Portion["unit"] })} />
              )}
            </Row>
            {c.phase === "aq" && <p className={styles.fieldHint}>Amount is the volume of solution in mL.</p>}
          </div>
        );
      })}
      {o.contents.length < 12 && (
        <SpeciesPicker
          label="Add a chemical"
          onPick={(sp) => {
            const phase = holds.includes(sp.phase) ? sp.phase : holds.includes("aq") && sp.phase !== "g" ? "aq" : holds[0];
            const portion: Portion = phase === "aq" ? { sp: sp.id, phase, qty: 50, unit: "mL", M: 0.1 } : phase === "l" ? { sp: sp.id, phase, qty: 50, unit: "mL" } : { sp: sp.id, phase, qty: 1, unit: "g" };
            set({ contents: [...o.contents, portion] });
          }}
        />
      )}
    </section>
  );
}
