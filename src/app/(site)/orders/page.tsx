import type { Metadata } from "next";
import Link from "next/link";
import { requireSchool } from "@/lib/auth/viewer";
import { listKits } from "@/lib/content";
import { pilotForOrg } from "@/lib/pilot";
import { cartLines, schoolOrderHistory, schoolStock, type OrderStatus } from "@/lib/school-orders";
import { dollars, offerFor } from "@/lib/store";
import { addLineAction, askAction, submitAction, updateLineAction } from "./actions";
import styles from "./orders.module.css";
import { CurieOnPage } from "@/components/curie/CurieOnPage";

export const metadata: Metadata = { title: "Orders" };

const STEPS: OrderStatus[] = ["Requested", "Approved", "Shipped", "Arrived"];
const day = (d: Date | null) => (d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");

/*
 * School Orders: everyone at the school sees the same three things on one screen. The cart being built now, what's
 * on the way, and what the school has. Invoices and payment details are for school admins only.
 */
export default async function OrdersPage(props: PageProps<"/orders">) {
  const sp = await props.searchParams;
  const v = await requireSchool("/orders");
  const isAdmin = v.teacher.isOrgAdmin;
  const kits = (await listKits()).filter((k) => k.status === "available");
  const [lines, history, pilot, stocks, offers] = await Promise.all([
    cartLines(v.org.id),
    schoolOrderHistory(v.org.id),
    pilotForOrg(v.org.id),
    Promise.all(kits.map(async (k) => ({ kit: k, stock: await schoolStock(v.org.id, k.slug) }))),
    Promise.all(kits.flatMap((k) => (["kit", "refill"] as const).map(async (item) => ({ kit: k, item, offer: await offerFor(v.org.id, k.slug, new Date(), item) })))),
  ]);
  const products = offers.filter((o) => o.offer).map((o) => ({ key: o.offer!.sku.key, name: o.offer!.sku.name, cents: o.offer!.unitCents, item: o.item }));
  const priceOf = (key: string) => products.find((p) => p.key === key)?.cents ?? 0;
  const total = lines.reduce((s, l) => s + l.quantity * priceOf(l.sku.key), 0);
  const msg = typeof sp.ok === "string" ? sp.ok : null;
  const err = typeof sp.err === "string" ? sp.err : null;
  const clash = typeof sp.clash === "string" ? { sku: sp.clash, have: Number(sp.have), want: Number(sp.want), by: String(sp.by ?? ""), note: String(sp.note ?? "") } : null;
  const preset = typeof sp.add === "string" ? sp.add : undefined;

  return (
    <div className={styles.wrap}>
      <h1 className="sr-only">Orders for {v.org.name}</h1>
      <CurieOnPage />
      {msg && (
        <p className="alert alert-success" role="status">
          {msg}
        </p>
      )}
      {err && <p className="alert alert-danger">{err}</p>}

      <div className={styles.grid}>
        <section className={styles.card} aria-labelledby="cart-title">
          <div className={styles.cardHead}>
            <h2 id="cart-title" className={styles.h}>
              School cart
            </h2>
            <span className={styles.hint}>Everyone at {v.org.name} adds to one order.</span>
          </div>

          {clash && (
            <form action={addLineAction} className="alert alert-warning">
              <p style={{ margin: "0 0 8px" }}>
                {clash.by || "Someone"} already has {clash.have} of these in the cart. You wanted {clash.want}.
              </p>
              <input type="hidden" name="sku" value={clash.sku} />
              <input type="hidden" name="qty" value={clash.want} />
              <input type="hidden" name="note" value={clash.note} />
              <button name="merge" value="add" className="btn btn-sm">
                Add mine to it ({clash.have + clash.want})
              </button>{" "}
              <button name="merge" value="larger" className="btn btn-sm">
                Keep the larger ({Math.max(clash.have, clash.want)})
              </button>
            </form>
          )}

          {lines.length ? (
            <ul className={styles.lines}>
              {lines.map((l) => (
                <li key={l.id} className={styles.line}>
                  <span className={styles.lineMain}>
                    <strong>{l.sku.name}</strong>
                    <span className={styles.hint}>
                      {[l.by?.name, l.note].filter(Boolean).join(" · ") || "Added"}
                      {l.source === "curie" ? " · via Curie" : ""}
                    </span>
                  </span>
                  <form action={updateLineAction} className={styles.qty}>
                    <input type="hidden" name="line" value={l.id} />
                    <label className="sr-only" htmlFor={`q-${l.id}`}>
                      Quantity of {l.sku.name}
                    </label>
                    <input id={`q-${l.id}`} name="qty" type="number" min={1} max={10000} defaultValue={l.quantity} className="input" />
                    <button className={styles.quiet} type="submit">
                      Save
                    </button>
                    <button className={styles.quiet} type="submit" name="remove" value="1" aria-label={`Remove ${l.sku.name}`}>
                      Remove
                    </button>
                  </form>
                  <span className={styles.money}>{dollars(l.quantity * priceOf(l.sku.key))}</span>
                </li>
              ))}
              <li className={styles.totalRow}>
                <span>Total</span>
                <span className={styles.money}>{dollars(total)}</span>
              </li>
            </ul>
          ) : (
            <p className="muted">The cart is empty. Add refills from a lesson&apos;s Prep tab, ask Curie, or add an item here.</p>
          )}

          <details className={styles.addDetails} open={!!preset || !lines.length}>
            <summary className={styles.quiet}>Add an item</summary>
            <form action={addLineAction} className={styles.add}>
              <label>
                <span className="sr-only">Item</span>
                <select name="sku" className="select" defaultValue={preset}>
                  {products.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.name} · {dollars(p.cents)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="sr-only">How many</span>
                <input name="qty" type="number" min={1} max={10000} defaultValue={30} className="input" />
              </label>
              <label className={styles.note}>
                <span className="sr-only">Note</span>
                <input name="note" className="input" placeholder={`For whom? e.g. Period 3, ${v.teacher.name.split(" ").slice(-1)[0]}`} maxLength={200} />
              </label>
              <button className="btn" type="submit">
                Add
              </button>
            </form>
          </details>

          {lines.length > 0 &&
            (isAdmin ? (
              <form action={submitAction} className={styles.submit}>
                <fieldset className={styles.pay}>
                  <legend className="sr-only">Pay by</legend>
                  <label>
                    <input type="radio" name="payment" value="po" defaultChecked /> School purchase order
                  </label>
                  <label>
                    <input type="radio" name="payment" value="card" /> Card
                  </label>
                </fieldset>
                <button className="btn btn-solid" type="submit">
                  Submit order
                </button>
              </form>
            ) : (
              <form action={askAction} className={styles.submit}>
                <span className={styles.hint}>A school admin sends the order.</span>
                <button className="btn btn-solid" type="submit">
                  Ask for approval
                </button>
              </form>
            ))}
        </section>

        <section className={styles.card} aria-labelledby="have-title">
          <h2 id="have-title" className={styles.h}>
            What our school has
          </h2>
          {stocks.map(({ kit, stock }) => (
            <div key={kit.id} className={styles.have}>
              <p className={styles.haveName}>{kit.name.replace(/ Kit$/, "")}</p>
              {stock.boxes || stock.refills ? (
                <>
                  <p>
                    {stock.boxes} {stock.boxes === 1 ? "box" : "boxes"}
                    {stock.refills ? ` · ${stock.refills} refills` : ""}
                  </p>
                  <p className={styles.hint}>
                    Enough for about {stock.runsLeft} more {stock.runsLeft === 1 ? "student" : "students"}
                    {stock.lastDelivery ? ` · last delivery ${day(stock.lastDelivery)}` : ""}
                  </p>
                </>
              ) : (
                <p className={styles.hint}>None yet.</p>
              )}
              {(() => {
                // A school with kits orders refills; a school with none starts with kits.
                const p = stock.boxes > 0 ? stock.refillProduct : stock.kitProduct;
                return p ? (
                  <Link href={`/orders?add=${p.key}#cart-title`} className={styles.quiet}>
                    {stock.boxes > 0 ? "Order refills" : "Order kits"}
                  </Link>
                ) : null;
              })()}
            </div>
          ))}
        </section>
      </div>

      <section className={`${styles.card} ${styles.way}`} aria-labelledby="way-title">
        <div className={styles.cardHead}>
          <h2 id="way-title" className={styles.h}>
            On the way
          </h2>
          {history.length > 0 && (
            <span className={styles.hint}>
              {history.filter((o) => o.status !== "Cancelled" && o.status !== "Refunded").length} orders ·{" "}
              <strong className={styles.cost}>{dollars(history.filter((o) => o.status !== "Cancelled" && o.status !== "Refunded").reduce((n, o) => n + o.totalCents, 0))}</strong> in total
            </span>
          )}
        </div>
        {history.length || pilot ? (
          <ul className={styles.orders}>
            {history.map((o) => (
              <li key={o.id} className={styles.order}>
                <span className={styles.orderMain}>
                  <strong>
                    {o.quantity} × {o.item}
                  </strong>
                  <span className={styles.cost}>
                    {dollars(o.totalCents)}
                    <span className={styles.hint}>
                      {" "}
                      ({dollars(o.unitCents)} each · {o.payment === "po" ? "school PO" : "card"})
                    </span>
                  </span>
                  <span className={styles.hint}>
                    {o.number} · asked by {o.requestedBy ?? "someone at your school"} on {day(o.createdAt)}
                    {o.forWho.length ? ` · for ${o.forWho.join("; ")}` : ""}
                  </span>
                </span>
                <ol className={styles.track} aria-label={`Status: ${o.status}`}>
                  {STEPS.map((st) => (
                    <li key={st} data-on={STEPS.indexOf(st) <= STEPS.indexOf(o.status) || undefined}>
                      {st}
                    </li>
                  ))}
                </ol>
                <span className={styles.orderEnd}>
                  {o.status === "Shipped" && o.tracking ? `${o.carrier ?? ""} ${o.tracking}` : o.status === "Arrived" ? `Arrived ${day(o.deliveredAt)}` : o.status === "Cancelled" || o.status === "Refunded" ? o.status : ""}
                  {(isAdmin || o.requestedBy === v.teacher.name) && (
                    <Link href={`/quotes/${o.id}`} className={styles.quiet}>
                      Quote
                    </Link>
                  )}
                  {isAdmin && o.invoiceUrl && (
                    <a href={o.invoiceUrl} className={styles.quiet}>
                      Invoice
                    </a>
                  )}
                </span>
              </li>
            ))}
            {pilot && (
              <li className={styles.order}>
                <span className={styles.orderMain}>
                  <strong>{pilot.school.freeUnits} × Luminol Forensics Kit</strong>
                  <span className={styles.cost}>Free</span>
                  <span className={styles.hint}>Included with the pilot</span>
                </span>
              </li>
            )}
          </ul>
        ) : (
          <p className="muted">Nothing ordered yet.</p>
        )}
      </section>
    </div>
  );
}
