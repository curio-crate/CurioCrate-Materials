import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { kitUnits } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/viewer";
import { getQuote } from "@/lib/store";
import { PrintButton } from "./PrintButton";

export const metadata = { title: "Packing slip" };

/** A black-and-white packing slip for one order: what to pack, the box serials, and where it goes. */
export default async function SlipPage(props: PageProps<"/admin/quotes/[id]/slip">) {
  await requireAdmin("codes");
  const { id } = await props.params;
  const row = await getQuote(id, "*");
  if (!row) notFound();
  const d = await db();
  const boxes = await d.select({ serial: kitUnits.serial }).from(kitUnits).where(eq(kitUnits.quoteId, id));
  const { q, entity, org, sku } = row;
  return (
    <article style={{ maxWidth: 720, margin: "0 auto", padding: 24, background: "#fff", color: "#000", fontFamily: "Helvetica, Arial, sans-serif" }}>
      <style>{`@media print { nav, header, aside, .no-print { display: none !important } body { background: #fff } }`}</style>
      <div className="no-print" style={{ marginBottom: 16 }}>
        <PrintButton />
      </div>
      <h1 style={{ margin: 0, fontSize: 28 }}>Packing slip · {q.number}</h1>
      <p>
        From: {entity.legalName}
        <br />
        To: {org?.name ?? "School"}
        {org?.city ? `, ${org.city}, ${org.state ?? ""}` : ""}
        {q.poNumber ? <><br />PO: {q.poNumber}</> : null}
      </p>
      <table style={{ width: "100%", borderCollapse: "collapse", margin: "16px 0" }}>
        <thead>
          <tr>
            <th style={{ textAlign: "left", borderBottom: "2px solid #000", padding: 6 }}>Item</th>
            <th style={{ textAlign: "right", borderBottom: "2px solid #000", padding: 6 }}>Qty</th>
            <th style={{ textAlign: "center", borderBottom: "2px solid #000", padding: 6 }}>Packed ✓</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style={{ padding: 6, borderBottom: "1px solid #000" }}>{sku.name}</td>
            <td style={{ padding: 6, borderBottom: "1px solid #000", textAlign: "right" }}>{q.quantity}</td>
            <td style={{ padding: 6, borderBottom: "1px solid #000", textAlign: "center" }}>☐</td>
          </tr>
          <tr>
            <td style={{ padding: 6, borderBottom: "1px solid #000" }}>Safety data sheets (one set)</td>
            <td style={{ padding: 6, borderBottom: "1px solid #000", textAlign: "right" }}>1</td>
            <td style={{ padding: 6, borderBottom: "1px solid #000", textAlign: "center" }}>☐</td>
          </tr>
        </tbody>
      </table>
      <h2 style={{ fontSize: 16 }}>Box serials ({boxes.length})</h2>
      <p style={{ fontFamily: "Courier, monospace", columns: 3 }}>{boxes.length ? boxes.map((b) => <span key={b.serial} style={{ display: "block" }}>{b.serial}</span>) : "Scan serials in Studio when packing."}</p>
      <p style={{ marginTop: 24 }}>Packed by: ____________________ Date: __________</p>
    </article>
  );
}
