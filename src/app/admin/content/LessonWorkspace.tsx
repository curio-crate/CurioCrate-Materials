import { LessonBlocks } from "@/components/content/LessonBlocks";
import { Icon } from "@/components/ui/Icon";
import { SubmitButton } from "@/components/ui/SubmitButton";
import type { ContentItem } from "@/lib/content";
import { bodyToText } from "@/lib/cms";
import { NGSS_HS, standardOf, standardUrl } from "@/lib/ngss-hs";
import { allowedMoves, asLessonState, MOVE_LABEL, SECTIONS, STATE_LABEL } from "@/lib/review-shared";
import type { StudioRole } from "@/lib/auth/roles";
import { Avatar } from "../Avatar";
import { ConfirmSubmit } from "../Confirm";
import { LocalTime } from "../LocalTime";
import {
  addLessonLinkAction,
  lessonCommentAction,
  moveLessonAction,
  removeLessonLinkAction,
  resolveLessonCommentAction,
  saveSectionsAction,
  saveStandardsAction,
} from "./review-actions";
import { StandardsPicker } from "./StandardsPicker";

type Comment = { id: string; anchor: string | null; body: string; resolvedAt: Date | null; createdAt: Date; author: { id: string; name: string; avatarKey: string | null } };
type History = { r: { id: string; fromState: string; toState: string; note: string; createdAt: Date }; name: string | null };
type Link = { l: { id: string; kind: string; title: string; url: string | null; assetId: string | null }; asset: { kind: string } | null };

const ANCHORS: [string, string][] = [["general", "Whole lesson"], ...SECTIONS.map(([k, l]) => [k, l] as [string, string]), ["extra", "More text"]];

