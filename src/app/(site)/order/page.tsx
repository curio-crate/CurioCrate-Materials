import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { KitArt } from "@/components/kit/KitArt";
import { Icon } from "@/components/ui/Icon";
import { KITS } from "@/content/kits";
import { requireTeacher } from "@/lib/auth/viewer";
import { dollars, offerFor } from "@/lib/store";
import styles from "./order-list.module.css";

export const metadata: Metadata = { title: "Order" };

/** Everything a school can order: each kit, and refills for it. Kits still in development are shown, not orderable. */
export default async function OrderIndex() {
  const v = await requireTeacher("/order");
  if (!v.org) redirect(`/onboarding?next=${encodeURIComponent("/order")}`);
  const rows = await Promise.all(
    KITS.map(async (k) => ({ kit: k, offer: k.status === "available" ? await offerFor(v.org!.id, k.slug) : null, refill: k.status === "available" ? await offerFor(v.org!.id, k.slug, new Date(), "refill") : null })),
  );
  return (
    <div className="container-wide">
      <p className="eyebrow">Order for {v.org.name}</p>
      <h1 className="h1">What would you like to order?</h1>
      <ul className={styles.grid}>
        {rows.map(({ kit, offer, refill }) => (
          <li key={kit.slug} className={styles.card} data-cap={kit.accent}>
            <div className={styles.art}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {kit.slug === "luminol" ? <img src="/kits/luminol-flatlay.webp" alt="" /> : <KitArt kit={kit.slug} />}
            </div>
            <p className={styles.grade}>{kit.gradeBand}</p>
            <h2 className="h3">{kit.name}</h2>
            {offer ? (
              <>
                <p className={styles.price}>
                  {offer.pilot && offer.pilot.freeLeft > 0 ? `${offer.pilot.freeLeft} free left, then ` : ""}
                  {dollars(offer.unitCents)} per kit
                </p>
                <div className={styles.actions}>
                  <Link href={`/order/${kit.slug}`} className="btn btn-solid">
                    Order kits <Icon name="arrow" size={15} />
                  </Link>
                  {refill && (
                    <Link href={`/order/${kit.slug}?item=refill`} className="btn">
                      Refills · {dollars(refill.unitCents)}
                    </Link>
                  )}
                </div>
              </>
            ) : (
              <p className={styles.soon}>Coming soon</p>
            )}
          </li>
        ))}
      </ul>
      <p className="muted">Plans for your whole school or district are on <Link href="/plans">Plans</Link>.</p>
    </div>
  );
}
