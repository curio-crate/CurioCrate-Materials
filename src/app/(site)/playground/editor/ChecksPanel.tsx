"use client";

import { Icon } from "@/components/ui/Icon";
import type { Issue, Reading } from "@/lib/lab-studio/spec";
import { useEditor, type Section } from "./context";
import styles from "./editor.module.css";

const AREA: Record<Issue["area"], string> = { hazard: "Hazard", invalid: "Can’t run", science: "Science", limit: "Model limit", teach: "Teaching" };

function goTo(i: Issue): Section {
  const w = i.where;
  if (w?.reaction || w?.species) return "chemistry";
  if (w?.param || w?.display) return "data";
  if (w?.step) return "steps";
  if (w?.question) return "questions";
  if (w?.object) return "bench";
  return i.area === "teach" ? "about" : i.area === "science" || i.area === "hazard" ? "chemistry" : "bench";
}

export function ChecksPanel() {
  const { issues, open, select, spec } = useEditor();
  const count = (l: Issue["level"]) => issues.filter((i) => i.level === l).length;
  return (
    <section className={styles.block}>
      <h3>Checks</h3>
      {spec.mode === "code" && <p className={styles.fieldHint}>This lab runs JavaScript. These checks cover its description, not the science inside the code.</p>}
      {!issues.length ? (
        <p className={styles.allGood}>
          <Icon name="check" size={18} /> No problems found.
        </p>
      ) : (
        <p className={styles.fieldHint}>
          {count("error")} to fix before publishing, {count("warning")} to look at, {count("info")} good to know.
        </p>
      )}
      <ul className={styles.issues}>
        {issues.map((i, n) => (
          <li key={`${i.code}${n}`} data-level={i.level}>
            <button
              type="button"
              onClick={() => {
                select(i.where?.object ?? null);
                open(goTo(i));
              }}
            >
              <b>{i.level === "error" ? `Fix: ${AREA[i.area]}` : AREA[i.area]}</b>
              <span>{i.message}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Live numbers while testing. A reading the model can't give shows its reason, never a stand-in number. */
export function ReadingsPanel({ t, values, limits }: { t: number; values: Record<string, Reading>; limits: Issue[] }) {
  const { spec } = useEditor();
  const label = (id: string) => spec.objects.find((o) => o.id === id)?.label ?? id;
  return (
    <>
      <section className={styles.block}>
        <h3>Live readings</h3>
        <p className={styles.fieldHint}>Experiment clock: {t < 120 ? `${t.toFixed(1)} s` : `${(t / 60).toFixed(1)} min`}</p>
        <dl className={styles.readings}>
          {Object.entries(values).map(([id, r]) => (
            <div key={id} data-ok={r.ok || undefined}>
              <dt>{label(id)}</dt>
              <dd>{r.ok ? r.text : "Not modelled"}</dd>
              {!r.ok && <dd className={styles.reason}>{r.reason}</dd>}
            </div>
          ))}
        </dl>
        {!Object.keys(values).length && <p className={styles.empty}>Add instruments to the bench to see their readings here.</p>}
      </section>
      {limits.length > 0 && (
        <section className={styles.block}>
          <h3>While it ran</h3>
          {limits.map((i, n) => (
            <p key={n} className={styles.inlineIssue} data-level={i.level}>
              {i.message}
            </p>
          ))}
        </section>
      )}
    </>
  );
}
