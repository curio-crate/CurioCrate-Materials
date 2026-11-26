import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { requireSchool } from "@/lib/auth/viewer";
import { dollars, getQuote } from "@/lib/store";
import styles from "../../order/[slug]/order.module.css";
import { uploadPoAction } from "./actions";

export const metadata: Metadata = { title: "Your quote" };

const STEPS = [
  { id: "sent", label: "Quote ready" },
  { id: "po_received", label: "PO sent" },
  { id: "approved", label: "Approved · shipping" },
] as const;

export default async function QuotePage(props: PageProps<"/quotes/[id]">) {
  const [{ id }, sp] = await Promise.all([props.params, props.searchParams]);
  const v = await requireSchool(`/quotes/${id}`);
  const row = await getQuote(id, v.org.id);
  if (!row) notFound();
  const { q, entity, sku } = row;
  const at = STEPS.findIndex((s) => s.id === q.status);
  return (
    <div className="container">
      <div className={styles.card}>
        <p className="eyebrow">Quote {q.number}</p>
        <h1 className="h2">{q.status === "approved" ? "Approved. Your kits are on the way." : q.status === "po_received" ? "PO received" : "Your quote is ready"}</h1>
        <ol className={styles.track} aria-label="Order status">
          {STEPS.map((s, i) => (
            <li key={s.id} data-done={i <= at || undefined}>
              {s.label}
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
        {q.status !== "approved" && q.status !== "cancelled" && (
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
