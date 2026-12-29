/*
 * The end of the demo: the whole Luminol package, revealed piece by piece on a dark stage. The demo was one swab;
 * this shows everything a class gets with the real kit.
 */
import s from "./reveal.module.css";

const PIECES = [
  { id: "manual", title: "Field Manual", sub: "60 pages · one per student" },
  { id: "lessons", title: "6 lessons", sub: "A.0 to A.5 · slides included" },
  { id: "guide", title: "Teacher guide", sub: "Answer key · timings · setup" },
  { id: "sheets", title: "Worksheets", sub: "Evidence log · class board" },
  { id: "lab", title: "Full online lab", sub: "All 6 swabs · 3 suspects" },
  { id: "badge", title: "Level 2 certificate", sub: "Every student earns it" },
] as const;

function Art({ id }: { id: (typeof PIECES)[number]["id"] }) {
  switch (id) {
    case "manual":
      return (
        <span className={s.book}>
          <span className={s.bookGlow} />
          <b>LUMINOL</b>
          <b>FIELD MANUAL</b>
          <i>CASE LMN-2026</i>
        </span>
      );
    case "lessons":
      return (
        <span className={s.slides}>
          {["A.5", "A.4", "A.3", "A.2", "A.1", "A.0"].map((x, i) => (
            <span key={x} style={{ transform: `translate(${i * 7}px, ${i * -6}px)` }}>
              {x}
            </span>
          ))}
        </span>
      );
    case "guide":
      return (
        <span className={`${s.book} ${s.guide}`}>
          <b>TEACHER</b>
          <b>GUIDE</b>
          <i>ANSWER KEY INSIDE</i>
        </span>
      );
    case "sheets":
      return (
        <span className={s.sheets}>
          <span />
          <span />
          <span>
            <b>EVIDENCE LOG</b>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <i key={n}>
                WELL {n} <em />
              </i>
            ))}
          </span>
        </span>
      );
    case "lab":
      return (
        <span className={s.screen}>
          <span className={s.screenGlow} />
          <span className={s.screenBar} />
        </span>
      );
    case "badge":
      return (
        <span className={s.badge}>
          <small>LEVEL</small>
          <b>2</b>
          <small>CLEARANCE</small>
        </span>
      );
  }
}

export function PackageReveal() {
  return (
    <article className={s.stage} aria-labelledby="pkg-title">
      <div className={s.rays} aria-hidden="true" />
      <p className={s.kicker}>Swab 1 glowed. That was one swab.</p>
      <h2 id="pkg-title" className={s.title}>
        The whole case. <span>In one box.</span>
      </h2>
      <div className={s.hero}>
        {/* eslint-disable-next-line @next/next/no-img-element -- pre-rendered product shot */}
        <img src="/kits/luminol-flatlay.webp" alt="The Luminol kit, opened, with everything laid out" />
      </div>
      <ul className={s.grid}>
        {PIECES.map((p, i) => (
          <li key={p.id} className={s.piece} style={{ animationDelay: `${0.9 + i * 0.18}s` }}>
            <span className={s.art} aria-hidden="true">
              <Art id={p.id} />
            </span>
            <b>{p.title}</b>
            <small>{p.sub}</small>
          </li>
        ))}
      </ul>
    </article>
  );
}
