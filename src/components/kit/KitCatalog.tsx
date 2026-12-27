"use client";

/*
 * The landing page's kit catalog: one kit in the centre, the others either side. Swipe, scroll, use the arrows or the
 * arrow keys to bring the next one to the centre. Tap the centre kit for what's inside and how to order.
 * Ordering needs a teacher account, so "Order" goes through sign-in first and comes back to the order form.
 */
import Link from "next/link";
import { type CSSProperties, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui/Icon";
import { KitArt } from "./KitArt";
import styles from "./KitCatalog.module.css";

export type CatalogKit = {
  slug: string;
  name: string;
  shortName: string;
  gradeBand: string;
  tagline: string;
  description: string;
  available: boolean;
  accent: "lum" | "blue" | "gold";
  inTheBox: string[];
  ngss: string[];
  image: string | null;
  lessons: number;
  labs: number;
  /** "One kit = one student", from the product's setting in Studio. */
  serves: string;
};

export function KitCatalog({ kits, signedIn, open: openSlug }: { kits: CatalogKit[]; signedIn: boolean; open?: string | null }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  // The detail sheet is a portal on <body>: only after hydration (the server has no document).
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const [detail, setDetail] = useState<CatalogKit | null>(() => kits.find((k) => k.slug === openSlug) ?? null);

  const go = useCallback((i: number) => {
    const el = track.current?.children[i] as HTMLElement | undefined;
    el?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", inline: "center", block: "nearest" });
  }, []);

  // Which card is in the centre: the one closest to the track's middle.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const mid = el.scrollLeft + el.clientWidth / 2;
        let best = 0;
        let dist = Infinity;
        Array.from(el.children).forEach((c, i) => {
          const h = c as HTMLElement;
          const d = Math.abs(h.offsetLeft + h.offsetWidth / 2 - mid);
          if (d < dist) {
            dist = d;
            best = i;
          }
        });
        setIndex(best);
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => {
    if (openSlug) document.getElementById("kits")?.scrollIntoView({ block: "start" });
  }, [openSlug]);

  return (
    <div className={styles.catalog}>
      <div
        className={styles.track}
        ref={track}
        role="region"
        aria-roledescription="carousel"
        aria-label="Kits"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") go(Math.min(kits.length - 1, index + 1));
          if (e.key === "ArrowLeft") go(Math.max(0, index - 1));
        }}
      >
        {kits.map((k, i) => (
          <article key={k.slug} className={styles.slide} data-active={i === index || undefined} aria-roledescription="slide" aria-label={`${i + 1} of ${kits.length}: ${k.name}`}>
            <button type="button" className={styles.card} onClick={() => (i === index ? setDetail(k) : go(i))}>
              <span className={styles.stage} data-cap={k.accent}>
                {k.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- pre-rendered product shot with transparency
                  <img src={k.image} alt="" className={styles.photo} loading={i === 0 ? "eager" : "lazy"} />
                ) : (
                  <span className={styles.art}>
                    <KitArt kit={k.slug} />
                  </span>
                )}
                {!k.available && <span className={styles.soon}>Coming soon</span>}
              </span>
              <span className={styles.meta}>
                <span className={styles.grade}>{k.gradeBand}</span>
                <span className={styles.name}>{k.name}</span>
                <span className={styles.tag}>{k.tagline}</span>
              </span>
            </button>
          </article>
        ))}
      </div>
      <div className={styles.controls}>
        <button type="button" className={styles.arrow} onClick={() => go(Math.max(0, index - 1))} disabled={index === 0} aria-label="Previous kit">
          <Icon name="back" size={18} />
        </button>
        <div className={styles.dots} role="tablist" aria-label="Choose a kit">
          {kits.map((k, i) => (
            <button key={k.slug} type="button" role="tab" aria-selected={i === index} aria-label={k.shortName} className={styles.dot} onClick={() => go(i)} />
          ))}
        </div>
        <button type="button" className={styles.arrow} onClick={() => go(Math.min(kits.length - 1, index + 1))} disabled={index === kits.length - 1} aria-label="Next kit">
          <Icon name="arrow" size={18} />
        </button>
      </div>
      {detail && mounted && <KitDetail kit={detail} signedIn={signedIn} onClose={() => setDetail(null)} />}
    </div>
  );
}

