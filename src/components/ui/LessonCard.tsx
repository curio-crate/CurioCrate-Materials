import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./Icon";

export type LessonCardState = "open" | "locked" | "assigned" | "opened" | "done";

export type LessonCardItem = {
  title: string;
  summary?: string;
  /** content type: instructions | lab | video | pdf | interactive | training | manual */
  type: string;
  typeLabel: string;
  minutes?: number | null;
  kitName?: string;
  /** kit accent: lum | blue | gold */
  cap?: string | null;
  ngss?: string[];
  href: string;
};

const STATE_TEXT: Record<LessonCardState, { text: string; icon: string } | null> = {
  open: null,
  locked: { text: "Locked", icon: "lock" },
  assigned: { text: "Assigned", icon: "check" },
  opened: { text: "Started", icon: "clock" },
  done: { text: "Done", icon: "check" },
};

/**
 * One lesson, lab, video or handout. The same card in the library, on kit pages and on the student home, so an item
 * always looks the same wherever it appears. It answers: what is it, how long, which kit, and can I open it.
 * `size="big"` is the student home's large card; `action` is a slot at the right (a switch, a button).
 */
export function LessonCard({ item, state = "open", size = "row", cta, action }: { item: LessonCardItem; state?: LessonCardState; size?: "row" | "big"; cta?: string; action?: ReactNode }) {
  const s = STATE_TEXT[state];
  return (
    <div className={`sx-lesson sx-lesson-${size} sx-lesson-${state}`} data-cap={item.cap ?? undefined}>
      <span className="sx-lesson-icon" aria-hidden="true">
        <Icon name={state === "done" ? "check" : item.type} size={size === "big" ? 26 : 18} />
      </span>
      <span className="sx-lesson-body">
        <Link href={item.href} className="sx-lesson-title">
          {item.title}
        </Link>
        {item.summary && size === "big" && <span className="sx-lesson-summary">{item.summary}</span>}
        <span className="sx-lesson-meta">
          <span>{item.typeLabel}</span>
          {!!item.minutes && <span>{item.minutes} min</span>}
          {item.kitName && <span>{item.kitName}</span>}
          {item.ngss?.slice(0, 2).map((n) => (
            <span key={n} className="sx-ngss">
              {n}
            </span>
          ))}
          {s && (
            <span className={`sx-lesson-state sx-lesson-state-${state}`}>
              <Icon name={s.icon} size={13} /> {s.text}
            </span>
          )}
        </span>
      </span>
      {action}
      {cta && (
        <Link href={item.href} className={`btn ${size === "big" ? "btn-solid btn-lg" : "btn-sm"}`} aria-label={`${cta}: ${item.title}`}>
          {cta} <Icon name="arrow" size={15} />
        </Link>
      )}
    </div>
  );
}
