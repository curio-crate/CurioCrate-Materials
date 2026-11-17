import type { ReactNode } from "react";
import { Icon } from "./Icon";

/** An empty area: what goes here, and the one action that fills it. */
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="sx-empty">
      <strong>{title}</strong>
      {children && <span>{children}</span>}
      {action}
    </div>
  );
}

/** Something went wrong: what, in plain words, and a way out. */
export function ErrorState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="sx-empty sx-error" role="alert">
      <strong>{title}</strong>
      {children && <span>{children}</span>}
      {action}
    </div>
  );
}

/** Loading placeholder shaped like the content: `rows` blocks of the given height. */
export function Skeleton({ rows = 3, height = 72 }: { rows?: number; height?: number }) {
  return (
    <div className="sx-loading" aria-busy="true" aria-label="Loading" style={{ display: "grid", gap: 12 }}>
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className="sx-skel" style={{ height }} />
      ))}
    </div>
  );
}

/** The result of the last action, passed in the address as ?ok=… or ?err=… (works without JavaScript). */
export function Flash({ ok, err }: { ok?: string | string[]; err?: string | string[] }) {
  if (typeof err === "string" && err)
    return (
      <p className="alert alert-danger" role="alert">
        {err}
      </p>
    );
  if (typeof ok === "string" && ok)
    return (
      <p className="alert alert-success" role="status">
        <Icon name="check" size={16} /> {ok}
      </p>
    );
  return null;
}

/** "3 of 5 done" with a bar. */
export function ProgressBar({ done, total, label = "done" }: { done: number; total: number; label?: string }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="sx-progress">
      <span className="sx-progress-text">
        <strong>
          {done} of {total}
        </strong>{" "}
        {label}
      </span>
      <span className="sx-progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={`${done} of ${total} ${label}`}>
        <span style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

const STATUS = { todo: { text: "Not started", icon: null }, opened: { text: "Opened", icon: "clock" }, done: { text: "Done", icon: "check" } } as const;

/** Where a student is with one item. Text plus icon, never color alone. */
export function StatusPill({ state }: { state: keyof typeof STATUS }) {
  const s = STATUS[state];
  return (
    <span className={`sx-status sx-status-${state}`}>
      {s.icon && <Icon name={s.icon} size={13} />}
      {s.text}
    </span>
  );
}

/** A fixed strip that says, unmistakably, that what's below is a demo. */
export function DemoBanner({ children = "Nothing here is saved, and the students shown are examples." }: { children?: ReactNode }) {
  return (
    <p className="sx-demo-banner" role="note">
      <strong>Demo</strong>
      <span>{children}</span>
    </p>
  );
}
