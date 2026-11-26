import { asc } from "drizzle-orm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { db } from "@/db";
import { priceBookPrices, priceBooks, skus } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/viewer";
import { servesLabel } from "@/lib/pricing";
import styles from "../admin.module.css";
import { Notice } from "../Notice";
import { saveProductAction } from "./actions";

export const metadata = { title: "Products and prices" };

/** What we sell: each product's name, what one unit serves, whether it's for sale, and its price in each price book. */
export default async function ProductsPage(props: PageProps<"/admin/products">) {
  await requireAdmin("kits");
  const sp = await props.searchParams;
  const d = await db();
  const [rows, books, prices] = await Promise.all([d.select().from(skus).orderBy(asc(skus.kind), asc(skus.key)), d.select().from(priceBooks).orderBy(asc(priceBooks.createdAt)), d.select().from(priceBookPrices)]);
  return (
    <>
      <Notice sp={sp} />
      <h1 className={`h2 ${styles.title}`}>Products and prices</h1>
      <p className="muted">Changes apply to new quotes straight away. Quotes already sent keep the price they were made with.</p>
      {rows.map((k) => {
        const mine = prices.filter((p) => p.skuId === k.id);
        return (
          <form key={k.id} action={saveProductAction} className="card" style={{ padding: 18, marginBottom: 16, display: "grid", gap: 10, maxWidth: 760 }}>
            <input type="hidden" name="id" value={k.id} />
            <p className="eyebrow" style={{ margin: 0 }}>
              {k.key} · {k.kind}
            </p>
            <label style={{ display: "grid", gap: 4 }}>
              Name <input name="name" defaultValue={k.name} className="input" />
            </label>
            {k.kind !== "subscription" && (
              <fieldset style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center", border: 0, padding: 0, margin: 0 }}>
                <legend style={{ marginBottom: 4 }}>One {k.kind === "refill" ? "refill" : "kit"} serves</legend>
                {[
                  ["student", "One student"],
                  ["group", "A lab group"],
                  ["class_set", "A class set"],
                ].map(([v, l]) => (
                  <label key={v} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <input type="radio" name="serves" value={v} defaultChecked={k.serves === v} /> {l}
                  </label>
                ))}
                <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  Group or class size <input name="size" type="number" min={1} max={500} defaultValue={k.servesSize ?? ""} className="input" style={{ maxWidth: 90 }} />
                </label>
                <span className="muted">Now: {servesLabel(k.serves, k.servesSize, k.kind === "refill" ? "refill" : "kit")}</span>
              </fieldset>
            )}
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              {mine.map((p) => (
                <label key={p.priceBookId} style={{ display: "grid", gap: 4 }}>
                  {books.find((b) => b.id === p.priceBookId)?.name ?? "Price"} ($)
                  <input name={`price:${p.priceBookId}`} defaultValue={(p.unitCents / 100).toFixed(2)} inputMode="decimal" className="input" style={{ maxWidth: 140 }} />
                </label>
              ))}
            </div>
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="checkbox" name="active" defaultChecked={k.active} /> For sale
            </label>
            <SubmitButton className="btn btn-solid" pendingText="Saving…">
              Save
            </SubmitButton>
          </form>
        );
      })}
    </>
  );
}
