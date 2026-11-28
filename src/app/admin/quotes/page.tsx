import { desc, eq } from "drizzle-orm";
import { Icon } from "@/components/ui/Icon";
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
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", margin: "14px 0 22px" }}>
        <a href="/admin/labels" className="btn btn-solid btn-lg">
          <Icon name="print" size={18} /> Print kit box labels
        </a>
        <span className="muted">Serial barcodes for packing, and activation QR codes for the boxes.</span>
      </div>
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
