import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { listAssets } from "@/lib/assets";
import { ASSET_KIND_LABEL, ASSET_KINDS, COMPRESSION_RULES } from "@/lib/assets-shared";
import { requireAdmin } from "@/lib/auth/viewer";
import { formatBytes } from "@/lib/files";
import { ConfirmSubmit } from "../Confirm";
import { Notice } from "../Notice";
import { StudioHead } from "../StudioHead";
import { AssetUploader } from "./AssetUploader";
import { deleteAssetAction, updateAssetAction } from "./actions";

export const metadata = { title: "Asset library" };

const KIND_ICON: Record<string, string> = { image: "grid", diagram: "ngss", video: "video", document: "pdf" };

// The shared asset library (Phase 4): one place for the team's videos, images and diagrams, attached to kits and
// lessons from their own pages.
export default async function AssetsPage(props: PageProps<"/admin/assets">) {
  const actor = await requireAdmin();
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const kind = typeof sp.kind === "string" ? sp.kind : "";
  const rows = await listAssets({ q, kind });
  const editable = actor.role !== "viewer";
  const href = (k: string) => `/admin/assets?${new URLSearchParams({ ...(q ? { q } : {}), ...(k ? { kind: k } : {}) })}`;

  return (
    <>
      <Notice sp={sp} />
      <StudioHead title="Asset library" sub="Videos, images and diagrams the whole team can use. Attach them to kits and lessons from their pages." />

      {editable && (
        <section style={{ marginBottom: 20 }}>
          <AssetUploader />
        </section>
      )}

      <details className="st-details" style={{ marginBottom: 20 }}>
        <summary>
          <Icon name="chevron" size={14} /> Storage and compression rules
        </summary>
        <ul className="st-card stack" style={{ gap: 8, paddingLeft: 36 }}>
          {COMPRESSION_RULES.map((r) => (
            <li key={r} className="hint">
              {r}
            </li>
          ))}
        </ul>
      </details>

      <div className="st-toolbar">
        <nav className="st-chips" aria-label="Filter by type">
          <Link className="st-chip" href={href("")} aria-current={!kind ? "page" : undefined}>
            All
          </Link>
          {ASSET_KINDS.map((k) => (
            <Link key={k} className="st-chip" href={href(k)} aria-current={kind === k ? "page" : undefined}>
              {ASSET_KIND_LABEL[k]}s
            </Link>
          ))}
        </nav>
        <form className="st-search" action="/admin/assets">
          <Icon name="search" size={15} />
          {kind && <input type="hidden" name="kind" value={kind} />}
          <label className="sr-only" htmlFor="asset-q">
            Search assets
          </label>
          <input id="asset-q" name="q" className="input" placeholder="Search name or description" defaultValue={q} />
        </form>
      </div>

      <ul className="st-grid" style={{ listStyle: "none", padding: 0 }} aria-label="Assets">
        {rows.map((a) => (
          <li key={a.id} className="st-tile" id={`asset-${a.id}`}>
            <a href={`/api/admin/assets/${a.id}`} target="_blank" rel="noreferrer" style={{ display: "block", borderRadius: 10, overflow: "hidden", background: "var(--st-sunken)", aspectRatio: "16 / 10" }}>
              {a.thumbKey ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/admin/assets/${a.id}?thumb=1`} alt={a.alt || a.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" />
              ) : (
                <span style={{ display: "grid", placeItems: "center", height: "100%", color: "var(--st-muted)" }}>
                  <Icon name={KIND_ICON[a.kind] ?? "folder"} size={28} />
                </span>
              )}
            </a>
            <span className="st-tileTitle">{a.name}</span>
            <span className="st-tileText">
              {ASSET_KIND_LABEL[a.kind as keyof typeof ASSET_KIND_LABEL] ?? a.kind} · {formatBytes(a.bytes)}
              {a.originalBytes && a.originalBytes > a.bytes ? ` (from ${formatBytes(a.originalBytes)})` : ""}
              {a.width && a.height ? ` · ${a.width}×${a.height}` : ""}
              {a.durationSec ? ` · ${Math.floor(a.durationSec / 60)}:${String(a.durationSec % 60).padStart(2, "0")}` : ""}
            </span>
            <span className="hint">
              {a.uses.length ? (
                <>
                  Used in{" "}
                  {a.uses.map((u, i) => (
                    <span key={u.type + u.id}>
                      {i > 0 && ", "}
                      <Link className="link" href={u.type === "kit" ? `/admin/kits/${u.id}?tab=files` : `/admin/content/${u.id}`}>
                        {u.title}
                      </Link>
                    </span>
                  ))}
                </>
              ) : (
                "Not used yet"
              )}{" "}
              · {a.byName}
            </span>
            {a.tags.length > 0 && <span className="hint">#{a.tags.join(" #")}</span>}
            {editable && (
              <details className="st-details">
                <summary>
                  <Icon name="chevron" size={14} /> Edit
                </summary>
                <form action={updateAssetAction} className="stack" style={{ gap: 8 }}>
                  <input type="hidden" name="id" value={a.id} />
                  <label className="label" htmlFor={`n-${a.id}`}>
                    Name
                  </label>
                  <input id={`n-${a.id}`} name="name" className="input" defaultValue={a.name} />
                  <label className="label" htmlFor={`a-${a.id}`}>
                    Description (alt text)
                  </label>
                  <input id={`a-${a.id}`} name="alt" className="input" defaultValue={a.alt} />
                  <label className="label" htmlFor={`t-${a.id}`}>
                    Tags (comma separated)
                  </label>
                  <input id={`t-${a.id}`} name="tags" className="input" defaultValue={a.tags.join(", ")} />
                  <div className="row" style={{ gap: 8 }}>
                    <button className="btn btn-sm btn-solid">Save</button>
                    <a className="btn btn-sm" href={`/api/admin/assets/${a.id}?download=1`}>
                      Download
                    </a>
                  </div>
                </form>
                <form action={deleteAssetAction} style={{ marginTop: 8 }}>
                  <input type="hidden" name="id" value={a.id} />
                  <ConfirmSubmit className="btn btn-xs btn-danger" title={`Are you sure you want to delete “${a.name}”?`} message={a.uses.length ? "It is still used, so it will be refused until it's unlinked." : "The file is removed from storage. This can't be undone."}>
                    Delete
                  </ConfirmSubmit>
                </form>
              </details>
            )}
          </li>
        ))}
        {!rows.length && <li className="st-empty">{q || kind ? "No assets match." : "No assets yet."}</li>}
      </ul>
    </>
  );
}
