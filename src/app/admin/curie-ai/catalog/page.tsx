import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { CATALOG_GUESSES } from "@/content/curie-catalog";
import { requireAdmin } from "@/lib/auth/viewer";
import { listCatalog, platformKits } from "@/lib/curie-ai/catalog-admin";
import { Notice } from "../../Notice";
import { StudioHead } from "../../StudioHead";
import { createCatalogKitAction } from "../actions";
import { CatalogFields, type CatalogFormValues } from "../CatalogFields";

export const metadata = { title: "Curie.AI kit catalog" };

const STATUS_TEXT: Record<string, string> = { active: "Active", draft: "Draft", retired: "Retired" };

// The table the Teacher Integrator matches lessons and year plans against. The model can only cite kit_ids that are
// active rows here; drafts and retired kits are never recommended. Rows are retired, never deleted.
export default async function CatalogPage(props: PageProps<"/admin/curie-ai/catalog">) {
  await requireAdmin("kits");
  const sp = await props.searchParams;
  const [rows, platform] = await Promise.all([listCatalog(), platformKits()]);
  const typed: CatalogFormValues = Object.fromEntries(Object.entries(sp).filter(([k, v]) => k !== "ok" && k !== "err" && typeof v === "string")) as CatalogFormValues;
  return (
    <>
      <Link href="/admin/curie-ai" className="st-back">
        <Icon name="chevron" size={14} /> Curie.AI
      </Link>
      <Notice sp={sp} />
      <StudioHead title="Kit catalog" sub="What Curie.AI may recommend. Only active kits are ever suggested, and every kit_id the model returns is checked against this table." />

      <div className="table-wrap" style={{ marginBottom: 32 }}>
        <table className="table">
          <thead>
            <tr>
              <th scope="col">kit_id</th>
              <th scope="col">Name</th>
              <th scope="col">Subject</th>
              <th scope="col">Standards</th>
              <th scope="col">Periods</th>
              <th scope="col">Lead time</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.kitId}>
                <td className="mono">
                  <Link className="link" href={`/admin/curie-ai/catalog/${encodeURIComponent(r.kitId)}`}>
                    {r.kitId}
                  </Link>
                </td>
                <td>{r.name}</td>
                <td>{r.subject}</td>
                <td className="mono">{r.ngssPe.join(", ") || "None"}</td>
                <td>{r.classPeriods}</td>
                <td>{r.leadTimeDays} days</td>
                <td>{STATUS_TEXT[r.status] ?? r.status}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={7} className="hint">
                  The catalog is empty.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <section className="st-card" style={{ padding: 20, marginBottom: 32 }} aria-labelledby="guess-h">
        <h2 id="guess-h" className="h4">
          Check these seeded values
        </h2>
        <p className="hint">The starting rows came from the kit pages, lessons and teacher guides. These fields weren&apos;t stated anywhere, so they are placeholders:</p>
        <ul className="stack" style={{ gap: 4 }}>
          {CATALOG_GUESSES.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
      </section>

      <form action={createCatalogKitAction} className="st-card st-step" style={{ maxWidth: 900 }} aria-labelledby="add-h">
        <h2 id="add-h" className="h4">
          Add a kit
        </h2>
        <CatalogFields v={{ classPeriods: "1", leadTimeDays: "10", ...typed }} platform={platform} />
        <div>
          <SubmitButton className="btn btn-solid" pendingText="Adding…">
            Add to catalog
          </SubmitButton>
        </div>
      </form>
    </>
  );
}
