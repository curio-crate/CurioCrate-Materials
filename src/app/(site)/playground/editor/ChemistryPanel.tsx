"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { balanceCheck, parseFormula, REACTIONS, speciesOf, type SpeciesInfo } from "@/lib/lab-sim";
import type { CustomSpecies, LabSpec, Phase, ReactionDef } from "@/lib/lab-studio/spec";
import { prettyFormula, useEditor } from "./context";
import styles from "./editor.module.css";
import { Check, Item, NumberField, NumbersField, Row, SelectField, TextField } from "./fields";
import { freshId, removeReaction, speciesUses } from "./ops";
import { SpeciesPicker } from "./SpeciesPicker";

type Term = { sp: string; n: number };

/** "2 H₂O₂(aq) → 2 H₂O(l) + O₂(g)" */
function equation(r: Pick<ReactionDef, "reactants" | "products" | "type">, lookup: Record<string, SpeciesInfo>) {
  const side = (t: Term[]) => t.map((x) => `${x.n === 1 ? "" : `${x.n} `}${lookup[x.sp] ? `${prettyFormula(lookup[x.sp].formula)}(${lookup[x.sp].phase})` : x.sp}`).join(" + ");
  return `${side(r.reactants)} ${r.type === "equilibrium" ? "⇌" : "→"} ${side(r.products)}`;
}

export function ChemistryPanel() {
  const { spec, edit } = useEditor();
  const amb = (patch: Partial<LabSpec["ambient"]>, tag: string) => edit((s) => ({ ...s, ambient: { ...s.ambient, ...patch } }), `ambient.${tag}`);
  return (
    <>
      <section className={styles.block}>
        <h3>Room conditions</h3>
        <Row>
          <NumberField label="Temperature" unit="°C" min={-100} max={500} value={spec.ambient.tempC} onChange={(v) => v !== undefined && amb({ tempC: v }, "t")} />
          <NumberField label="Pressure" unit="atm" min={0.01} max={200} step={0.1} value={spec.ambient.pressureAtm} onChange={(v) => v !== undefined && amb({ pressureAtm: v }, "p")} />
          <NumberField label="Clock speed" unit="×" min={0.1} max={3600} value={spec.ambient.speed} onChange={(v) => v !== undefined && amb({ speed: v }, "s")} />
        </Row>
      </section>
      <LibraryReactions />
      <OwnReactions />
      <OwnSpecies />
    </>
  );
}

function LibraryReactions() {
  const { spec, edit } = useEditor();
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const lookup = speciesOf(spec);
  const onBench = new Set(spec.objects.flatMap((o) => o.contents.map((c) => c.sp)));
  // Elements in play decide what is relevant: ionic library reactions name ions, bottles name salts.
  const elements = new Set([...onBench, "H2O"].flatMap((sp) => Object.keys((lookup[sp] && parseFormula(lookup[sp].formula)?.elements) || {})));
  const fits = (id: string) => REACTIONS[id].reactants.every((t) => Object.keys((lookup[t.sp] && parseFormula(lookup[t.sp].formula)?.elements) || { "?": 1 }).every((e) => elements.has(e)));
  const needle = q.trim().toLowerCase();
  const on = new Set(spec.libraryReactions);
  const list = Object.values(REACTIONS)
    .filter((r) => on.has(r.id) || (needle ? `${r.label} ${r.category} ${equation(r, lookup)} ${r.teaches.join(" ")}`.toLowerCase().includes(needle) : all || (onBench.size > 0 && fits(r.id))))
    .sort((a, b) => Number(on.has(b.id)) - Number(on.has(a.id)) || a.category.localeCompare(b.category));
  return (
    <section className={styles.block}>
      <h3>Reactions from the library</h3>
      <p className={styles.fieldHint}>Only reactions switched on here can happen in this lab.</p>
      <input className="input" type="search" placeholder="Search reactions" aria-label="Search reactions" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className={styles.reactions}>
        {list.map((r) => (
          <li key={r.id} data-on={on.has(r.id) || undefined}>
            <Check
              checked={on.has(r.id)}
              onChange={(v) => edit((s) => (v ? { ...s, libraryReactions: [...s.libraryReactions, r.id].slice(0, 60) } : removeReaction(s, r.id)))}
              label={
                <>
                  <b>{r.label}</b> <small>{r.category}</small>
                  <span className={styles.equation}>{equation(r, lookup)}</span>
                  {r.hazard && <span className={styles.hazard}>{r.hazard}</span>}
                </>
              }
            />
          </li>
        ))}
      </ul>
      {!list.length && <p className={styles.empty}>{needle ? `No library reaction matches “${q}”. You can write your own below.` : "Put chemicals on the bench and matching reactions show up here."}</p>}
      {!needle && (
        <button type="button" className="btn btn-xs btn-ghost" onClick={() => setAll(!all)}>
          {all ? "Show only matching reactions" : `Show all ${Object.keys(REACTIONS).length} reactions`}
        </button>
      )}
    </section>
  );
}

