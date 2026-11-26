import { asc } from "drizzle-orm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { db } from "@/db";
import { entities } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/viewer";
import styles from "../admin.module.css";
import { Notice } from "../Notice";
import { saveSellerAction } from "./actions";

export const metadata = { title: "Sellers" };

const F: { name: string; label: string; area?: boolean; hint?: string }[] = [
  { name: "legalName", label: "Legal name" },
  { name: "displayName", label: "Display name" },
  { name: "address", label: "Mailing address", area: true },
  { name: "ein", label: "EIN" },
  { name: "supportEmail", label: "Support email" },
  { name: "signerName", label: "Authorized signer (name)" },
  { name: "signerTitle", label: "Signer's title" },
  { name: "termsVersion", label: "Terms version (date)" },
  { name: "privacyVersion", label: "Privacy version (date)" },
  { name: "stripeKeyEnv", label: "Stripe key env var", hint: "The name of the Vercel variable, never the key itself." },
  { name: "stripeWebhookEnv", label: "Stripe webhook secret env var" },
];

/** Who sells: what prints on quotes, invoices and the legal pages. Fill in every [CONFIRM] before the pilot. */
export default async function SellersPage(props: PageProps<"/admin/sellers">) {
  await requireAdmin("security");
  const sp = await props.searchParams;
  const d = await db();
  const rows = await d.select().from(entities).orderBy(asc(entities.createdAt));
  return (
    <>
      <Notice sp={sp} />
      <h1 className={`h2 ${styles.title}`}>Sellers</h1>
      {rows.map((e) => (
        <form key={e.id} action={saveSellerAction} className="card" style={{ padding: 18, marginBottom: 20, display: "grid", gap: 10, maxWidth: 720 }}>
          <input type="hidden" name="id" value={e.id} />
          <h2 className="h3" style={{ margin: 0 }}>
            {e.displayName} <span className="muted">({e.key} · {e.taxStatus === "nonprofit" ? "nonprofit" : "for-profit"} · {e.isDefault ? "default seller" : e.active ? "active" : "not active yet"})</span>
          </h2>
          {F.map((f) => {
            const v = String((e as Record<string, unknown>)[f.name] ?? "");
            return (
              <label key={f.name} style={{ display: "grid", gap: 4 }}>
                <span>
                  {f.label} {v.includes("[CONFIRM") && <b style={{ color: "var(--sx-danger)" }}>needs confirming</b>}
                </span>
                {f.area ? <textarea name={f.name} defaultValue={v} rows={3} className="input" /> : <input name={f.name} defaultValue={v} className="input" />}
                {f.hint && <small className="muted">{f.hint}</small>}
              </label>
            );
          })}
          <SubmitButton className="btn btn-solid" pendingText="Saving…">
            Save
          </SubmitButton>
        </form>
      ))}
    </>
  );
}
