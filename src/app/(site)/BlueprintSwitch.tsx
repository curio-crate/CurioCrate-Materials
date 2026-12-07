"use client";

import { useState } from "react";
import styles from "./landing.module.css";

/** Interactive example lesson switch inside the hero Blueprint schematic (Station 2). */
export function BlueprintSwitch({ initial, label }: { initial: boolean; label: string }) {
  const [on, setOn] = useState(initial);
  return (
    <button
      type="button"
      className={styles.miniSwitch}
      aria-pressed={on}
      aria-label={`Toggle ${label}`}
      onClick={() => setOn((v) => !v)}
    />
  );
}
