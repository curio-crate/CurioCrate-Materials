import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { can } from "@/lib/auth/roles";
import { requireAdmin } from "@/lib/auth/viewer";
import { KIT_KIND, asKitKind } from "@/lib/kit-parts";
import { pipelineBoard } from "@/lib/pipeline";
import { isFinalGate } from "@/lib/pipeline-shared";
import { Avatar } from "../Avatar";
import { Notice } from "../Notice";
import { StudioHead } from "../StudioHead";

export const metadata = { title: "Kit pipeline" };

// The kit development pipeline board (Phase 3): every kit once, in its stage, with the stage owner, due date and
// whether the gate out of the stage is approved. Moving and approving happen on the kit's record.
export default async function PipelinePage(props: PageProps<"/admin/pipeline">) {
  const actor = await requireAdmin();
  const sp = await props.searchParams;
  const cols = await pipelineBoard();
  const today = new Date().toISOString().slice(0, 10);
  const total = cols.reduce((n, c) => n + c.cards.length, 0);
  return (
    <>
      <Notice sp={sp} />
      <StudioHead title="Kit pipeline" sub={`${total} kit${total === 1 ? "" : "s"} from idea to launch. Each gate needs an approval from a head or an admin; the final gate into Launched needs an Admin.`}>
        {can(actor.role, "kits") && (
          <Link href="/admin/kits/new" className="btn btn-solid">
            <Icon name="plus" size={16} /> New kit
          </Link>
        )}
      </StudioHead>
      <div className="st-board" role="list" aria-label="Pipeline stages">
        {cols.map((c) => (
          <section key={c.stage} className="st-boardCol" role="listitem" aria-labelledby={`col-${c.stage}`}>
            <div className="st-boardHead">
              <span id={`col-${c.stage}`}>{c.label}</span>
              <span className="st-tabCount">{c.cards.length}</span>
            </div>
            {c.cards.map(({ kit, owner, due, approved, openTasks, stage }) => (
              <Link key={kit.id} href={`/admin/kits/${kit.id}`} className="st-boardCard">
                <span className="st-rowTitle">{kit.name}</span>
                <span className="st-rowMeta">
                  {KIT_KIND[asKitKind(kit.kind)].label} · {kit.code}
                </span>
                <span className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                  {stage !== "launched" && <span className={`st-pill ${approved ? "st-pill-ok" : "st-pill-muted"}`}>{approved ? "Gate approved" : isFinalGate(stage) ? "Needs Admin" : "Needs approval"}</span>}
                  {due && <span className={`st-pill ${due < today && stage !== "launched" ? "st-pill-bad" : ""}`}>Due {due}</span>}
                  {openTasks > 0 && <span className="st-pill st-pill-muted">{openTasks} to-do{openTasks === 1 ? "" : "s"}</span>}
                </span>
                {owner && (
                  <span className="row hint" style={{ gap: 6 }}>
                    <Avatar person={owner} size={18} /> {owner.name}
                  </span>
                )}
              </Link>
            ))}
            {!c.cards.length && <p className="hint" style={{ padding: "4px 6px", margin: 0 }}>No kits</p>}
          </section>
        ))}
      </div>
    </>
  );
}