// The curriculum workspace under the lesson editor (Phase 4): review state and moves, structured sections with a
// preview built by the teacher site's own renderer, NGSS standards, comments anchored to sections, and linked files.
export function LessonWorkspace({
  item,
  role,
  adminId,
  submitterId,
  history,
  comments,
  links,
  picker,
}: {
  item: ContentItem;
  role: StudioRole;
  adminId: string;
  submitterId: string | null;
  history: History[];
  comments: Comment[];
  links: Link[];
  picker: { id: string; name: string; kind: string }[];
}) {
  const state = asLessonState(item.state);
  const self = submitterId === adminId;
  const moves = allowedMoves(state, role, self);
  const sections = item.sections ?? null;
  const values: Record<string, string> = sections ?? { extra: bodyToText(item.body) };
  const editable = role !== "viewer";
  const openBy = (a: string) => comments.filter((c) => (c.anchor ?? "general") === a && !c.resolvedAt).length;
  const hsSelected = item.ngss.filter((c) => !!standardOf(c));
  const otherCodes = item.ngss.filter((c) => !standardOf(c));
  const id = <input type="hidden" name="id" value={item.id} />;

  return (
    <div className="stack" style={{ gap: 28, marginTop: 32 }}>
      <section id="review" className="st-card stack" style={{ gap: 12 }} aria-labelledby="review-h">
        <div className="st-sectionHead" style={{ margin: 0 }}>
          <h2 id="review-h" className="st-h2">
            Review
          </h2>
          <span className={`st-pill ${state === "published" ? "st-pill-ok" : state === "review" ? "st-pill-warn" : ""}`}>{STATE_LABEL[state]}</span>
        </div>
        <p className="hint" style={{ margin: 0 }}>
          Draft → In review → Approved → Published. Only published lessons reach teachers and students. Heads and admins approve and publish; whoever sent a lesson for review can&apos;t approve it.
        </p>
        {moves.length > 0 ? (
          <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
            {moves.map((to) => (
              <form key={to} action={moveLessonAction} className="row" style={{ gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
                {id}
                <input type="hidden" name="to" value={to} />
                {to === "published" && (
                  <div className="field" style={{ margin: 0 }}>
                    <label className="label" htmlFor="pub-tier">
                      Who can open it
                    </label>
                    <select id="pub-tier" name="tier" className="select" defaultValue={item.requiredTier}>
                      <option value="free">Free (any teacher)</option>
                      <option value="kit_owner">Kit purchasers</option>
                      <option value="subscription">Subscribers</option>
                    </select>
                  </div>
                )}
                {(to === "review" || to === "draft") && <input name="note" className="input" placeholder={to === "review" ? "Note for reviewers (optional)" : "What should change? (optional)"} aria-label="Note" style={{ width: 260 }} />}
                {to === "draft" && state === "published" ? (
                  <ConfirmSubmit className="btn btn-sm" title="Unpublish this lesson?" message="Teachers and students lose it until it is published again." confirmLabel="Unpublish">
                    {MOVE_LABEL[`${state}>${to}`]}
                  </ConfirmSubmit>
                ) : (
                  <button className={`btn btn-sm ${to === "draft" ? "" : "btn-solid"}`}>{state === "review" && to === "draft" && self ? "Withdraw from review" : (MOVE_LABEL[`${state}>${to}`] ?? to)}</button>
                )}
              </form>
            ))}
          </div>
        ) : (
          <p className="hint" style={{ margin: 0 }}>
            {state === "review" ? "Waiting for a head or an admin to review it." : state === "approved" ? "Approved. A head or an admin publishes it." : "Only heads and admins change a published lesson's state."}
          </p>
        )}
        {!!history.length && (
          <details className="st-details">
            <summary>
              <Icon name="chevron" size={14} /> History ({history.length})
            </summary>
            <ul className="stack" style={{ gap: 4, listStyle: "none", padding: 0 }}>
              {history.map(({ r, name }) => (
                <li key={r.id} className="hint">
                  <LocalTime iso={r.createdAt.toISOString()} /> · {name ?? "Former member"}: {STATE_LABEL[asLessonState(r.fromState)]} → {STATE_LABEL[asLessonState(r.toState)]}
                  {r.note ? ` (“${r.note}”)` : ""}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section id="sections" aria-labelledby="sections-h">
        <div className="st-sectionHead">
          <h2 id="sections-h" className="st-h2">
            Lesson sections
          </h2>
          {!sections && <span className="hint">Saving here builds the lesson text from these sections.</span>}
        </div>
        <form action={saveSectionsAction} className="st-card stack" style={{ gap: 16 }}>
          {id}
          {SECTIONS.map(([key, label, help]) => (
            <div key={key} className="field">
              <label className="label" htmlFor={`sec-${key}`}>
                {label}
                {openBy(key) > 0 && (
                  <a className="st-pill st-pill-warn" href="#comments" style={{ marginLeft: 8 }}>
                    {openBy(key)} comment{openBy(key) === 1 ? "" : "s"}
                  </a>
                )}
              </label>
              <textarea id={`sec-${key}`} name={key} className="textarea" rows={key === "procedure" ? 7 : 4} defaultValue={values[key] ?? ""} placeholder={help} readOnly={!editable} />
            </div>
          ))}
          <div className="field">
            <label className="label" htmlFor="sec-extra">
              More text <span className="hint">(background, safety, explain prompts; the same shorthand as before)</span>
              {openBy("extra") > 0 && (
                <a className="st-pill st-pill-warn" href="#comments" style={{ marginLeft: 8 }}>
                  {openBy("extra")} comment{openBy("extra") === 1 ? "" : "s"}
                </a>
              )}
            </label>
            <textarea id="sec-extra" name="extra" className="textarea" rows={6} defaultValue={values.extra ?? ""} readOnly={!editable} />
            <p className="hint">
              <code className="code">## Heading</code> · <code className="code">1. Step</code> · <code className="code">- Bullet</code> · <code className="code">&gt; Safety: …</code> · <code className="code">? Explain prompt</code>
            </p>
          </div>
          {editable && (
            <div>
              <SubmitButton className="btn btn-solid">Save sections</SubmitButton>
            </div>
          )}
        </form>
        <details className="st-details" open={!!sections}>
          <summary>
            <Icon name="chevron" size={14} /> Preview as teachers see it
          </summary>
          <div className="st-card">{item.body.length ? <LessonBlocks blocks={item.body} /> : <p className="hint">Nothing written yet.</p>}</div>
        </details>
      </section>

      <section id="standards" aria-labelledby="std-h">
        <div className="st-sectionHead">
          <h2 id="std-h" className="st-h2">
            NGSS standards
          </h2>
          <a className="text-link" href="/admin/standards">
            All standards
          </a>
        </div>
        {!!item.ngss.length && (
          <p className="hint">
            Tagged:{" "}
            {item.ngss.map((c, i) => (
              <span key={c}>
                {i > 0 && ", "}
                <a className="link" href={standardUrl(c)} target="_blank" rel="noreferrer">
                  {c}
                </a>
              </span>
            ))}
          </p>
        )}
        {editable && (
          <form action={saveStandardsAction} className="st-card stack" style={{ gap: 12 }}>
            {id}
            <StandardsPicker selected={hsSelected} />
            <div className="field">
              <label className="label" htmlFor="std-other">
                Other codes <span className="hint">(middle school, SEP, CCC, comma separated)</span>
              </label>
              <input id="std-other" name="other" className="input" defaultValue={otherCodes.join(", ")} placeholder="MS-PS1-2, SEP-3" />
            </div>
            <div>
              <SubmitButton className="btn btn-solid btn-sm">Save standards</SubmitButton>
            </div>
            <p className="hint" style={{ margin: 0 }}>
              {NGSS_HS.length} high-school performance expectations are listed with short titles; each code links to its full statement on nextgenscience.org.
            </p>
          </form>
        )}
      </section>

      <section id="comments" aria-labelledby="comments-h">
        <div className="st-sectionHead">
          <h2 id="comments-h" className="st-h2">
            Review comments
          </h2>
          <span className="hint">{comments.filter((c) => !c.resolvedAt).length} open</span>
        </div>
        {ANCHORS.filter(([a]) => comments.some((c) => (c.anchor ?? "general") === a)).map(([a, label]) => (
          <div key={a} style={{ marginBottom: 14 }}>
            <h3 className="st-h">{label}</h3>
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {comments
                .filter((c) => (c.anchor ?? "general") === a)
                .map((c) => (
                  <li key={c.id} className="st-card" style={{ display: "flex", gap: 12, opacity: c.resolvedAt ? 0.6 : 1, marginBottom: 8, padding: 14 }}>
                    <Avatar person={c.author} size={26} />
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
                    <form action={resolveLessonCommentAction}>
                      {id}
                      <input type="hidden" name="commentId" value={c.id} />
                      <input type="hidden" name="resolved" value={c.resolvedAt ? "0" : "1"} />
                      <button className="btn btn-xs">{c.resolvedAt ? "Reopen" : "Resolve"}</button>
                    </form>
                  </li>
                ))}
            </ul>
          </div>
        ))}
        <form action={lessonCommentAction} className="st-card stack" style={{ gap: 10 }}>
          {id}
          <div className="st-fields">
            <div className="field">
              <label className="label" htmlFor="c-anchor">
                About
              </label>
              <select id="c-anchor" name="anchor" className="select" defaultValue="general">
                {ANCHORS.map(([a, l]) => (
                  <option key={a} value={a}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label className="label" htmlFor="c-body">
            Comment
          </label>
          <textarea id="c-body" name="body" className="textarea" rows={3} required maxLength={4000} />
          <div>
            <SubmitButton className="btn btn-sm btn-solid">Add comment</SubmitButton>
          </div>
        </form>
      </section>

      <section id="files" aria-labelledby="lfiles-h">
        <div className="st-sectionHead">
          <h2 id="lfiles-h" className="st-h2">
            Links and library assets
          </h2>
          <a className="text-link" href="/admin/assets">
            Asset library
          </a>
        </div>
        <ul style={{ listStyle: "none", padding: 0, margin: "0 0 12px" }} className="stack">
          {links.map(({ l, asset }) => (
            <li key={l.id} className="row" style={{ gap: 10 }}>
              <Icon name={l.kind === "asset" ? (asset?.kind === "video" ? "video" : "grid") : "folder"} size={16} />
              <a className="link" href={l.kind === "asset" ? `/api/admin/assets/${l.assetId}` : (l.url ?? "#")} target="_blank" rel="noreferrer">
                {l.title}
              </a>
              <span className="hint">{l.kind === "asset" ? "Asset" : l.kind === "drive" ? "Google Drive" : "Link"}</span>
              {editable && (
                <form action={removeLessonLinkAction}>
                  {id}
                  <input type="hidden" name="linkId" value={l.id} />
                  <button className="btn btn-xs">Remove</button>
                </form>
              )}
            </li>
          ))}
          {!links.length && <li className="hint">Nothing linked yet.</li>}
        </ul>
        {editable && (
          <div className="st-grid">
            <form action={addLessonLinkAction} className="st-card stack" style={{ gap: 8 }}>
              {id}
              <input name="url" className="input" required placeholder="Paste a Google Drive, Docs or Sheets link" aria-label="Link" />
              <input name="title" className="input" placeholder="Title (optional)" aria-label="Title" />
              <div>
                <button className="btn btn-sm btn-solid">Add Drive link</button>
              </div>
            </form>
            <form action={addLessonLinkAction} className="st-card stack" style={{ gap: 8 }}>
              {id}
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
                  Attach asset
                </button>
              </div>
            </form>
          </div>
        )}
      </section>
    </div>
  );
}
