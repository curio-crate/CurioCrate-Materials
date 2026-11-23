import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { assetPicker } from "@/lib/assets";
import { can, ROLE_LABEL } from "@/lib/auth/roles";
import { requireAdmin } from "@/lib/auth/viewer";
import { asKitKind, costText, formatCents, isDraftKit, KIT_KIND, partsTotal } from "@/lib/kit-parts";
import { getStudioKit, kitProfile } from "@/lib/kit-studio";
import { kitRecord } from "@/lib/pipeline";
import { canApproveGate, canMoveKit, isFinalGate, nextStage, SPEC_SECTIONS, STAGE_LABEL, stageIndex, STAGES } from "@/lib/pipeline-shared";
import { listComments } from "@/lib/team/comments";
import { Avatar } from "../../Avatar";
import { ConfirmSubmit } from "../../Confirm";
import { Activities } from "../../files/Activities";
import { LocalTime } from "../../LocalTime";
import { DriveAttachments } from "../../drive/DriveAttachments";
import { OpenAsSheet } from "../../drive/OpenAsSheet";
import { Notice } from "../../Notice";
import { StudioHead } from "../../StudioHead";
import { deleteKitAction, saveKitIdentityAction } from "../actions";
import {
  addKitLinkAction,
  approveGateAction,
  cutVersionAction,
  kitCommentAction,
  moveKitAction,
  onlineKitAction,
  removeKitLinkAction,
  requestApprovalAction,
  resolveKitCommentAction,
  saveSpecAction,
  stagePlanAction,
  withdrawApprovalAction,
} from "../record-actions";

export const metadata = { title: "Kit" };

const TABS = [
  ["overview", "Overview"],
  ["spec", "Spec"],
  ["bom", "Bill of materials"],
  ["files", "Files & assets"],
  ["tasks", "To-dos"],
  ["discussion", "Discussion"],
] as const;
type Tab = (typeof TABS)[number][0];

