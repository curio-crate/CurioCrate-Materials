"use client";

import { useState } from "react";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { Icon } from "@/components/ui/Icon";
import { dollars, priceOrder } from "@/lib/pricing";
import { createQuoteAction } from "./actions";
import styles from "./order.module.css";

/** The order form, with the total worked out as you type (the same math the quote uses). */
export function OrderForm(props: { slug: string; item: "kit" | "refill"; unitCents: number; freeLeft: number; paidLeft: number | null; max: number; start: number; servesLabel: string; seller: string }) {
  const [raw, setRaw] = useState(String(props.start));
  const qty = Math.max(0, Math.min(props.max, Math.floor(Number(raw) || 0)));
  const p = priceOrder({ quantity: qty, unitCents: props.unitCents, freeLeft: props.freeLeft, paidCapLeft: props.paidLeft });
  const step = (d: number) => setRaw(String(Math.max(1, Math.min(props.max, qty + d))));
  return (
    <form action={createQuoteAction} className={styles.live}>
      <input type="hidden" name="slug" value={props.slug} />
      <input type="hidden" name="item" value={props.item} />
      <label className={styles.field} htmlFor="qty">
        <span>{props.item === "refill" ? "How many refills?" : "How many kits?"}</span>
      </label>
      <div className={styles.stepper}>
        <button type="button" onClick={() => step(-1)} aria-label="One fewer" disabled={qty <= 1}>
          −
        </button>
        <input id="qty" name="qty" type="number" inputMode="numeric" min={1} max={props.max} value={raw} onChange={(e) => setRaw(e.target.value)} onBlur={() => setRaw(String(Math.max(1, qty)))} required className="input" />
        <button type="button" onClick={() => step(1)} aria-label="One more" disabled={qty >= props.max}>
          +
        </button>
      </div>
      <small className={styles.small}>
        {props.servesLabel}.{props.max < 100000 ? ` Up to ${props.max} for your school.` : ""}
      </small>
      <fieldset className={styles.pay}>
        <legend>Pay by</legend>
        <label>
          <input type="radio" name="pay" value="po" defaultChecked /> School purchase order
        </label>
        <label>
          <input type="radio" name="pay" value="card" /> Card
        </label>
      </fieldset>
      <div className={styles.total} aria-live="polite">
        {p.freeUnits > 0 && (
          <span className={styles.line}>
            {p.freeUnits} free <b>{dollars(0)}</b>
          </span>
        )}
        {p.paidUnits > 0 && (
          <span className={styles.line}>
            {p.paidUnits} × {dollars(props.unitCents)} <b>{dollars(p.subtotalCents)}</b>
          </span>
        )}
        <span className={styles.grand}>
          Total{" "}
          <b>
            <AnimatedNumber value={p.totalCents} divisor={100} decimals={2} prefix="$" />
          </b>
        </span>
        {p.capped && <span className={styles.small}>Capped at what your school can still order in the pilot.</span>}
      </div>
      <button type="submit" className="btn btn-solid btn-lg" disabled={qty < 1}>
        Get my quote <Icon name="arrow" size={16} />
      </button>
      <p className={styles.small}>Free. You get a quote PDF from {props.seller} right away. Nothing is charged now.</p>
    </form>
  );
}
