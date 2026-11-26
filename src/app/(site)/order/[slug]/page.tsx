import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { brand } from "@/config/brand";
import { KITS } from "@/content/kits";
import { Icon } from "@/components/ui/Icon";
import { requireTeacher } from "@/lib/auth/viewer";
import { requestOrderAction } from "./actions";
import styles from "./order.module.css";

export const metadata: Metadata = { title: "Order kits" };

export default async function OrderPage(props: PageProps<"/order/[slug]">) {
  const [{ slug }, sp] = await Promise.all([props.params, props.searchParams]);
  const kit = KITS.find((k) => k.slug === slug && k.status === "available");
  if (!kit) notFound();
  const qty = Math.max(1, Math.min(5000, Math.floor(Number(sp.qty) || 10)));
  const v = await requireTeacher(`/order/${slug}?qty=${qty}`);

  if (sp.sent === "1" || sp.sent === "0")
    return (
      <div className="container">
        <div className={styles.card}>
          <span className={styles.ok} aria-hidden="true">
            <Icon name={sp.sent === "1" ? "check" : "inbox"} size={30} />
          </span>
          <h1 className="h2">{sp.sent === "1" ? "Request sent" : "Almost there"}</h1>
          <p className={styles.lead}>
            {sp.sent === "1" ? (
              <>
                We&rsquo;ll email a quote for {qty} {kit.shortName} kits to <b>{v.teacher.email}</b> within one school day.
              </>
            ) : (
              <>
                Email <a href={`mailto:${brand.supportEmail}?subject=${encodeURIComponent(`Order: ${qty} × ${kit.shortName}`)}`}>{brand.supportEmail}</a> and we&rsquo;ll send a quote.
              </>
            )}
          </p>
          <Link href="/dashboard" className="btn btn-solid">
            Back to my home
          </Link>
        </div>
      </div>
    );

  return (
    <div className="container">
      <form action={requestOrderAction} className={styles.card}>
        <input type="hidden" name="slug" value={kit.slug} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {kit.slug === "luminol" && <img src="/kits/luminol-flatlay.webp" alt="" className={styles.photo} />}
        <p className="eyebrow">Order</p>
        <h1 className="h2">{kit.name}</h1>
        <label className={styles.field}>
          <span>How many kits?</span>
          <input name="qty" type="number" min={1} max={5000} defaultValue={qty} required className="input" />
          <small>One kit = one lab group.</small>
        </label>
        <label className={styles.field}>
          <span>School</span>
          <input name="school" defaultValue={v.org?.name ?? ""} className="input" autoComplete="organization" />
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
        <label className={styles.field}>
          <span>Anything else? (optional)</span>
          <textarea name="notes" rows={2} className="input" />
        </label>
        <button type="submit" className="btn btn-solid btn-lg">
          Get my quote <Icon name="arrow" size={16} />
        </button>
        <p className={styles.small}>Free. We email a quote; nothing is charged now.</p>
      </form>
    </div>
  );
}
