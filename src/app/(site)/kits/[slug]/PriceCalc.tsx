"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { Icon } from "@/components/ui/Icon";
import { dollars, unitsFor } from "@/lib/pricing";
import styles from "./product.module.css";

const PRESETS = [
  { label: "1 class (30)", students: 30, runs: 1 },
  { label: "3 periods (90)", students: 90, runs: 1 },
  { label: "Grade level (150)", students: 150, runs: 1 },
] as const;

/** How many kits a class needs and what it costs, using what one kit serves (one student, a group, or a class set). */
export function PriceCalc({
  slug,
  kitCents,
  refillCents,
  serves,
  size,
}: {
  slug: string;
  kitCents: number;
  refillCents: number | null;
  serves: string;
  size: number | null;
}) {
  const [students, setStudents] = useState(32);
  const [perGroup, setPerGroup] = useState(size ?? 4);
  const [runs, setRuns] = useState(1);
  const units = unitsFor(students, serves, serves === "group" ? perGroup : size);
  const kits = units * kitCents;
  const refills = refillCents ? units * Math.max(0, runs - 1) * refillCents : 0;
  const perStudent = Math.round((kits + refills) / students);
  const orderHref = `/signin?as=teacher&next=${encodeURIComponent(`/order/${slug}?qty=${units}`)}`;

  return (
    <div className={styles.calc} aria-label="Price calculator">
      <div className={styles.calcPresets} role="group" aria-label="Class size presets">
        <ul className="sx-chips">
          {PRESETS.map((p) => (
            <li key={p.label}>
              <button
                type="button"
                className="sx-chip"
                aria-pressed={students === p.students && runs === p.runs}
                onClick={() => {
                  setStudents(p.students);
                  setRuns(p.runs);
                }}
              >
                {p.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.calcInputs}>
        <label>
          Students{" "}
          <input
            type="number"
            min={1}
            max={500}
            value={students}
            onChange={(e) => setStudents(Math.max(1, Number(e.target.value) || 1))}
            className="input"
          />
        </label>
        {serves === "group" && (
          <label>
            Per lab group{" "}
            <input
              type="number"
              min={1}
              max={8}
              value={perGroup}
              onChange={(e) => setPerGroup(Math.max(1, Number(e.target.value) || 1))}
              className="input"
            />
          </label>
        )}
        <label>
          Runs this year{" "}
          <input
            type="number"
            min={1}
            max={20}
            value={runs}
            onChange={(e) => setRuns(Math.max(1, Number(e.target.value) || 1))}
            className="input"
          />
        </label>
      </div>
      <div className={styles.calcSummary}>
        <p className={styles.calcOut} aria-live="polite">
          <AnimatedNumber value={units} /> {units === 1 ? "kit" : "kits"} × {dollars(kitCents)} ={" "}
          <b>
            <AnimatedNumber value={kits} divisor={100} decimals={2} prefix="$" />
          </b>
          {refills > 0 && (
            <>
              <br />+ <AnimatedNumber value={units * (runs - 1)} /> refills × {dollars(refillCents!)} ={" "}
              <b>
                <AnimatedNumber value={refills} divisor={100} decimals={2} prefix="$" />
              </b>
            </>
          )}
          <br />
          <span>
            <AnimatedNumber value={perStudent} divisor={100} decimals={2} prefix="$" /> per student · kit lessons always free
          </span>
        </p>
        <Link href={orderHref} className="btn btn-solid">
          Order {units} {units === 1 ? "kit" : "kits"} <Icon name="arrow" size={16} />
        </Link>
      </div>
    </div>
  );
}
