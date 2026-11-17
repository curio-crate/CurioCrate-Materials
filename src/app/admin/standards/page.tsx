import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { requireAdmin } from "@/lib/auth/viewer";
import { studioLessons } from "@/lib/cms";
import { NGSS_DOMAIN_LABEL, searchStandards, standardUrl, type Standard } from "@/lib/ngss-hs";
import { STATE_LABEL, asLessonState } from "@/lib/review-shared";
import { StudioHead } from "../StudioHead";

export const metadata = { title: "Standards" };

// NGSS high-school standards (Phase 4): search and filter, with the lessons tagged with each one, and the standards
// nothing covers yet.
export default async function StandardsPage(props: PageProps<"/admin/standards">) {
  await requireAdmin("lessons");
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const domain = typeof sp.domain === "string" && sp.domain in NGSS_DOMAIN_LABEL ? (sp.domain as Standard["domain"]) : null;
  const gaps = sp.gaps === "1";
  const { lessons } = await studioLessons();
  const byCode = new Map<string, typeof lessons>();
  for (const l of lessons) for (const c of l.ngss) byCode.set(c.toUpperCase(), [...(byCode.get(c.toUpperCase()) ?? []), l]);
  const list = searchStandards(q, domain).filter((s) => !gaps || !byCode.has(s.code));
  const href = (p: Record<string, string | null>) => {
    const u = new URLSearchParams();
    const m = { q: q || null, domain, gaps: gaps ? "1" : null, ...p };
    for (const [k, v] of Object.entries(m)) if (v) u.set(k, v);
    return `/admin/standards${u.size ? `?${u}` : ""}`;
  };
  const covered = searchStandards("", domain).filter((s) => byCode.has(s.code)).length;
  return (
    <>
      <StudioHead title="Standards" sub={`NGSS high school. ${covered} of ${searchStandards("", domain).length} ${domain ? NGSS_DOMAIN_LABEL[domain].toLowerCase() : ""} standards have at least one lesson. Tag lessons from their editor.`} />
      <div className="st-toolbar">
        <nav className="st-chips" aria-label="Discipline">
          <Link className="st-chip" href={href({ domain: null })} aria-current={!domain ? "page" : undefined}>
            All
          </Link>
          {(Object.keys(NGSS_DOMAIN_LABEL) as Standard["domain"][]).map((d) => (
            <Link key={d} className="st-chip" href={href({ domain: d })} aria-current={domain === d ? "page" : undefined}>
              {NGSS_DOMAIN_LABEL[d]}
            </Link>
          ))}
          <Link className="st-chip" href={href({ gaps: gaps ? null : "1" })} aria-current={gaps ? "page" : undefined}>
            Not covered yet
          </Link>
        </nav>
        <form className="st-search" action="/admin/standards">
          <Icon name="search" size={15} />
          {domain && <input type="hidden" name="domain" value={domain} />}
          {gaps && <input type="hidden" name="gaps" value="1" />}
          <label className="sr-only" htmlFor="std-search">
            Search standards
          </label>
          <input id="std-search" name="q" className="input" placeholder="Code, topic or words" defaultValue={q} />
        </form>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Standard</th>
              <th scope="col">Lessons</th>
            </tr>
          </thead>
          <tbody>
            {list.map((s) => {
              const ls = byCode.get(s.code) ?? [];
              return (
                <tr key={s.code}>
                  <td style={{ maxWidth: 520 }}>
                    <a className="link" href={standardUrl(s.code)} target="_blank" rel="noreferrer">
                      <strong>{s.code}</strong>
                    </a>{" "}
                    <span className="hint">· {s.topic}</span>
                    <br />
                    {s.title}
                  </td>
                  <td>
                    {ls.length ? (
                      <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                        {ls.map((l) => (
                          <li key={l.id}>
                            <Link className="link" href={`/admin/content/${l.id}`}>
                              {l.title}
                            </Link>{" "}
                            {l.state !== "published" && <span className="hint">({STATE_LABEL[asLessonState(l.state)]})</span>}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="hint">None yet</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {!list.length && (
              <tr>
                <td colSpan={2} className="st-empty">
                  No standards match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
