"use client";

import { useState } from "react";
import styles from "./product.module.css";

const usd = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** How many kits a class needs and what it costs: one kit per lab group, refills for each later run. */
export function PriceCalc({ kitCents, refillCents }: { kitCents: number; refillCents: number | null }) {
  const [students, setStudents] = useState(32);
  const [perGroup, setPerGroup] = useState(4);
  const [runs, setRuns] = useState(1);
  const groups = Math.max(1, Math.ceil(students / Math.max(1, perGroup)));
  const kits = groups * kitCents;
  const refills = refillCents ? groups * Math.max(0, runs - 1) * refillCents : 0;
  return (
    <div className={styles.calc} aria-label="Price calculator">
      <label>
        Students <input type="number" min={1} max={500} value={students} onChange={(e) => setStudents(Math.max(1, Number(e.target.value) || 1))} className="input" />
      </label>
      <label>
        Per lab group <input type="number" min={1} max={8} value={perGroup} onChange={(e) => setPerGroup(Math.max(1, Number(e.target.value) || 1))} className="input" />
      </label>
      <label>
        Runs this year <input type="number" min={1} max={20} value={runs} onChange={(e) => setRuns(Math.max(1, Number(e.target.value) || 1))} className="input" />
      </label>
      <p className={styles.calcOut} aria-live="polite">
        {groups} kits × {usd(kitCents)} = <b>{usd(kits)}</b>
        {refills > 0 && (
          <>
            <br />+ {groups * (runs - 1)} refills × {usd(refillCents!)} = <b>{usd(refills)}</b>
          </>
        )}
        <br />
        <span>
          {usd(Math.round((kits + refills) / students))} per student · kit lessons always free
        </span>
      </p>
    </div>
  );
}
