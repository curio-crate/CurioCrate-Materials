import { desc, eq } from "drizzle-orm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { db } from "@/db";
import { entities, organizations, quotes } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/viewer";
import { signedFileUrl } from "@/lib/storage";
import { dollars } from "@/lib/store";
import styles from "../admin.module.css";
import { Notice } from "../Notice";
import { approveQuoteAction } from "./actions";

export const metadata = { title: "Quotes and POs" };

const LABEL: Record<string, string> = { sent: "Quote sent", po_received: "PO received", approved: "Approved", cancelled: "Cancelled" };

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
      <p className="muted">Approve a PO to ship: the kit is attached to the whole school straight away (no codes to type).</p>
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
                <td>{LABEL[q.status] ?? q.status}</td>
                <td>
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
