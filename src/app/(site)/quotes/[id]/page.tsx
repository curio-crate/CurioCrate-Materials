import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { requireSchool } from "@/lib/auth/viewer";
import { cardAvailable } from "@/lib/entity-stripe";
import { dollars, getQuote } from "@/lib/store";
import styles from "../../order/[slug]/order.module.css";
import { uploadPoAction } from "./actions";

export const metadata: Metadata = { title: "Your quote" };

const STEPS = ["Quote ready", "PO or payment", "Approved", "Shipped", "Delivered"] as const;

export default async function QuotePage(props: PageProps<"/quotes/[id]">) {
  const [{ id }, sp] = await Promise.all([props.params, props.searchParams]);
  const v = await requireSchool(`/quotes/${id}`);
  const row = await getQuote(id, v.org.id);
  if (!row) notFound();
  const { q, entity, sku } = row;
  const at = q.deliveredAt ? 4 : q.shippedAt ? 3 : q.status === "approved" ? 2 : q.status === "po_received" || q.paidAt ? 1 : 0;
  const card = cardAvailable(entity) && !q.paidAt && q.status !== "approved" && q.status !== "cancelled" && q.totalCents > 0;
  return (
    <div className="container">
      <div className={styles.card}>
        <p className="eyebrow">Quote {q.number}</p>
        <h1 className="h2">{q.status === "refunded" ? "Refunded" : q.deliveredAt ? "Delivered" : q.shippedAt ? "Shipped" : q.status === "approved" ? "Approved. Packing your kits." : q.status === "po_received" ? "PO received" : "Your quote is ready"}</h1>
        <ol className={styles.track} aria-label="Order status">
          {STEPS.map((label, i) => (
            <li key={label} data-done={i <= at || undefined}>
              {label}
            </li>
          ))}
        </ol>
        {typeof sp.error === "string" && <p className="alert alert-danger">{sp.error}</p>}
        <dl className={styles.facts}>
          <dt>Kits</dt>
          <dd>
            {q.quantity} × {sku.name}
            {q.freeUnits > 0 ? ` (${q.freeUnits} free)` : ""}
          </dd>
          <dt>Total</dt>
          <dd>
            <b>{dollars(q.totalCents)}</b>
          </dd>
          <dt>Seller</dt>
          <dd>{entity.legalName}</dd>
          <dt>Valid until</dt>
          <dd>{q.validUntil.toLocaleDateString("en-US", { dateStyle: "long" })}</dd>
          {q.tracking && (
            <>
              <dt>Tracking</dt>
              <dd>
                {q.carrier} {q.tracking}
              </dd>
            </>
          )}
          {q.poNumber && (
            <>
              <dt>PO number</dt>
              <dd>{q.poNumber}</dd>
            </>
          )}
        </dl>
        <a href={`/api/quotes/${q.id}/pdf`} className="btn btn-lg" target="_blank" rel="noopener">
          <Icon name="download" size={16} /> Download quote (PDF)
        </a>
        {q.invoiceUrl && !q.paidAt && (
          <a href={q.invoiceUrl} className="btn btn-solid btn-lg" target="_blank" rel="noopener">
            Pay the invoice
          </a>
        )}
        {card && (
          <form action={`/api/quotes/${q.id}/checkout`} method="post">
            <button type="submit" className="btn btn-solid btn-lg" style={{ width: "100%" }}>
              Pay {dollars(q.totalCents)} by card
            </button>
          </form>
        )}
        {q.status !== "approved" && q.status !== "cancelled" && !q.paidAt && (
          <form action={uploadPoAction} className={styles.po}>
            <input type="hidden" name="id" value={q.id} />
            <p className={styles.step}>
              <b>Next:</b> raise a PO against this quote, then send it here.
            </p>
            <label className={styles.field}>
              <span>PO number</span>
              <input name="po" defaultValue={q.poNumber ?? ""} required className="input" />
            </label>
            <label className={styles.field}>
              <span>PO file (optional)</span>
              <input name="file" type="file" accept="application/pdf,image/png,image/jpeg" className="input" />
            </label>
            <button type="submit" className="btn btn-solid btn-lg">
              {q.poNumber ? "Update PO" : "Send PO"} <Icon name="arrow" size={16} />
            </button>
          </form>
        )}
        <p className={styles.small}>Kits ship when the PO is approved. Questions: {entity.supportEmail}</p>
        <Link href="/dashboard" className="text-link">
          Back to my home
        </Link>
      </div>
    </div>
  );
}
