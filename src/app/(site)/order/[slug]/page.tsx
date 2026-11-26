import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { requireTeacher } from "@/lib/auth/viewer";
import { dollars, offerFor, priceOrder } from "@/lib/store";
import { createQuoteAction } from "./actions";
import styles from "./order.module.css";

export const metadata: Metadata = { title: "Order kits" };

export default async function OrderPage(props: PageProps<"/order/[slug]">) {
  const [{ slug }, sp] = await Promise.all([props.params, props.searchParams]);
  const v = await requireTeacher(`/order/${slug}`);
  if (!v.org) redirect(`/onboarding?next=${encodeURIComponent(`/order/${slug}`)}`);
  const item = sp.item === "refill" ? "refill" : "kit";
  const offer = await offerFor(v.org.id, slug, new Date(), item);
  if (!offer) notFound();
  const pilot = offer.pilot;
  const left = pilot && item === "kit" ? Math.max(0, pilot.freeLeft) + Math.max(0, pilot.paidLeft) : null;
  const qty = Math.max(1, Math.min(left ?? 5000, Math.floor(Number(sp.qty) || (left ?? 10))));
  const p = priceOrder({ quantity: qty, unitCents: offer.unitCents, freeLeft: pilot?.freeLeft ?? 0, paidCapLeft: pilot?.paidLeft ?? null });
  const closed = pilot && !pilot.open;
  return (
    <div className="container">
      <form action={createQuoteAction} className={styles.card}>
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="item" value={item} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {slug === "luminol" && <img src="/kits/luminol-flatlay.webp" alt="" className={styles.photo} />}
        <p className="eyebrow">Order for {v.org.name}</p>
        <h1 className="h2">{item === "refill" ? `${offer.kit.shortName} refills` : offer.kit.name}</h1>
        <p className={styles.small}>
          {item === "refill" ? (
            <Link href={`/order/${slug}`}>Order kits instead</Link>
          ) : (
            <Link href={`/order/${slug}?item=refill`}>Order refills instead</Link>
          )}
        </p>
        {pilot && item === "kit" && (
          <div className={styles.pilot}>
            <b>{pilot.program.name}</b>
            <span>
              {Math.max(0, pilot.freeLeft)} free left · then {dollars(offer.unitCents)} per kit · up to {Math.max(0, pilot.paidLeft)} more
            </span>
          </div>
        )}
        {typeof sp.error === "string" && <p className="alert alert-danger">{sp.error}</p>}
        {closed ? (
          <p className="alert alert-warning">Pilot ordering opens {pilot.program.orderOpensAt.toLocaleDateString("en-US", { dateStyle: "long" })}.</p>
        ) : left === 0 ? (
          <p className="alert alert-success">Your school has ordered everything in this pilot.</p>
        ) : (
          <>
            <label className={styles.field}>
              <span>{item === "refill" ? "How many lab groups?" : "How many kits?"}</span>
              <input name="qty" type="number" min={1} max={left ?? 5000} defaultValue={qty} required className="input" />
              <small>{item === "refill" ? "One refill = one lab group, one run." : `One kit = one lab group.${left !== null ? ` Up to ${left} for your school.` : ""}`}</small>
            </label>
            <fieldset className={styles.pay}>
              <legend>Pay by</legend>
              <label>
                <input type="radio" name="pay" value="po" defaultChecked /> School purchase order
              </label>
              <label>
                <input type="radio" name="pay" value="card" /> Card
              </label>
            </fieldset>
            <p className={styles.total}>
              {p.freeUnits > 0 && <span>{p.freeUnits} free + </span>}
              {p.paidUnits} × {dollars(offer.unitCents)} = <b>{dollars(p.totalCents)}</b>
            </p>
            <button type="submit" className="btn btn-solid btn-lg">
              Get my quote <Icon name="arrow" size={16} />
            </button>
            <p className={styles.small}>
              Free. You get a quote PDF from {offer.entity.legalName} right away. Nothing is charged now.
            </p>
          </>
        )}
        <Link href="/order" className="text-link">
          ← Everything you can order
        </Link>
      </form>
    </div>
  );
}
