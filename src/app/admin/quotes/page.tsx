import { desc, eq } from "drizzle-orm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { db } from "@/db";
import { entities, organizations, quotes } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/viewer";
import { signedFileUrl } from "@/lib/storage";
import { dollars } from "@/lib/store";
import styles from "../admin.module.css";
import { Notice } from "../Notice";
import { approveQuoteAction, deliverAction, packAction, refundAction, shipAction } from "./actions";

export const metadata = { title: "Quotes and POs" };

const LABEL: Record<string, string> = { sent: "Quote sent", po_received: "PO received", approved: "Approved", cancelled: "Cancelled", refunded: "Refunded" };
type Q = typeof quotes.$inferSelect;
const stage = (q: Q) => (q.status !== "approved" ? LABEL[q.status] ?? q.status : q.deliveredAt ? "Delivered" : q.shippedAt ? "Shipped" : q.packedAt ? "Packed" : "Approved: pack it");

export default async function QuotesPage(props: PageProps<"/admin/quotes">) {
  await requireAdmin("codes");
  const sp = await props.searchParams;
  const d = await db();
  const rows = await d
    .select({ q: quotes, org: organizations.name, seller: entities.displayName })
    .from(quotes)
    .innerJoin(entities, eq(quotes.entityId, entities.id))
    .leftJoin(organizations, eq(quotes.orgId, organizations.id))
    .orderBy(desc(quotes.createdAt))
    .limit(100);
  const po = await Promise.all(rows.map((r) => (r.q.poFileKey ? signedFileUrl(r.q.poFileKey, `${r.q.number}-PO`, { inline: true }) : null)));
  return (
    <>
      <Notice sp={sp} />
      <h1 className={`h2 ${styles.title}`}>Quotes and POs</h1>
      <p className="muted">Approve a PO: the kit is attached to the whole school and an invoice goes out from the seller&rsquo;s Stripe. Then pack (scan serials), ship (tracking emails the teacher) and mark delivered.</p>
      <details style={{ margin: "12px 0 20px" }}>
        <summary>Kit box labels: make a batch, or reprint serial barcodes</summary>
        <form action="/api/admin/kit-units" method="post" target="_blank" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 10 }}>
          <input type="hidden" name="sku" value="LMN-KIT" />
          <input name="count" type="number" min={1} max={2000} defaultValue={100} className="input" style={{ maxWidth: 120 }} aria-label="How many boxes" />
          <input name="batch" className="input" placeholder="Batch name, e.g. 2027-01" style={{ maxWidth: 220 }} aria-label="Batch name" />
          <button type="submit" name="output" value="labels" className="btn btn-solid">
            Make boxes and print labels
          </button>
          <button type="submit" name="output" value="csv" className="btn">
            Make boxes, CSV instead
          </button>
        </form>
        <p className="muted" style={{ margin: "6px 0 0" }}>
          Each label: the serial as a barcode (scan it when packing), a QR that opens the activation page with the code filled in, and the code. Print them when you make the batch: the codes are stored hashed and can&rsquo;t be shown again. 10 labels per Letter page (4&Prime; × 2&Prime;, Avery 5163).
        </p>
        <form action="/api/admin/kit-units" method="get" target="_blank" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 12 }}>
          <input name="batch" className="input" placeholder="Batch name" style={{ maxWidth: 220 }} aria-label="Batch to reprint" required />
          <button type="submit" className="btn">
            Reprint serial labels (no codes)
          </button>
        </form>
      </details>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Quote</th>
              <th scope="col">School</th>
              <th scope="col">Seller</th>
              <th scope="col">Kits</th>
              <th scope="col">Total</th>
              <th scope="col">PO</th>
              <th scope="col">Status</th>
              <th scope="col" />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ q, org, seller }, i) => (
              <tr key={q.id}>
                <td>
                  <a href={`/api/quotes/${q.id}/pdf`} target="_blank" rel="noopener" className="text-link">
                    {q.number}
                  </a>
                </td>
                <td>{org ?? "—"}</td>
                <td>{seller}</td>
                <td>
                  {q.quantity}
                  {q.freeUnits ? ` (${q.freeUnits} free)` : ""}
                </td>
                <td>{dollars(q.totalCents)}</td>
                <td>{q.poNumber ? po[i] ? <a href={po[i]!} target="_blank" rel="noopener" className="text-link">{q.poNumber}</a> : q.poNumber : "—"}</td>
                <td>
                  {stage(q)}
                  {q.paidAt ? " · paid" : q.invoiceUrl ? (
                    <>
                      {" · "}
                      <a href={q.invoiceUrl} target="_blank" rel="noopener" className="text-link">
                        invoice
                      </a>
                    </>
                  ) : null}
                </td>
                <td>
                  {q.status === "approved" && (
                    <a href={`/admin/quotes/${q.id}/slip`} className="text-link" style={{ display: "block", marginBottom: 6 }}>
                      Packing slip
                    </a>
                  )}
                  {q.status === "approved" && !q.packedAt && (
                    <form action={packAction} style={{ display: "grid", gap: 6 }}>
                      <input type="hidden" name="id" value={q.id} />
                      <textarea name="serials" rows={2} className="input" placeholder="Scan or type box serials" aria-label="Box serials" />
                      <SubmitButton className="btn btn-sm" pendingText="Packing…">
                        Packed
                      </SubmitButton>
                    </form>
                  )}
                  {q.packedAt && !q.shippedAt && (
                    <form action={shipAction} style={{ display: "grid", gap: 6 }}>
                      <input type="hidden" name="id" value={q.id} />
                      <input name="carrier" className="input" placeholder="Carrier" aria-label="Carrier" required />
                      <input name="tracking" className="input" placeholder="Tracking number" aria-label="Tracking number" required />
                      <SubmitButton className="btn btn-sm" pendingText="Saving…">
                        Shipped
                      </SubmitButton>
                    </form>
                  )}
                  {q.shippedAt && !q.deliveredAt && (
                    <form action={deliverAction}>
                      <input type="hidden" name="id" value={q.id} />
                      <SubmitButton className="btn btn-sm" pendingText="Saving…">
                        Delivered
                      </SubmitButton>
                    </form>
                  )}
                  {q.paidAt && q.status !== "refunded" && (
                    <details>
                      <summary>Refund</summary>
                      <form action={refundAction} style={{ display: "grid", gap: 6, marginTop: 6 }}>
                        <input type="hidden" name="id" value={q.id} />
                        <input name="reason" className="input" placeholder="Reason" aria-label="Refund reason" required />
                        <SubmitButton className="btn btn-sm" pendingText="Refunding…">
                          Refund {dollars(q.totalCents)}
                        </SubmitButton>
                      </form>
                    </details>
                  )}
                  {(q.status === "sent" || q.status === "po_received") && (
                    <form action={approveQuoteAction}>
                      <input type="hidden" name="id" value={q.id} />
                      <SubmitButton className="btn btn-sm btn-solid" pendingText="Approving…">
                        Approve
                      </SubmitButton>
                    </form>
                  )}
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={8} className="muted">
                  No quotes yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