// The kit record (Phase 3): where the kit is in the pipeline and who owns each stage, its spec, its bill of materials
// and version history, linked Drive files and assets, linked lessons, its online version, to-dos and a discussion.
// Everyone in Studio can read it; Production and Admins change it (gate approvals follow the pipeline's rules).
export default async function KitPage(props: PageProps<"/admin/kits/[id]">) {
  const actor = await requireAdmin();
  const { id } = await props.params;
  const sp = await props.searchParams;
  const kit = await getStudioKit(id);
  if (!kit) notFound();
  const [p, rec, thread, picker] = await Promise.all([kitProfile(kit.id), kitRecord(kit.id), listComments("kit", kit.id), assetPicker()]);
  if (!rec) notFound();
  const nowMs = new Date().getTime();
  const tab: Tab = TABS.some(([t]) => t === sp.tab) ? (sp.tab as Tab) : "overview";
  const kind = asKitKind(kit.kind);
  const draft = isDraftKit(kit);
  const total = partsTotal(p.parts);
  const editKits = can(actor.role, "kits");
  const stage = rec.stage;
  const next = nextStage(stage);
  const ownerId = kit.stageOwners?.[stage];
  const mayMove = canMoveKit(actor.role, ownerId === actor.adminId);
  const mayApprove = canApproveGate(actor.role, stage);
  const counts: Partial<Record<Tab, number>> = { files: rec.links.length, tasks: rec.tasks.filter((t) => t.status === "open").length, discussion: thread.filter((c) => !c.resolvedAt).length, bom: p.parts.length };
  const hidden = (
    <>
      <input type="hidden" name="kitId" value={kit.id} />
      <input type="hidden" name="tab" value={tab} />
    </>
  );

  return (
    <>
      <Link href={editKits ? "/admin/kits" : "/admin/pipeline"} className="st-back">
        <Icon name="chevron" size={14} /> {editKits ? "Kits" : "Kit pipeline"}
      </Link>
      <Notice sp={sp} />
      <StudioHead title={kit.name} sub={`${KIT_KIND[kind].label} · code prefix ${kit.code} · ${kit.gradeBand}${kit.tagline ? ` · ${kit.tagline}` : ""}`}>
        <span className="st-pill">{STAGE_LABEL[stage]}</span>
        <span className={`st-pill ${draft ? "st-pill-warn" : "st-pill-ok"}`}>{draft ? "Draft · in curriculum" : "Published"}</span>
        {(can(actor.role, "library") || editKits) && (
          <Link className="btn btn-sm" href={`/admin/files/${kit.id}`}>
            Open in Materials library
          </Link>
        )}
      </StudioHead>

      <nav className="st-tabs" aria-label="Kit record">
        {TABS.map(([t, label]) => (
          <Link key={t} href={`/admin/kits/${kit.id}${t === "overview" ? "" : `?tab=${t}`}`} className="st-tab" aria-current={t === tab ? "page" : undefined} scroll={false}>
            {label}
            {!!counts[t] && <span className="st-tabCount">{counts[t]}</span>}
          </Link>
        ))}
      </nav>

      {tab === "overview" && (
        <>
          <section className="st-card stack" style={{ gap: 16, marginBottom: 24 }} aria-labelledby="pipe-h">
            <div className="st-sectionHead" style={{ margin: 0 }}>
              <h2 id="pipe-h" className="st-h2">
                Pipeline
              </h2>
              <Link className="text-link" href="/admin/pipeline">
                Board
              </Link>
            </div>
            <ol className="st-chips" aria-label="Stages" style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {STAGES.map((s) => (
                <li key={s} className="st-chip" data-current={s === stage || undefined} data-past={stageIndex(s) < stageIndex(stage) || undefined}>
                  {stageIndex(s) < stageIndex(stage) && <Icon name="check" size={12} />} {STAGE_LABEL[s]}
                  {s === stage && <span className="sr-only"> (current stage)</span>}
                </li>
              ))}
            </ol>
            {next ? (
              <div className="stack" style={{ gap: 10 }}>
                <p className="hint" style={{ margin: 0 }}>
                  Gate {STAGE_LABEL[stage]} → {STAGE_LABEL[next]}
                  {isFinalGate(stage) ? " is the final gate: only an Admin can approve it." : ": a head or an admin approves it."}{" "}
                  {rec.currentApproval ? (
                    <strong>
                      Approved by {rec.currentApproval.approverName} <LocalTime iso={rec.currentApproval.createdAt.toISOString()} />
                      {rec.currentApproval.note ? `: “${rec.currentApproval.note}”` : ""}.
                    </strong>
                  ) : (
                    <strong>Not approved yet.</strong>
                  )}
                </p>
                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  {mayApprove && !rec.currentApproval && (
                    <form action={approveGateAction} className="row" style={{ gap: 8 }}>
                      {hidden}
                      <label className="sr-only" htmlFor="gate-note">
                        Approval note
                      </label>
                      <input id="gate-note" name="note" className="input" placeholder="Note (optional)" style={{ width: 220 }} />
                      <button className="btn btn-sm btn-solid">
                        <Icon name="check" size={14} /> Approve gate
                      </button>
                    </form>
                  )}
                  {rec.currentApproval && (rec.currentApproval.approverId === actor.adminId || actor.role === "admin") && (
                    <form action={withdrawApprovalAction}>
                      {hidden}
                      <button className="btn btn-sm">Withdraw approval</button>
                    </form>
                  )}
                  {!rec.currentApproval && actor.role !== "viewer" && !mayApprove && (
                    <form action={requestApprovalAction}>
                      {hidden}
                      <button className="btn btn-sm">Request approval</button>
                    </form>
                  )}
                  {mayMove && (
                    <form action={moveKitAction}>
                      {hidden}
                      <input type="hidden" name="to" value={next} />
                      <button className="btn btn-sm btn-solid" disabled={!rec.currentApproval}>
                        Move to {STAGE_LABEL[next]} <Icon name="arrow" size={14} />
                      </button>
                    </form>
                  )}
                  {mayMove && stageIndex(stage) > 0 && (
                    <form action={moveKitAction} className="row" style={{ gap: 6 }}>
                      {hidden}
                      <label className="sr-only" htmlFor="back-to">
                        Send back to
                      </label>
                      <select id="back-to" name="to" className="select" defaultValue={STAGES[stageIndex(stage) - 1]} style={{ width: "auto" }}>
                        {STAGES.slice(0, stageIndex(stage)).map((s) => (
                          <option key={s} value={s}>
                            {STAGE_LABEL[s]}
                          </option>
                        ))}
                      </select>
                      <ConfirmSubmit className="btn btn-sm" title="Send this kit back?" message="Approvals of the stages it re-enters are voided, so those gates need approving again." confirmLabel="Send back">
                        Send back
                      </ConfirmSubmit>
                    </form>
                  )}
                </div>
              </div>
            ) : (
              <p className="hint" style={{ margin: 0 }}>
                Launched. {draft ? "Curriculum still has to publish it to teachers in the Materials library." : "Teachers can see it."}
              </p>
            )}
          </section>

          <section aria-labelledby="owners-h" style={{ marginBottom: 24 }}>
            <div className="st-sectionHead">
              <h2 id="owners-h" className="st-h2">
                Stage owners and due dates
              </h2>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Stage</th>
                    <th scope="col">Owner</th>
                    <th scope="col">Due</th>
                    <th scope="col">Gate</th>
                    {editKits && (
                      <th scope="col">
                        <span className="sr-only">Save</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {STAGES.map((s) => {
                    const owner = kit.stageOwners?.[s];
                    const appr = rec.approvals.find((a) => a.stage === s && !a.revokedAt);
                    const formId = `plan-${s}`;
                    return (
                      <tr key={s} aria-current={s === stage ? "step" : undefined}>
                        <th scope="row">
                          {STAGE_LABEL[s]}
                          {s === stage && <span className="st-pill" style={{ marginLeft: 8 }}>Now</span>}
                        </th>
                        <td>
                          {editKits ? (
                            <select form={formId} name="owner" className="select" defaultValue={owner ?? ""} aria-label={`${STAGE_LABEL[s]} owner`}>
                              <option value="">No owner</option>
                              {rec.people.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.name} ({ROLE_LABEL[u.role]})
                                </option>
                              ))}
                            </select>
                          ) : owner ? (
                            (rec.peopleName.get(owner) ?? "Former member")
                          ) : (
                            <span className="hint">—</span>
                          )}
                        </td>
                        <td>{editKits ? <input form={formId} type="date" name="due" className="input" defaultValue={kit.stageDue?.[s] ?? ""} aria-label={`${STAGE_LABEL[s]} due date`} /> : (kit.stageDue?.[s] ?? <span className="hint">—</span>)}</td>
                        <td className="hint">{s === "launched" ? "—" : appr ? `Approved by ${appr.approverName}` : stageIndex(s) < stageIndex(stage) ? "Passed" : isFinalGate(s) ? "Admin only" : "Head or admin"}</td>
                        {editKits && (
                          <td>
                            <form id={formId} action={stagePlanAction}>
                              {hidden}
                              <input type="hidden" name="stage" value={s} />
                              <button className="btn btn-xs">Save</button>
                            </form>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <div className="st-grid" style={{ marginBottom: 24 }}>
            <div className="st-tile">
              <span className="st-tileTitle">Lessons</span>
              <span className="st-tileNum">{p.lessons.length}</span>
            </div>
            <div className="st-tile">
              <span className="st-tileTitle">Manuals & files</span>
              <span className="st-tileNum">{p.files.length}</span>
            </div>
            {kind === "physical" ? (
              <div className="st-tile">
                <span className="st-tileTitle">Cost per kit</span>
                <span className="st-tileNum">{costText(total, p.parts.length)}</span>
              </div>
            ) : (
              <div className="st-tile">
                <span className="st-tileTitle">HTML5 / JS activities</span>
                <span className="st-tileNum">{p.activities.length}</span>
              </div>
            )}
          </div>

          <section aria-labelledby="online-h" style={{ marginBottom: 24 }}>
            <div className="st-sectionHead">
              <h2 id="online-h" className="st-h2">
                {kind === "physical" ? "Online version" : "Physical kits using this online kit"}
              </h2>
            </div>
            {kind === "physical" ? (
              <div className="st-card stack" style={{ gap: 10 }}>
                <p className="hint" style={{ margin: 0 }}>
                  {rec.onlineKit ? (
                    <>
                      Linked to <Link className="link" href={`/admin/kits/${rec.onlineKit.id}`}>{rec.onlineKit.name}</Link> · teachers open it at{" "}
                      <a className="link" href={`/kits/${rec.onlineKit.slug}`} target="_blank" rel="noreferrer">
                        /kits/{rec.onlineKit.slug}
                      </a>
                      {rec.onlineKit.status === "draft" ? " (still a draft)" : ""}.
                    </>
                  ) : (
                    "Not linked to an online kit yet."
                  )}
                </p>
                {editKits && (
                  <form action={onlineKitAction} className="row" style={{ gap: 8 }}>
                    {hidden}
                    <label className="sr-only" htmlFor="online">
                      Online kit
                    </label>
                    <select id="online" name="onlineKitId" className="select" defaultValue={kit.onlineKitId ?? ""} style={{ width: "auto" }}>
                      <option value="">No online version</option>
                      {rec.onlineKits.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                    <button className="btn btn-sm">Save</button>
                  </form>
                )}
              </div>
            ) : (
              <p className="st-card hint">{rec.physicalUsingMe.length ? rec.physicalUsingMe.map((k) => k.name).join(", ") : "No physical kit links to this one yet."}</p>
            )}
          </section>

          <section aria-labelledby="lessons-h" style={{ marginBottom: 24 }}>
            <div className="st-sectionHead">
              <h2 id="lessons-h" className="st-h2">
                Linked lessons
              </h2>
              {can(actor.role, "lessons") && (
                <Link className="text-link" href={`/admin/content?kit=${kit.id}`}>
                  Open in Lessons
                </Link>
              )}
            </div>
            <ul className="st-list">
              {p.lessons.map((l) => (
                <li key={l.id}>
                  <Link href={can(actor.role, "lessons") ? `/admin/content/${l.id}` : `/lessons/${l.slug}`} className="st-row">
                    <span className="st-rowIcon" aria-hidden="true">
                      <Icon name={l.type} size={20} />
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <span className="st-rowTitle">{l.title}</span>
                      <span className="st-rowMeta">
                        {l.materials.length} material{l.materials.length === 1 ? "" : "s"}
                        {l.ngss.length ? ` · NGSS ${l.ngss.join(", ")}` : ""}
                      </span>
                    </span>
                    <span className={`st-pill st-rowTier ${l.state === "published" ? "st-pill-ok" : "st-pill-warn"}`}>{l.state[0].toUpperCase() + l.state.slice(1)}</span>
                    <span className="st-rowGo" aria-hidden="true">
                      <Icon name="chevron" size={18} />
                    </span>
                  </Link>
                </li>
              ))}
              {!p.lessons.length && <li className="st-empty">No lessons for this kit yet.</li>}
            </ul>
          </section>

          {kind === "online" && editKits && (
            <section aria-labelledby="assets-h" style={{ marginBottom: 24 }}>
              <div className="st-sectionHead">
                <h2 id="assets-h" className="st-h2">
                  HTML5 / JavaScript activities
                </h2>
              </div>
              <Activities kit={kit} activities={p.activities} lessons={p.lessons.map((l) => ({ id: l.id, title: l.title, kitId: l.kitId }))} />
            </section>
          )}

          {!!rec.history.length && (
            <details className="st-details">
              <summary>
                <Icon name="chevron" size={14} /> Stage history ({rec.history.length})
              </summary>
              <ul className="st-card stack" style={{ gap: 6, listStyle: "none" }}>
                {rec.history.map((h) => (
                  <li key={h.id} className="hint">
                    <LocalTime iso={h.createdAt.toISOString()} /> · {h.byName}: {h.fromStage ? STAGE_LABEL[h.fromStage as keyof typeof STAGE_LABEL] : "—"} → {STAGE_LABEL[h.toStage as keyof typeof STAGE_LABEL]}
                    {h.note ? ` (“${h.note}”)` : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {editKits && (
            <>
              <details className="st-details" style={{ marginTop: 32 }}>
                <summary>
                  <Icon name="chevron" size={14} /> Edit name, one-line description and card style
                </summary>
                <form action={saveKitIdentityAction} className="st-card st-step" style={{ maxWidth: 760 }}>
                  <input type="hidden" name="id" value={kit.id} />
                  <div className="st-fields">
                    <div className="field">
                      <label className="label" htmlFor="name">
                        Kit name
                      </label>
                      <input id="name" name="name" className="input" required minLength={3} defaultValue={kit.name} />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="accent">
                        Card style
                      </label>
                      <select id="accent" name="accent" className="select" defaultValue={kit.accent}>
                        <option value="lum">Teal glow</option>
                        <option value="gold">Gold</option>
                        <option value="blue">Night blue</option>
                      </select>
                    </div>
                    <div className="field st-span2">
                      <label className="label" htmlFor="tagline">
                        What it is, in one line
                      </label>
                      <input id="tagline" name="tagline" className="input" defaultValue={kit.tagline} />
                    </div>
                  </div>
                  <div>
                    <SubmitButton className="btn btn-solid">Save</SubmitButton>
                  </div>
                </form>
              </details>

              <section style={{ marginTop: 32 }} aria-labelledby="danger-h">
                <h2 id="danger-h" className="st-h2">
                  Delete this kit
                </h2>
                <p className="hint" style={{ maxWidth: 640 }}>
                  Removes the kit with all {p.lessons.length} lesson(s), {p.files.length} manual(s) and file(s), parts and uploaded files, plus its redemption codes and every school&apos;s access to it. Orders that only contained this kit are deleted too.
                </p>
                <form action={deleteKitAction}>
                  <input type="hidden" name="id" value={kit.id} />
                  <ConfirmSubmit
                    className="btn btn-sm btn-danger"
                    title={`Are you sure you want to delete “${kit.name}”?`}
                    message="The whole kit, its lessons, materials, files, codes and orders are erased and schools lose access. This is permanent and does not go to Recently deleted."
                    confirmLabel="Delete kit"
                  >
                    <Icon name="trash" size={15} /> Delete kit
                  </ConfirmSubmit>
                </form>
              </section>
            </>
          )}
        </>
      )}

      {tab === "spec" && (
        <form action={saveSpecAction} className="st-card stack" style={{ gap: 16, maxWidth: 880 }}>
          {hidden}
          {SPEC_SECTIONS.map(([key, label, help]) => (
            <div key={key} className="field">
              <label className="label" htmlFor={`spec-${key}`}>
                {label}
              </label>
              {editKits ? (
                <textarea id={`spec-${key}`} name={key} className="textarea" rows={key === "overview" || key === "requirements" ? 5 : 3} defaultValue={kit.spec?.[key] ?? ""} placeholder={help} />
              ) : (
                <p id={`spec-${key}`} style={{ whiteSpace: "pre-wrap", margin: 0 }} className={kit.spec?.[key] ? undefined : "hint"}>
                  {kit.spec?.[key] || "Not written yet."}
                </p>
              )}
            </div>
          ))}
          {editKits && (
            <div>
              <SubmitButton className="btn btn-solid">Save spec</SubmitButton>
            </div>
          )}
        </form>
      )}

      {tab === "bom" && (
        <>
          {kind === "physical" ? (
            <section aria-labelledby="catalog-h">
              <div className="st-sectionHead">
                <h2 id="catalog-h" className="st-h2">
                  Bill of materials
                </h2>
                <span className="row" style={{ gap: 12 }}>
                  {!!p.parts.length && editKits && (
                    <a className="text-link" href={`/admin/kits/${kit.id}/parts.csv`}>
                      Download CSV
                    </a>
                  )}
                  {!!p.parts.length && editKits && <OpenAsSheet source={`parts:${kit.id}`} />}
                  {(can(actor.role, "library") || editKits) && (
                    <Link className="text-link" href={`/admin/files/${kit.id}?tab=parts`}>
                      Edit parts
                    </Link>
                  )}
                </span>
              </div>
              <div className="table-wrap">
                <table className="table">
                  <caption className="sr-only">Bill of materials for {kit.name}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Part or component</th>
                      <th scope="col" className="st-num">
                        Qty per kit
                      </th>
                      <th scope="col" className="st-num">
                        Unit cost
                      </th>
                      <th scope="col" className="st-num">
                        Line total
                      </th>
                      <th scope="col">Supplier</th>
                      <th scope="col">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.parts.map((x) => (
                      <tr key={x.id}>
                        <td>{x.name}</td>
                        <td className="st-num">{x.quantity}</td>
                        <td className="st-num">{formatCents(x.unitCostCents)}</td>
                        <td className="st-num">{x.unitCostCents == null ? "—" : formatCents(x.unitCostCents * x.quantity)}</td>
                        <td className="hint">
                          {x.supplierUrl ? (
                            <a className="link" href={x.supplierUrl} target="_blank" rel="noreferrer">
                              {x.supplier}
                            </a>
                          ) : (
                            (x.supplier ?? "—")
                          )}
                        </td>
                        <td className="hint">{x.notes ?? "—"}</td>
                      </tr>
                    ))}
                    {!p.parts.length && (
                      <tr>
                        <td colSpan={6} className="st-empty" style={{ padding: 28 }}>
                          No parts yet. They are listed in the Materials library (Parts & components) and appear here with their prices.
                        </td>
                      </tr>
                    )}
                  </tbody>
                  {!!p.parts.length && (
                    <tfoot>
                      <tr>
                        <td colSpan={3}>
                          <strong>Rolled-up cost per kit</strong>
                          {total.unpriced > 0 && <span className="hint"> · {total.unpriced} part{total.unpriced === 1 ? "" : "s"} without a price, so this is a minimum</span>}
                        </td>
                        <td className="st-num">
                          <strong>{costText(total, p.parts.length)}</strong>
                        </td>
                        <td colSpan={2} />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </section>
          ) : (
            <p className="st-card hint">Online kits have no physical parts. Versions still record what changed.</p>
          )}

          <section className="st-section" aria-labelledby="versions-h">
            <div className="st-sectionHead">
              <h2 id="versions-h" className="st-h2">
                Version history
              </h2>
            </div>
            {editKits && (
              <form action={cutVersionAction} className="st-card row" style={{ gap: 10, alignItems: "flex-end", flexWrap: "wrap", marginBottom: 14 }}>
                {hidden}
                <div className="field" style={{ width: 120 }}>
                  <label className="label" htmlFor="v-name">
                    Version
                  </label>
                  <input id="v-name" name="version" className="input" required placeholder="1.1" />
                </div>
                <div className="field" style={{ flex: 1, minWidth: 240 }}>
                  <label className="label" htmlFor="v-notes">
                    What changed
                  </label>
                  <input id="v-notes" name="notes" className="input" placeholder="Swapped the magnet supplier, added a second compass" />
                </div>
                <SubmitButton className="btn btn-solid">Save version</SubmitButton>
                <p className="hint" style={{ width: "100%", margin: 0 }}>
                  Freezes today&apos;s bill of materials and its cost into the version. Versions can&apos;t be edited afterwards.
                </p>
              </form>
            )}
            <ul className="st-list">
              {rec.versions.map((v) => (
                <li key={v.id}>
                  <details className="st-card">
                    <summary className="row" style={{ gap: 10, cursor: "pointer" }}>
                      <strong>v{v.version}</strong>
                      {v.isCurrent && <span className="st-pill st-pill-ok">Current</span>}
                      <span className="hint">
                        <LocalTime iso={v.releasedAt.toISOString()} />
                        {v.byName ? ` · ${v.byName}` : ""}
                        {v.bom ? ` · ${v.bom.length} part${v.bom.length === 1 ? "" : "s"} · ${costText({ cents: v.costCents ?? 0, unpriced: v.unpriced ?? 0 }, v.bom.length)}` : " · no bill of materials recorded"}
                      </span>
                      {v.notes && <span className="hint">· {v.notes}</span>}
                    </summary>
                    {v.bom && v.bom.length > 0 && (
                      <div className="table-wrap" style={{ marginTop: 12 }}>
                        <table className="table">
                          <caption className="sr-only">Bill of materials in version {v.version}</caption>
                          <thead>
                            <tr>
                              <th scope="col">Part</th>
                              <th scope="col" className="st-num">
                                Qty
                              </th>
                              <th scope="col" className="st-num">
                                Unit cost
                              </th>
                              <th scope="col">Supplier</th>
                            </tr>
                          </thead>
                          <tbody>
                            {v.bom.map((b, i) => (
                              <tr key={i}>
                                <td>{b.name}</td>
                                <td className="st-num">{b.quantity}</td>
                                <td className="st-num">{formatCents(b.unitCostCents)}</td>
                                <td className="hint">{b.supplier ?? "—"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </details>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      {tab === "files" && (
        <section aria-labelledby="files-h">
          <div style={{ marginBottom: 24 }}>
            <DriveAttachments target={`kit:${kit.id}`} title="Google Drive files for this kit" />
          </div>
          <div className="st-sectionHead">
            <h2 id="files-h" className="st-h2">
              Links and library assets
            </h2>
            <Link className="text-link" href="/admin/assets">
              Asset library
            </Link>
          </div>
          <ul className="st-list" style={{ marginBottom: 18 }}>
            {rec.links.map(({ l, asset }) => (
              <li key={l.id} className="st-row" style={{ cursor: "default" }}>
                <span className="st-rowIcon" aria-hidden="true">
                  <Icon name={l.kind === "asset" ? (asset?.kind === "video" ? "video" : "grid") : l.kind === "drive" ? "folder" : "share"} size={20} />
                </span>
                <span style={{ minWidth: 0 }}>
                  <a className="st-rowTitle link" href={l.kind === "asset" ? `/api/admin/assets/${l.assetId}` : (l.url ?? "#")} target="_blank" rel="noreferrer">
                    {l.title}
                  </a>
                  <span className="st-rowMeta">{l.kind === "asset" ? `Asset · ${asset?.kind ?? ""}` : l.kind === "drive" ? "Google Drive" : new URL(l.url ?? "https://x").hostname}</span>
                </span>
                {actor.role !== "viewer" && (
                  <form action={removeKitLinkAction}>
                    {hidden}
                    <input type="hidden" name="id" value={l.id} />
                    <ConfirmSubmit className="btn btn-xs" title={`Remove “${l.title}” from this kit?`} message="Only the link is removed; the file itself stays where it is.">
                      Remove
                    </ConfirmSubmit>
                  </form>
                )}
              </li>
            ))}
            {!rec.links.length && <li className="st-empty">Nothing linked yet.</li>}
          </ul>
          {actor.role !== "viewer" && (
            <div className="st-grid">
              <form action={addKitLinkAction} className="st-card stack" style={{ gap: 10 }}>
                {hidden}
                <h3 className="st-h">Link a Google Drive file</h3>
                <input name="url" className="input" required placeholder="Paste a Google Drive, Docs or Sheets link" aria-label="Link" />
                <input name="title" className="input" placeholder="Title (optional)" aria-label="Title" />
                <div>
                  <button className="btn btn-sm btn-solid">Add link</button>
                </div>
              </form>
              <form action={addKitLinkAction} className="st-card stack" style={{ gap: 10 }}>
                {hidden}
                <h3 className="st-h">Attach from the asset library</h3>
                <select name="assetId" className="select" required defaultValue="" aria-label="Asset">
                  <option value="" disabled>
                    {picker.length ? "Choose an asset" : "The library is empty"}
                  </option>
                  {picker.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.kind})
                    </option>
                  ))}
                </select>
                <div>
                  <button className="btn btn-sm btn-solid" disabled={!picker.length}>
                    Attach
                  </button>
                </div>
              </form>
            </div>
          )}
        </section>
      )}

      {tab === "tasks" && (
        <section aria-labelledby="ktasks-h">
          <div className="st-sectionHead">
            <h2 id="ktasks-h" className="st-h2">
              To-dos for this kit
            </h2>
            <Link className="text-link" href={`/admin/tasks?kit=${kit.id}`}>
              All to-dos
            </Link>
          </div>
          <ul className="st-list">
            {rec.tasks.map((t) => (
              <li key={t.id}>
                <Link href={`/admin/tasks#task-${t.id}`} className="st-row">
                  <span className="st-rowIcon" aria-hidden="true">
                    <Icon name={t.status === "done" ? "check" : "todo"} size={20} />
                  </span>
                  <span style={{ minWidth: 0 }}>
                    <span className="st-rowTitle">{t.title}</span>
                    <span className="st-rowMeta">
                      {rec.peopleName.get(t.assigneeId) ?? "Former member"} · due <LocalTime iso={t.dueAt.toISOString()} />
                    </span>
                  </span>
                  <span className={`st-pill st-rowTier ${t.status === "done" ? "st-pill-ok" : t.dueAt.getTime() < nowMs ? "st-pill-bad" : ""}`}>{t.status === "done" ? "Done" : t.dueAt.getTime() < nowMs ? "Overdue" : "Open"}</span>
                  <span className="st-rowGo" aria-hidden="true">
                    <Icon name="chevron" size={18} />
                  </span>
                </Link>
              </li>
            ))}
            {!rec.tasks.length && <li className="st-empty">No to-dos linked to this kit.</li>}
          </ul>
        </section>
      )}

      {tab === "discussion" && (
        <section aria-labelledby="disc-h" style={{ maxWidth: 820 }}>
          <h2 id="disc-h" className="sr-only">
            Discussion
          </h2>
          <ul style={{ listStyle: "none", padding: 0, margin: "0 0 16px" }}>
            {thread.map((c) => (
              <li key={c.id} className="st-card" style={{ display: "flex", gap: 12, opacity: c.resolvedAt ? 0.6 : 1, marginBottom: 10 }}>
                <Avatar person={c.author} size={28} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <strong>{c.author.name}</strong>
                    <span className="hint">
                      <LocalTime iso={c.createdAt.toISOString()} />
                    </span>
                    {c.resolvedAt && <span className="st-pill st-pill-muted">Resolved</span>}
                  </div>
                  <p style={{ whiteSpace: "pre-wrap", margin: "4px 0 0" }}>{c.body}</p>
                </div>
                <form action={resolveKitCommentAction}>
                  {hidden}
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="resolved" value={c.resolvedAt ? "0" : "1"} />
                  <button className="btn btn-xs">{c.resolvedAt ? "Reopen" : "Resolve"}</button>
                </form>
              </li>
            ))}
            {!thread.length && <li className="st-empty">No discussion yet. Start it below.</li>}
          </ul>
          <form action={kitCommentAction} className="st-card stack" style={{ gap: 10 }}>
            {hidden}
            <label className="label" htmlFor="kit-comment">
              Add to the discussion
            </label>
            <textarea id="kit-comment" name="body" className="textarea" rows={3} required maxLength={4000} />
            <div>
              <SubmitButton className="btn btn-solid btn-sm">Post</SubmitButton>
            </div>
          </form>
        </section>
      )}
    </>
  );
}
