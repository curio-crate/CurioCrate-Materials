import Link from "next/link";
import { Icon } from "./Icon";

export type ChecklistStep = { title: string; text: string; done: boolean; href: string; cta: string };

/**
 * First-run steps for a new teacher. Finished steps are ticked; the first unfinished one is the page's primary action.
 * Render it only while something is left to do.
 */
export function Checklist({ title, steps }: { title: string; steps: ChecklistStep[] }) {
  const doneCount = steps.filter((s) => s.done).length;
  const nextIndex = steps.findIndex((s) => !s.done);
  const pct = steps.length ? Math.round((doneCount / steps.length) * 100) : 0;
  return (
    <section className="sx-checklist" aria-labelledby="checklist-title">
      <div className="sx-checklist-head">
        <h2 id="checklist-title" className="h3">
          {title}
        </h2>
        <span className="sx-checklist-count">
          {doneCount} of {steps.length} done
        </span>
      </div>
      <span className="sx-checklist-bar" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </span>
      <ol>
        {steps.map((s, i) => (
          <li key={s.title} className={s.done ? "is-done" : i === nextIndex ? "is-next" : ""} aria-current={i === nextIndex ? "step" : undefined}>
            <span className="sx-checklist-mark" aria-hidden="true">
              {s.done ? <Icon name="check" size={16} /> : i + 1}
            </span>
            <span className="sx-checklist-body">
              <strong>
                {s.title}
                {s.done && <span className="sr-only"> (done)</span>}
              </strong>
              <span>{s.text}</span>
            </span>
            {!s.done && (
              <Link href={s.href} className={`btn btn-sm ${i === nextIndex ? "btn-solid" : ""}`}>
                {s.cta}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
