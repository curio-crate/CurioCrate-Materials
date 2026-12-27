"use client";

import { useId, useState } from "react";
import type { SpeciesInfo } from "@/lib/lab-sim";
import { prettyFormula, speciesList, useEditor } from "./context";
import styles from "./editor.module.css";

const plain = (s: string) => s.toLowerCase().replace(/[\s^()]/g, "");

/** Search the chemical library (and this lab's own chemicals) by name or formula. */
export function SpeciesPicker({ label, onPick }: { label: string; onPick: (s: SpeciesInfo) => void }) {
  const { spec } = useEditor();
  const [q, setQ] = useState("");
  const id = useId();
  const needle = plain(q);
  const score = (s: SpeciesInfo) => (plain(s.formula) === needle ? 0 : plain(s.name).startsWith(needle) ? 1 : plain(s.formula).startsWith(needle) ? 2 : 3);
  const hits = needle ? speciesList(spec).filter((s) => plain(s.name).includes(needle) || plain(s.formula).includes(needle)).sort((a, b) => score(a) - score(b)).slice(0, 8) : [];
  const pick = (s: SpeciesInfo) => {
    onPick(s);
    setQ("");
  };
  return (
    <div className={styles.picker}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="input"
        type="search"
        autoComplete="off"
        placeholder="Name or formula, like HCl"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && hits[0]) {
            e.preventDefault();
            pick(hits[0]);
          }
        }}
      />
      {needle && (
        <ul aria-label="Matching chemicals">
          {hits.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => pick(s)}>
                <span className={styles.swatch} style={{ background: s.color ?? "transparent" }} aria-hidden="true" />
                <b>{prettyFormula(s.formula)}</b> {s.name}
                {s.hazards.length > 0 && <small>{s.hazards.join(", ")}</small>}
              </button>
            </li>
          ))}
          {!hits.length && <li className={styles.empty}>Not in the library. You can add it under Chemistry.</li>}
        </ul>
      )}
    </div>
  );
}
