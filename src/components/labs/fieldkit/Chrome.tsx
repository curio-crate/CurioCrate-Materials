/*
 * The Field Manual look, as components every CurioCrate case lab shares: the manual's running head and section bar,
 * the page foot, speaker quotes with portraits, boxes, FIG. captions, the brightness strip and stamps.
 * See CLAUDE.md, "Online labs", for the rules these encode.
 */
import type { ReactNode } from "react";
import { fieldkitFonts } from "./fonts";
import { Portrait, type PersonId } from "./portraits";
import s from "./fieldkit.module.css";

export { s as fk };

export function Kit({ children, label, className }: { children: ReactNode; label: string; className?: string }) {
  return (
    <section className={`${s.kit} ${fieldkitFonts} ${className ?? ""}`} aria-label={label}>
      {children}
    </section>
  );
}

export function RunningHead({ manual, section, tools }: { manual: string; section: string; tools?: ReactNode }) {
  return (
    <header className={s.head}>
      <div className={s.headLeft}>
        <span className={s.headTitle}>{manual}</span>
        <span className={s.headSection}>{section}</span>
      </div>
      {tools && <div className={s.headTools}>{tools}</div>}
    </header>
  );
}

export function SectionBar({ sections, current }: { sections: { id: string; title: string }[]; current: number }) {
  return (
    <nav className={s.bar} aria-label="Sections of the case">
      {sections.map((x, i) => (
        <div key={x.id} className={s.barSeg} data-state={i < current ? "done" : i === current ? "now" : "todo"} aria-current={i === current ? "step" : undefined}>
          <span className={s.barLabel}>
            {x.id.startsWith("A.") ? `${x.id} ` : ""}
            {x.title}
          </span>
        </div>
      ))}
    </nav>
  );
}

export function PageFoot({ caseNo, page, total }: { caseNo: string; page: number; total: number }) {
  return (
    <footer className={s.foot}>
      <span>{caseNo}</span>
      <span>
        Manual p. {page} / {total}
      </span>
    </footer>
  );
}

export type Cast = Record<string, { name: string; role: string; person: PersonId }>;

export function Quote({ who, cast, children, tone, size = 64 }: { who: string; cast: Cast; children: ReactNode; tone?: "info" | "warn" | "ok"; size?: number }) {
  const c = cast[who];
  return (
    <figure className={s.quote} style={{ margin: 0 }}>
      <div className={s.portraitWrap}>
        <Portrait who={c.person} size={size} framed={false} />
      </div>
      <div>
        <figcaption className={s.quoteName}>
          {c.name} <span className={s.quoteRole}>· {c.role}</span>
        </figcaption>
        <blockquote className={s.quoteText} data-tone={tone} style={{ margin: "4px 0 0" }}>
          {children}
        </blockquote>
      </div>
    </figure>
  );
}

export function Box({ title, tone, children }: { title?: string; tone?: "tint" | "amber" | "ink"; children: ReactNode }) {
  return (
    <div className={s.box} data-tone={tone}>
      {title && <p className={s.boxTitle}>{title}</p>}
      {children}
    </div>
  );
}

export function Fig({ n, children }: { n?: number | string; children: ReactNode }) {
  return (
    <p className={s.fig}>
      {n !== undefined && <b>FIG. {n} · </b>}
      {children}
    </p>
  );
}

export function Stamp({ children }: { children: ReactNode }) {
  return <span className={s.stamp}>{children}</span>;
}

/** The brightness scale every analyst rates against (Luminol Field Manual, Fig. 11). A radio group. */
export const STRIP = ["NOTHING", "MAYBE?", "FAINT", "CLEAR", "BRIGHT", "VIVID"] as const;
export function BrightnessStrip({ value, onChange, label }: { value: number | null; onChange: (v: number) => void; label: string }) {
  return (
    <div className={s.strip} role="radiogroup" aria-label={label}>
      {STRIP.map((w, i) => (
        <button
          key={w}
          type="button"
          role="radio"
          aria-checked={value === i}
          className={s.stripCell}
          onClick={() => onChange(i)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowUp") onChange(Math.min(5, (value ?? -1) + 1));
            if (e.key === "ArrowLeft" || e.key === "ArrowDown") onChange(Math.max(0, (value ?? 1) - 1));
          }}
        >
          <span className={s.stripDot} style={{ background: i === 0 ? "#020607" : `radial-gradient(circle, rgba(140,250,255,${0.18 + i * 0.16}) 0%, rgba(47,190,200,${0.08 + i * 0.12}) ${30 + i * 9}%, rgba(2,6,7,1) 100%)`, boxShadow: i >= 3 ? `0 0 ${i * 5}px rgba(114,241,255,${i * 0.12})` : undefined }} />
          <span className={s.stripNum}>{i}</span>
          <span className={s.stripWord}>{w}</span>
        </button>
      ))}
    </div>
  );
}