const TYPES = [
  { value: "complete", label: "Goes to completion" },
  { value: "equilibrium", label: "Reaches equilibrium" },
  { value: "kinetic", label: "Takes time (rate law)" },
];

function OwnReactions() {
  const { spec, edit, issues } = useEditor();
  const [open, setOpen] = useState<string | null>(null);
  const lookup = speciesOf(spec);
  const set = (id: string, patch: Partial<ReactionDef>, tag?: string) => edit((s) => ({ ...s, reactions: s.reactions.map((r) => (r.id === id ? { ...r, ...patch } : r)) }), tag && `${id}.${tag}`);
  const add = () => {
    const id = freshId(spec, "reaction");
    // Starts with a placeholder on both sides, because a reaction can't be saved empty. Checks flag it until it's real.
    const sp = spec.objects.flatMap((o) => o.contents.map((c) => c.sp))[0] ?? "H2O";
    edit((s) => ({ ...s, reactions: [...s.reactions, { id, label: "New reaction", type: "complete", reactants: [{ sp, n: 1 }], products: [{ sp, n: 1 }] }] }));
    setOpen(id);
  };
  return (
    <section className={styles.block}>
      <h3>Your own reactions</h3>
      <ul className={styles.items}>
        {spec.reactions.map((r) => {
          const b = balanceCheck(r, lookup);
          const mine = issues.filter((i) => i.where?.reaction === r.id);
          return (
            <Item key={r.id} title={r.label || "Reaction"} meta={b.balanced ? "Balanced" : "Not balanced"} flag={b.balanced ? undefined : "error"} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} onRemove={() => edit((s) => removeReaction(s, r.id))} removeLabel={`Remove ${r.label || "reaction"}`}>
              <p className={styles.equation}>{equation(r, lookup)}</p>
              {mine.map((i, n) => (
                <p key={n} className={styles.inlineIssue} data-level={i.level}>
                  {i.message}
                </p>
              ))}
              <TextField label="Name" value={r.label} max={120} onChange={(label) => set(r.id, { label }, "label")} />
              <Terms title="Reactants" terms={r.reactants} lookup={lookup} onChange={(reactants, tag) => set(r.id, { reactants }, tag && `re.${tag}`)} />
              <Terms title="Products" terms={r.products} lookup={lookup} onChange={(products, tag) => set(r.id, { products }, tag && `pr.${tag}`)} />
              <SelectField label="How it behaves" value={r.type} options={TYPES} onChange={(v) => set(r.id, { type: v as ReactionDef["type"] })} />
              {r.type === "equilibrium" && <NumberField label="Equilibrium constant K at 25 °C" min={1e-99} optional value={r.K} onChange={(K) => set(r.id, { K }, "K")} hint="Scientific notation works, like 1.8e-5." />}
              {r.type === "kinetic" && (
                <>
                  <Row>
                    <NumberField label="Rate constant k at 25 °C" min={0} optional value={r.k} onChange={(k) => set(r.id, { k }, "k")} />
                    <NumberField label="Activation energy" unit="kJ/mol" min={0} optional value={r.Ea} onChange={(Ea) => set(r.id, { Ea }, "Ea")} />
                  </Row>
                  <fieldset className={styles.lines}>
                    <legend>Order in each reactant</legend>
                    <Row>
                      {r.reactants.map((t) => (
                        <NumberField
                          key={t.sp}
                          label={lookup[t.sp] ? prettyFormula(lookup[t.sp].formula) : t.sp}
                          min={-2}
                          max={4}
                          value={r.orders?.find((o) => o.sp === t.sp)?.order ?? 0}
                          onChange={(order) => order !== undefined && set(r.id, { orders: [...(r.orders ?? []).filter((o) => o.sp !== t.sp), { sp: t.sp, order }] }, `o.${t.sp}`)}
                        />
                      ))}
                    </Row>
                  </fieldset>
                  {r.catalyst ? (
                    <Row>
                      <NumberField label={`Speed-up from ${lookup[r.catalyst.sp]?.name ?? r.catalyst.sp}`} min={0} value={r.catalyst.factor} onChange={(factor) => factor !== undefined && r.catalyst && set(r.id, { catalyst: { ...r.catalyst, factor } }, "cat")} />
                      <button type="button" className="btn btn-xs" onClick={() => set(r.id, { catalyst: undefined })}>
                        Remove catalyst
                      </button>
                    </Row>
                  ) : (
                    <SpeciesPicker label="Add a catalyst" onPick={(s) => set(r.id, { catalyst: { sp: s.id, factor: 10 } })} />
                  )}
                </>
              )}
              <NumberField label="Heat of reaction ΔH" unit="kJ per mol of reaction" optional value={r.dH} onChange={(dH) => set(r.id, { dH }, "dH")} hint="Leave empty to work it out from heats of formation." />
            </Item>
          );
        })}
      </ul>
      {spec.reactions.length < 40 && (
        <button type="button" className="btn btn-sm" onClick={add}>
          <Icon name="plus" size={14} /> Write a reaction
        </button>
      )}
    </section>
  );
}

