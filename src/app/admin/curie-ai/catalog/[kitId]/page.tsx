import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { Icon } from "@/components/ui/Icon";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { requireAdmin } from "@/lib/auth/viewer";
import { getCatalogRow, platformKits } from "@/lib/curie-ai/catalog-admin";
import { LocalTime } from "../../../LocalTime";
import { Notice } from "../../../Notice";
import { StudioHead } from "../../../StudioHead";
import { retireCatalogKitAction, updateCatalogKitAction } from "../../actions";
import { CatalogFields, rowValues } from "../../CatalogFields";

export const metadata = { title: "Catalog kit" };

export default async function CatalogKitPage(props: PageProps<"/admin/curie-ai/catalog/[kitId]">) {
  await requireAdmin("kits");
  const [{ kitId }, sp] = await Promise.all([props.params, props.searchParams]);
  const [row, platform] = await Promise.all([getCatalogRow(kitId), platformKits()]);
  if (!row) notFound();
  return (
    <>
      <Link href="/admin/curie-ai/catalog" className="st-back">
        <Icon name="chevron" size={14} /> Kit catalog
      </Link>
      <Notice sp={sp} />
      <StudioHead
        title={
          <>
            <span className="mono">{row.kitId}</span> {row.name}
          </>
        }
        sub={
          <>
            {row.status === "retired" ? "Retired: never recommended." : row.status === "draft" ? "Draft: not recommended until it is active." : "Active: Curie.AI may recommend it."} Last changed by {row.updatedBy ?? "nobody"}, <LocalTime iso={row.updatedAt.toISOString()} />.
          </>
        }
      />
      <form action={updateCatalogKitAction} className="st-card st-step" style={{ maxWidth: 900 }}>
        <CatalogFields v={rowValues(row)} platform={platform} fixedKitId={row.kitId} />
        <div>
          <SubmitButton className="btn btn-solid" pendingText="Saving…">
            Save
          </SubmitButton>
        </div>
      </form>
      {row.status !== "retired" && (
        <form action={retireCatalogKitAction} style={{ marginTop: 24 }}>
          <input type="hidden" name="kitId" value={row.kitId} />
          <ConfirmButton className="btn btn-danger" title={`Retire ${row.kitId}?`} text="Curie.AI will never recommend it again. Year plans that already list it keep it. You can set it back to active later." confirmLabel="Retire">
            Retire this kit
          </ConfirmButton>
        </form>
      )}
    </>
  );
}
