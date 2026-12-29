import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireTeacher } from "@/lib/auth/viewer";
import { servesLabel } from "@/lib/pricing";
import { dollars, offerFor } from "@/lib/store";
import { OrderForm } from "./OrderForm";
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
  const left = pilot && item === "kit" ? Math.max(0, pilot.paidLeft) : null;
  const qty = Math.max(1, Math.min(left ?? 100000, Math.floor(Number(sp.qty) || (left ?? 30))));
  const closed = pilot && !pilot.open;
  return (
    <div className="container">
      <div className={styles.card}>
        { }
        {slug === "luminol" && <Image src="/kits/luminol-flatlay.webp" alt="" width={1608} height={1120} sizes="(max-width: 600px) 92vw, 490px" priority className={styles.photo} />}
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
              Your school has {pilot.kitCount} kits ({pilot.freeKits} free with the pilot{pilot.paidOrdered ? ` + ${pilot.paidOrdered} ordered` : ""}). Order up to {Math.max(0, pilot.paidLeft)} more at {dollars(offer.unitCents)} each.
            </span>
          </div>
        )}
        {typeof sp.error === "string" && <p className="alert alert-danger">{sp.error}</p>}
        {closed ? (
          <p className="alert alert-warning">Pilot ordering opens {pilot.program.orderOpensAt.toLocaleDateString("en-US", { dateStyle: "long" })}.</p>
        ) : left === 0 ? (
          <p className="alert alert-success">Your school has ordered everything in this pilot.</p>
        ) : (
          <OrderForm
            slug={slug}
            item={item}
            unitCents={offer.unitCents}
            freeLeft={pilot?.freeLeft ?? 0}
            paidLeft={pilot && item === "kit" ? pilot.paidLeft : null}
            max={left ?? 100000}
            start={qty}
            servesLabel={servesLabel(offer.sku.serves, offer.sku.servesSize, item)}
            seller={offer.entity.legalName}
          />
        )}
        <Link href="/order" className="text-link">
          ← Everything you can order
        </Link>
      </div>
    </div>
  );
}