function Terms({ title, terms, lookup, onChange }: { title: string; terms: Term[]; lookup: Record<string, SpeciesInfo>; onChange: (t: Term[], tag?: string) => void }) {
  return (
    <fieldset className={styles.lines}>
      <legend>{title}</legend>
      {terms.map((t, i) => (
        <div key={i} className={styles.term}>
          <NumberField label="Coefficient" min={0.01} max={50} value={t.n} onChange={(n) => n && onChange(terms.map((x, k) => (k === i ? { ...x, n } : x)), `n${i}`)} />
          <span>{lookup[t.sp] ? `${prettyFormula(lookup[t.sp].formula)} (${lookup[t.sp].phase}), ${lookup[t.sp].name}` : `${t.sp} (missing)`}</span>
          <button type="button" className={styles.iconBtn} disabled={terms.length < 2} title={terms.length < 2 ? "Add another first" : undefined} aria-label={`Remove ${lookup[t.sp]?.name ?? t.sp}`} onClick={() => onChange(terms.filter((_, k) => k !== i))}>
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
      {terms.length < 8 && <SpeciesPicker label={`Add to ${title.toLowerCase()}`} onPick={(s) => !terms.some((t) => t.sp === s.id) && onChange([...terms, { sp: s.id, n: 1 }])} />}
    </fieldset>
  );
}

const HAZARDS = ["flammable", "corrosive", "toxic", "oxidizer", "irritant", "explosive", "environment", "gas-pressure", "health"] as const;

function OwnSpecies() {
  const { spec, edit } = useEditor();
  const [open, setOpen] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const set = (id: string, patch: Partial<CustomSpecies>, tag?: string) => edit((s) => ({ ...s, species: s.species.map((x) => (x.id === id ? { ...x, ...patch } : x)) }), tag && `${id}.${tag}`);
  return (
    <section className={styles.block}>
      <h3>Your own chemicals</h3>
      <p className={styles.fieldHint}>For anything the library doesn’t have. Values you leave empty are treated as unknown, and readings that need them show “Not modelled”.</p>
      <ul className={styles.items}>
        {spec.species.map((x) => {
          const f = parseFormula(x.formula);
          return (
            <Item
              key={x.id}
              title={x.name}
              meta={f ? `${prettyFormula(x.formula)}, ${f.molarMass.toFixed(2)} g/mol` : "Check the formula"}
              flag={f ? undefined : "error"}
              open={open === x.id}
              onToggle={() => setOpen(open === x.id ? null : x.id)}
              onRemove={() => {
                const uses = speciesUses(spec, x.id);
                if (uses.length) return setBlocked(`${x.name} is used in ${uses.slice(0, 3).join(", ")}. Remove it there first.`);
                setBlocked(null);
                edit((s) => ({ ...s, species: s.species.filter((y) => y.id !== x.id) }));
              }}
              removeLabel={`Remove ${x.name}`}
            >
              <Row>
                <TextField label="Name" required value={x.name} max={80} onChange={(name) => set(x.id, { name }, "name")} />
                <TextField label="Formula" required value={x.formula} max={60} onChange={(formula) => set(x.id, { formula }, "f")} hint="Charge after ^, like SO4^2-" />
              </Row>
              <Row>
                <SelectField label="Form at room temperature" value={x.phase} options={[{ value: "s", label: "Solid" }, { value: "l", label: "Liquid" }, { value: "g", label: "Gas" }, { value: "aq", label: "Dissolved in water" }]} onChange={(v) => set(x.id, { phase: v as Phase })} />
                <div className={styles.field}>
                  <label htmlFor={`${x.id}-color`}>Color</label>
                  <input id={`${x.id}-color`} type="color" className={styles.color} value={x.color ?? "#ffffff"} onChange={(e) => set(x.id, { color: e.target.value }, "color")} />
                </div>
              </Row>
              <Row>
                <NumberField label="Heat of formation" unit="kJ/mol" optional value={x.dHf} onChange={(dHf) => set(x.id, { dHf }, "dHf")} />
                <NumberField label="Entropy S°" unit="J/(mol K)" optional value={x.S} onChange={(S) => set(x.id, { S }, "S")} />
              </Row>
              <Row>
                <NumberField label="Specific heat" unit="J/(g K)" optional min={0.0001} value={x.cp} onChange={(cp) => set(x.id, { cp }, "cp")} />
                <NumberField label="Density" unit="g/mL" optional min={0.000001} value={x.density} onChange={(density) => set(x.id, { density }, "d")} />
              </Row>
              <NumbersField label="pKa values" hint="Up to 4, separated by commas." max={4} value={x.pKa} onChange={(pKa) => set(x.id, { pKa }, "pKa")} />
              <fieldset className={styles.lines}>
                <legend>Hazards</legend>
                <div className={styles.checks}>
                  {HAZARDS.map((h) => (
                    <Check key={h} label={h === "gas-pressure" ? "gas under pressure" : h} checked={!!x.hazards?.includes(h)} onChange={(v) => set(x.id, { hazards: v ? [...(x.hazards ?? []), h] : x.hazards?.filter((y) => y !== h) })} />
                  ))}
                </div>
              </fieldset>
              <TextField label="Where the values come from" value={x.source ?? ""} max={200} placeholder="NIST WebBook, CRC Handbook…" onChange={(source) => set(x.id, { source: source || undefined }, "src")} />
            </Item>
          );
        })}
      </ul>
      {blocked && (
        <p className={styles.inlineIssue} data-level="error" role="alert">
          {blocked}
        </p>
      )}
      {spec.species.length < 40 && (
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            const id = freshId(spec, "chemical");
            edit((s) => ({ ...s, species: [...s.species, { id, name: "New chemical", formula: "NaCl", phase: "s" }] }));
            setOpen(id);
          }}
        >
          <Icon name="plus" size={14} /> Add a chemical
        </button>
      )}
    </section>
  );
}