function KitDetail({ kit, signedIn, onClose }: { kit: CatalogKit; signedIn: boolean; onClose: () => void }) {
  const [qty, setQty] = useState(10);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<number | null>(null);
  const orderHref = `/order/${kit.slug}?qty=${qty}`;
  const href = signedIn ? orderHref : `/signin?as=teacher&next=${encodeURIComponent(orderHref)}`;

  const requestClose = useCallback(() => {
    if (closing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onClose();
      return;
    }
    setClosing(true);
    closeTimer.current = window.setTimeout(onClose, 180);
  }, [closing, onClose]);

  useEffect(() => {
    return () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && requestClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [requestClose]);
  // On <body>, so the page's ease-in transform can't pull it off-centre.
  return createPortal(
    <div
      className={styles.modal}
      data-closing={closing || undefined}
      role="dialog"
      aria-modal="true"
      aria-labelledby="kit-detail-title"
      onClick={(e) => e.target === e.currentTarget && requestClose()}
    >
      <div className={styles.sheet}>
        <button type="button" className={styles.close} onClick={requestClose} aria-label="Close" autoFocus>
          ×
        </button>
        <div className={styles.sheetArt} data-cap={kit.accent}>
          {kit.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={kit.image} alt={`Everything in the ${kit.name}, laid out`} />
          ) : (
            <KitArt kit={kit.slug} />
          )}
        </div>
        <div className={styles.sheetBody}>
          <p className={styles.grade}>{kit.gradeBand}</p>
          <h3 id="kit-detail-title" className={styles.sheetTitle}>
            {kit.name}
          </h3>
          <p className={styles.sheetLead}>{kit.description}</p>
          <ul className={styles.facts}>
            <li style={{ "--i": 0 } as CSSProperties}>
              <b>{kit.lessons || "—"}</b> {kit.lessons === 1 ? "lesson" : "lessons"}
            </li>
            <li style={{ "--i": 1 } as CSSProperties}>
              <b>{kit.labs}</b> online {kit.labs === 1 ? "lab" : "labs"}
            </li>
            <li style={{ "--i": 2 } as CSSProperties}>
              <b>{kit.ngss[0] ?? "NGSS"}</b> NGSS
            </li>
          </ul>
          <p className={styles.boxTitle}>In the box</p>
          <ul className={styles.box}>
            {kit.inTheBox.map((x, i) => (
              <li key={x} style={{ "--i": i } as CSSProperties}>
                <Icon name="check" size={14} /> {x}
              </li>
            ))}
          </ul>
          {kit.available ? (
            <div className={styles.order}>
              <label className={styles.qty}>
                <span>Kits</span>
                <span className={styles.stepper}>
                  <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="One fewer">
                    −
                  </button>
                  <input type="number" min={1} max={500} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(500, Number(e.target.value) || 1)))} aria-label="How many kits" />
                  <button type="button" onClick={() => setQty((q) => Math.min(500, q + 1))} disabled={qty >= 500} aria-label="One more">
                    +
                  </button>
                </span>
              </label>
              <Link href={href} className="btn btn-solid btn-lg">
                {signedIn ? "Order" : "Sign in to order"} <Icon name="arrow" size={16} />
              </Link>
              <Link href="/demo" className="btn btn-lg">
                Try the lab
              </Link>
              <p className={styles.small}>{kit.serves}. Pay by card or school purchase order.</p>
            </div>
          ) : (
            <p className={styles.small}>In development. Sign in and we&rsquo;ll tell you when it ships.</p>
          )}
        </div>
      </div>
    </div>,
    document.querySelector(".site") ?? document.body,
  );
}
