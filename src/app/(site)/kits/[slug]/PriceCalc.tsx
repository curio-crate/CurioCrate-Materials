"use client";

import { useState } from "react";
import { dollars, unitsFor } from "@/lib/pricing";
import styles from "./product.module.css";

/** How many kits a class needs and what it costs, using what one kit serves (one student, a group, or a class set). */
export function PriceCalc({ kitCents, refillCents, serves, size }: { kitCents: number; refillCents: number | null; serves: string; size: number | null }) {
  const [students, setStudents] = useState(32);
  const [perGroup, setPerGroup] = useState(size ?? 4);
  const [runs, setRuns] = useState(1);
  const units = unitsFor(students, serves, serves === "group" ? perGroup : size);
  const kits = units * kitCents;
  const refills = refillCents ? units * Math.max(0, runs - 1) * refillCents : 0;
  return (
    <div className={styles.calc} aria-label="Price calculator">
      <label>
        Students <input type="number" min={1} max={500} value={students} onChange={(e) => setStudents(Math.max(1, Number(e.target.value) || 1))} className="input" />
      </label>
      {serves === "group" && (
        <label>
          Per lab group <input type="number" min={1} max={8} value={perGroup} onChange={(e) => setPerGroup(Math.max(1, Number(e.target.value) || 1))} className="input" />
        </label>
      )}
      <label>
        Runs this year <input type="number" min={1} max={20} value={runs} onChange={(e) => setRuns(Math.max(1, Number(e.target.value) || 1))} className="input" />
      </label>
      <p className={styles.calcOut} aria-live="polite">
        {units} kits × {dollars(kitCents)} = <b>{dollars(kits)}</b>
        {refills > 0 && (
          <>
            <br />+ {units * (runs - 1)} refills × {dollars(refillCents!)} = <b>{dollars(refills)}</b>
          </>
        )}
        <br />
        <span>{dollars(Math.round((kits + refills) / students))} per student · kit lessons always free</span>
      </p>
    </div>
  );
}
