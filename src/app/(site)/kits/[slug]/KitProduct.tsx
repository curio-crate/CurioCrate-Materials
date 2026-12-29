import type { CSSProperties } from "react";
import Link from "next/link";
import { KitArt } from "@/components/kit/KitArt";
import { Icon } from "@/components/ui/Icon";
import { KITS } from "@/content/kits";
import { servesLabel } from "@/lib/pricing";
import { offerFor } from "@/lib/store";
import { PriceCalc } from "./PriceCalc";
import styles from "./product.module.css";

/** The public kit page (brief §6.1): what's inside, what the school provides, NGSS, safety, refills and a price calculator. */
export async function KitProduct({ slug }: { slug: string }) {
  const k = KITS.find((x) => x.slug === slug);
  if (!k) return null;
  const [kitOffer, refillOffer] = await Promise.all([offerFor(null, slug), offerFor(null, slug, new Date(), "refill")]);
  const next = `/order/${slug}`;
  return (
    <div className="container-wide" data-cap={k.accent}>
      <section className={styles.hero}>
        <div className={styles.art}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {slug === "luminol" ? <img src="/kits/luminol-flatlay.webp" alt={`Everything in the ${k.name}, laid out`} /> : <KitArt kit={slug} />}
        </div>
        <div className={styles.copy}>
          <p className="eyebrow rise">{k.gradeBand}</p>
          <h1 className="h1 rise-2">{k.name}</h1>
          <p className={`${styles.lead} rise-3`}>{k.description}</p>
          {kitOffer ? (
            <>
              <p className={`${styles.price} rise-3`}>
                <b>${(kitOffer.unitCents / 100).toFixed(2)}</b> per kit · {servesLabel(kitOffer.sku.serves, kitOffer.sku.servesSize).toLowerCase()}
              </p>
              <div className={`${styles.ctas} rise-4`}>
                <Link href={`/signin?as=teacher&next=${encodeURIComponent(next)}`} className="btn btn-solid btn-lg">
                  Sign in to order <Icon name="arrow" size={16} />
                </Link>
                <Link href="/demo" className="btn btn-lg">
                  Try the lab
                </Link>
              </div>
            </>
          ) : (
            <p className={`${styles.price} rise-3`}>Coming soon</p>
          )}
        </div>
      </section>
      <section className={styles.grid}>
        <div className="card reveal" style={{ "--stagger": 0 } as CSSProperties}>
          <h2 className="h3">In the box</h2>
          <ul className={styles.ticks}>
            {k.inTheBox.map((x) => (
              <li key={x}>
                <Icon name="check" size={14} /> {x}
              </li>
            ))}
          </ul>
        </div>
        <div className="card reveal" style={{ "--stagger": 1 } as CSSProperties}>
          <h2 className="h3">Your school provides</h2>
          <ul className={styles.ticks}>
            <li>Safety goggles</li>
            <li>Tap water and a sink</li>
          </ul>
          <h2 className="h3">Standards</h2>
          <p>{k.ngss.filter((c) => !c.startsWith("SEP") && !c.startsWith("CCC")).join(" · ")}</p>
        </div>
        <div className="card reveal" style={{ "--stagger": 2 } as CSSProperties}>
          <h2 className="h3">Safety</h2>
          <p>{slug === "luminol" ? "Goggles, then gloves, before any vial opens. 3% hydrogen peroxide, sodium carbonate, luminol and copper sulfate, in small pre-measured amounts. Used solutions go down the sink with the cold tap running. Safety data sheets come with every order." : "Safety notes and data sheets come with every kit."}</p>
          {refillOffer && (
            <>
              <h2 className="h3">Refills</h2>
              <p>
                ${(refillOffer.unitCents / 100).toFixed(2)} each, per run. {servesLabel(refillOffer.sku.serves, refillOffer.sku.servesSize, "refill")}. The beakers, pipettes and dark box are reused.
              </p>
            </>
          )}
        </div>
      </section>
      {kitOffer && (
        <section className={`${styles.calcWrap} reveal`} aria-labelledby="calc-title">
          <h2 id="calc-title" className="h2">
            What will my class need?
          </h2>
          <PriceCalc slug={slug} kitCents={kitOffer.unitCents} refillCents={refillOffer?.unitCents ?? null} serves={kitOffer.sku.serves} size={kitOffer.sku.servesSize} />
          <p className="muted">Schools pay by card or purchase order. Students never pay.</p>
        </section>
      )}
    </div>
  );
}
