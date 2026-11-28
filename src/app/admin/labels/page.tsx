import { desc, eq, sql } from "drizzle-orm";
import { Icon } from "@/components/ui/Icon";
import { db } from "@/db";
import { kitUnits, skus } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/viewer";
import styles from "./labels.module.css";

export const metadata = { title: "Kit box labels" };

/**
 * Kit box labels: print a new batch (serial barcode + activation QR + code on each), or reprint serial barcodes for
 * a batch already made. Labels open in a new tab, 10 per Letter page (4" × 2", Avery 5163).
 */
export default async function LabelsPage() {
  await requireAdmin("codes");
  const d = await db();
  const [products, batches] = await Promise.all([
    d.select({ key: skus.key, name: skus.name }).from(skus).where(eq(skus.kind, "kit")),
    d
      .select({ batch: kitUnits.batch, product: skus.name, boxes: sql<number>`count(*)::int`, first: sql<string>`min(${kitUnits.serial})`, last: sql<string>`max(${kitUnits.serial})`, made: sql<Date>`min(${kitUnits.createdAt})` })
      .from(kitUnits)
      .innerJoin(skus, eq(skus.id, kitUnits.skuId))
      .groupBy(kitUnits.batch, skus.name)
      .orderBy(desc(sql`min(${kitUnits.createdAt})`))
      .limit(20),
  ]);
  return (
    <div className={styles.wrap}>
      <h1 className="h2">Kit box labels</h1>
      <p className="muted">Each label has the box serial as a barcode (scan it when packing an order), a QR code that opens the activation page with the box&rsquo;s code filled in, and the code itself. 10 labels per Letter page (4&Prime; × 2&Prime;, Avery 5163).</p>

      <div className={styles.cards}>
        <section className={styles.card} aria-labelledby="new-title">
          <span className={styles.icon} aria-hidden="true">
            <Icon name="print" size={26} />
          </span>
          <h2 id="new-title">Print labels for new boxes</h2>
          <p className="muted">Makes the boxes and opens their labels in a new tab. Print them right away: the activation codes are stored scrambled and can&rsquo;t be shown again.</p>
          <form action="/api/admin/kit-units" method="post" target="_blank" className={styles.form}>
            <label>
              Kit
              <select name="sku" className="input">
                {products.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <div className={styles.row}>
              <label>
                How many boxes
                <input name="count" type="number" min={1} max={2000} defaultValue={100} className="input" required />
              </label>
              <label>
                Batch name
                <input name="batch" className="input" placeholder="2027-01" maxLength={40} />
              </label>
            </div>
            <button type="submit" name="output" value="labels" className={`btn btn-solid btn-lg ${styles.big}`}>
              <Icon name="print" size={18} /> Make boxes and print labels
            </button>
            <button type="submit" name="output" value="csv" className={styles.quiet}>
              or download a spreadsheet (CSV) instead
            </button>
          </form>
        </section>

        <section className={styles.card} aria-labelledby="re-title">
          <span className={styles.icon} aria-hidden="true">
            <Icon name="grid" size={26} />
          </span>
          <h2 id="re-title">Reprint barcodes</h2>
          <p className="muted">Serial barcodes only (no codes), for a batch you already made: a torn label, or labels for packing shelves.</p>
          <form action="/api/admin/kit-units" method="get" target="_blank" className={styles.form}>
            <label>
              Batch name
              <input name="batch" className="input" placeholder="2027-01" required list="batches" />
              <datalist id="batches">
                {batches.map((b) => (
                  <option key={b.batch} value={b.batch} />
                ))}
              </datalist>
            </label>
            <button type="submit" className={`btn btn-lg ${styles.big}`}>
              <Icon name="print" size={18} /> Reprint serial labels
            </button>
          </form>
        </section>
      </div>

      <h2 className="h4" style={{ marginTop: 28 }}>
        Batches
      </h2>
      {batches.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Batch</th>
                <th scope="col">Kit</th>
                <th scope="col">Boxes</th>
                <th scope="col">Serials</th>
                <th scope="col">Made</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => (
                <tr key={`${b.batch}-${b.product}`}>
                  <td>
                    <b>{b.batch}</b>
                  </td>
                  <td>{b.product}</td>
                  <td>{b.boxes}</td>
                  <td className="mono">
                    {b.first} to {b.last}
                  </td>
                  <td>{new Date(b.made).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</td>
                  <td>
                    <a href={`/api/admin/kit-units?batch=${encodeURIComponent(b.batch)}`} target="_blank" rel="noopener" className="btn btn-sm">
                      <Icon name="print" size={14} /> Reprint barcodes
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">No batches yet. Make one above.</p>
      )}
    </div>
  );
}
