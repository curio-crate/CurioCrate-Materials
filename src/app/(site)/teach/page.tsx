import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CopyCode } from "@/app/(site)/dashboard/CopyCode";
import { Icon } from "@/components/ui/Icon";
import { requireSchool } from "@/lib/auth/viewer";
import { MAX_STUDENTS_PER_CLASS } from "@/lib/class-limits";
import { classesFor } from "@/lib/classes";
import { pilotForOrg } from "@/lib/pilot";
import { checkinDue } from "@/lib/pilot-metrics";
import { RUN_LESSON, schoolStock } from "@/lib/school-orders";
import { operatorNoticeFor } from "@/lib/separation";
import { resultsGrid, teachableKits, unitFor, upNext, type LessonStatus } from "@/lib/teach";
import { LAST_CLASS_COOKIE, teacherV2 } from "@/lib/teacher-ui";
import { viewerAccess } from "@/lib/viewer-grants";
import { newClassAction, shareAction } from "./actions";
import { RememberClass } from "./RememberClass";
import { CurieOnPage } from "@/components/curie/CurieOnPage";
import styles from "./teach.module.css";

export const metadata: Metadata = { title: "Teach" };

const STATUS: Record<LessonStatus, { label: string; icon: string }> = {
  done: { label: "Taught", icon: "✓" },
  shared: { label: "Shared", icon: "●" },
  not_started: { label: "Not started", icon: "○" },
};

const CHIPS = ["Fit Luminol into my unit", "I only have 40 minutes", "Explain it for 6th grade", "What do I need to order?"];

/*
 * Teach: the whole teacher side on one Chromebook screen (docs/TEACHER_AUDIT.md). Class tabs and the class code on
 * top; Up next and the unit's lessons on the left; Ask Curie and the school's kits on the right. One primary button.
 */
export default async function TeachPage(props: PageProps<"/teach">) {
  const sp = await props.searchParams;
  const v = await requireSchool("/teach");
  if (!(await teacherV2(v))) redirect("/dashboard");
  const [access, mine, jar, pilot, due, notice] = await Promise.all([viewerAccess(), classesFor(v.teacher.id), cookies(), pilotForOrg(v.org.id), checkinDue(v.teacher.id), v.teacher.isOrgAdmin ? operatorNoticeFor(v.org.id) : null]);
  const list = [...mine].reverse(); // oldest first, like periods
  const wanted = typeof sp.class === "string" ? sp.class : jar.get(LAST_CLASS_COOKIE)?.value;
  const current = list.find((r) => r.c.id === wanted) ?? list[0] ?? null;

  const { owned, all } = await teachableKits(access.grants);
  const kitPick = (typeof sp.kit === "string" && all.find((k) => k.slug === sp.kit)) || owned[0] || all.find((k) => k.slug === "luminol") || all[0];
  const unit = kitPick ? await unitFor({ id: kitPick.id, slug: kitPick.slug, name: kitPick.name }, current?.c.id ?? null, access.grants) : null;
  const next = unit ? upNext(unit) : null;
  const stock = kitPick ? await schoolStock(v.org.id, kitPick.slug) : null;
  const grid = sp.results && current && unit ? await resultsGrid(current.c.id, unit) : null;
  const err = typeof sp.err === "string" ? sp.err : null;
  const ok = typeof sp.ok === "string" ? sp.ok : null;

  const banner = notice ? (
    <Link href="/teach/school#operator" className={styles.banner}>
      {notice.legalName} now runs this service. Review and answer for your school →
    </Link>
  ) : due ? (
    <Link href="/teach/school#checkin" className={styles.banner}>
      Quick check-in about your Luminol lab: 4 questions, 1 minute →
    </Link>
  ) : null;

  // Empty state: no class yet. One card, one job.
  if (!current)
    return (
      <div className={styles.wrap}>
        {err && <p className="alert alert-danger">{err}</p>}
        <section className={styles.empty}>
          {pilot && <p className={styles.pilotLine}>{v.org.name} has {pilot.school.freeUnits + pilot.school.paidOrdered} Luminol kits with the pilot.</p>}
          <h1 className="h2">Create your first class</h1>
          <p className="muted">Name it the way you say it. Students join with the code it gets.</p>
          <form action={newClassAction} className={styles.newClass}>
            <label className="sr-only" htmlFor="class-name">
              Class name
            </label>
            <input id="class-name" name="name" className="input" placeholder="Period 1" required maxLength={60} autoFocus />
            <button className="btn btn-solid" type="submit">
              Create class
            </button>
          </form>
        </section>
      </div>
    );

  const c = current.c;
  const classHref = (id: string) => `/teach?class=${id}${kitPick && owned.length > 1 ? `&kit=${kitPick.slug}` : ""}`;
  const runSlug = kitPick ? RUN_LESSON[kitPick.slug] : undefined;
  const lessonHref = (slug: string, tab?: string) => `/lessons/${slug}?class=${c.id}${tab ? `&tab=${tab}` : ""}`;

  return (
    <div className={styles.wrap}>
      <RememberClass id={c.id} />
      <CurieOnPage />
      {banner}
      {err && <p className="alert alert-danger">{err}</p>}
      {ok && <p className="alert alert-success">{ok}</p>}

      <div className={styles.classBar}>
        <nav aria-label="Classes" className={styles.tabs}>
          {list.map((r) => (
            <Link key={r.c.id} href={classHref(r.c.id)} className={styles.tab} aria-current={r.c.id === c.id ? "page" : undefined} prefetch>
              {r.c.name}
            </Link>
          ))}
          <details className={styles.addClass} key={`add-${c.id}`}>
            <summary className={styles.tab}>+ Class</summary>
            <form action={newClassAction} className={styles.addForm}>
              <label className="sr-only" htmlFor="new-class">
                New class name
              </label>
              <input id="new-class" name="name" className="input" placeholder="Period 5" required maxLength={60} />
              <button className="btn btn-sm" type="submit">
                Add
              </button>
            </form>
          </details>
        </nav>
        <div className={styles.code}>
          <span className={styles.codeLabel}>Class code</span>
          <CopyCode code={c.classCode} />
          <span className={styles.joined}>
            {current.students} of {MAX_STUDENTS_PER_CLASS} joined
          </span>
          <details className={styles.more}>
            <summary aria-label={`More for ${c.name}`}>⋯</summary>
            <ul>
              <li>
                <Link href={`/classes/${c.id}/share`}>Show code on the board</Link>
              </li>
              <li>
                <Link href={`/classes/${c.id}?tab=students`}>Students</Link>
              </li>
              <li>
                <Link href={`/classes/${c.id}?tab=settings`}>Class settings</Link>
              </li>
            </ul>
          </details>
        </div>
      </div>

      <div className={styles.grid}>
        <div className={styles.left}>
          {next && unit ? (
            <section className={styles.next} aria-labelledby="next-title">
              <p className={styles.eyebrow}>Up next for {c.name}</p>
              <h1 id="next-title" className={styles.nextTitle}>
                {next.title}
                {next.minutes ? <span className={styles.mins}>{next.minutes} min</span> : null}
              </h1>
              <p className={styles.nextMeta}>
                {next.locked ? (
                  <>
                    Your school doesn&apos;t have this kit yet. <Link href="/redeem">Add a kit</Link> or <Link href="/orders">order it</Link>.
                  </>
                ) : next.slug === runSlug && stock ? (
                  stock.runsLeft >= current.students ? (
                    `Kit ready · enough for ${stock.runsLeft} students`
                  ) : (
                    <>
                      Not enough left for this class ({stock.runsLeft} of {Math.max(current.students, 1)}). <Link href={lessonHref(next.slug, "prep")}>Add refills</Link>
                    </>
                  )
                ) : next.scheduledFor ? (
                  `Planned for ${new Date(next.scheduledFor + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}`
                ) : (
                  STATUS[next.status].label
                )}
              </p>
              <div className={styles.nextActions}>
                <Link href={lessonHref(next.slug)} className="btn btn-solid">
                  Teach it
                </Link>
                {!next.locked &&
                  (next.status === "not_started" ? (
                    <form action={shareAction}>
                      <input type="hidden" name="class" value={c.id} />
                      <input type="hidden" name="lesson" value={next.id} />
                      <input type="hidden" name="on" value="1" />
                      <button className={styles.quiet} type="submit">
                        Share with class
                      </button>
                    </form>
                  ) : (
                    <span className={styles.quietText}>Shared with class</span>
                  ))}
                <Link href={lessonHref(next.slug, "prep")} className={styles.quiet}>
                  Prep
                </Link>
              </div>
            </section>
          ) : unit ? (
            <section className={styles.next}>
              <p className={styles.eyebrow}>{c.name}</p>
              <h1 className={styles.nextTitle}>You&apos;ve taught the whole unit.</h1>
              <p className={styles.nextMeta}>
                <Link href="?results=1">See results</Link>
              </p>
            </section>
          ) : null}

          {unit && (
            <section className={styles.unit} aria-labelledby="unit-title">
              <div className={styles.unitHead}>
                <h2 id="unit-title" className={styles.unitTitle}>
                  {unit.kit.name.replace(/ Kit$/, "")}
                </h2>
                {owned.length > 1 && (
                  <nav aria-label="Units" className={styles.unitPick}>
                    {owned.map((k) => (
                      <Link key={k.id} href={`/teach?class=${c.id}&kit=${k.slug}`} aria-current={k.id === unit.kit.id ? "page" : undefined}>
                        {k.name.replace(/ Kit$/, "")}
                      </Link>
                    ))}
                  </nav>
                )}
                <Link href={`/teach?class=${c.id}&results=1${kitPick ? `&kit=${kitPick.slug}` : ""}`} className={styles.quiet} scroll={false}>
                  See results →
                </Link>
              </div>
              <ol className={styles.lessons}>
                {unit.lessons.map((l) => (
                  <li key={l.id} className={styles.lesson} data-status={l.status} data-next={l.id === next?.id || undefined}>
                    <span className={styles.mark} aria-hidden="true">
                      {l.locked ? <Icon name="lock" size={13} /> : STATUS[l.status].icon}
                    </span>
                    <Link href={lessonHref(l.slug)} className={styles.lessonTitle}>
                      {l.title}
                    </Link>
                    <span className="sr-only">{l.locked ? "Locked" : STATUS[l.status].label}</span>
                    <span className={styles.mins}>{l.minutes ? `${l.minutes}m` : ""}</span>
                    <span className={styles.rowAction}>
                      {!l.locked && l.status !== "done" && (
                        <form action={shareAction}>
                          <input type="hidden" name="class" value={c.id} />
                          <input type="hidden" name="lesson" value={l.id} />
                          <input type="hidden" name="on" value={l.status === "shared" ? "0" : "1"} />
                          <button type="submit" className={styles.quiet} aria-label={`${l.status === "shared" ? "Unshare" : "Share"} ${l.title}`}>
                            {l.status === "shared" ? "Unshare" : "Share"}
                          </button>
                        </form>
                      )}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>

        <aside className={styles.right}>
          <section className={styles.curie} aria-labelledby="curie-title">
            <h2 id="curie-title" className={styles.sideTitle}>
              Ask Curie
            </h2>
            <form action="/curie" method="get" className={styles.ask}>
              <input type="hidden" name="class" value={c.id} />
              <label className="sr-only" htmlFor="ask">
                Ask Curie
              </label>
              <input id="ask" name="q" className="input" placeholder="I only have 40 minutes…" autoComplete="off" />
            </form>
            <ul className={styles.chips}>
              {CHIPS.map((q) => (
                <li key={q}>
                  <Link href={`/curie?class=${c.id}&q=${encodeURIComponent(q)}`}>{q}</Link>
                </li>
              ))}
            </ul>
          </section>
          {stock && kitPick && (
            <section className={styles.kits} aria-labelledby="kits-title">
              <h2 id="kits-title" className={styles.sideTitle}>
                School kits
              </h2>
              {stock.boxes || stock.refills ? (
                <>
                  <p>
                    {kitPick.name.replace(/ Kit$/, "")}: {stock.boxes} {stock.boxes === 1 ? "box" : "boxes"}
                    {stock.refills ? ` · ${stock.refills} refills` : ""}
                  </p>
                  <p className="muted">
                    Enough for {stock.runsLeft} more {stock.runsLeft === 1 ? "student" : "students"}
                  </p>
                </>
              ) : (
                <p className="muted">No {kitPick.name.replace(/ Kit$/, "")} kits at your school yet.</p>
              )}
              <Link href="/orders" className={styles.quiet}>
                Order
              </Link>
            </section>
          )}
        </aside>
      </div>

      {grid && (
        <div className={styles.drawerBack}>
          <section className={styles.drawer} role="dialog" aria-modal="true" aria-labelledby="results-title">
            <div className={styles.drawerHead}>
              <h2 id="results-title" className="h3">
                Results · {c.name}
              </h2>
              <span className={styles.drawerTools}>
                <a href={`/api/teach/results?class=${c.id}${kitPick ? `&kit=${kitPick.slug}` : ""}`} className={styles.quiet}>
                  Download CSV
                </a>
                <Link href={classHref(c.id)} className="btn btn-sm" scroll={false}>
                  Close
                </Link>
              </span>
            </div>
            <div className={styles.gridWrap}>
                <table className={styles.results}>
                  <caption className="sr-only">Who finished each lesson</caption>
                  <thead>
                    <tr>
                      <th scope="col">Student</th>
                      {grid.lessons.map((l) => (
                        <th key={l.id} scope="col" title={l.title}>
                          {l.section ?? l.title}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {!grid.students.length && (
                      <tr>
                        <td colSpan={grid.lessons.length + 1} className="muted">
                          No students yet. Share the class code {c.classCode} and they&apos;ll show up here.
                        </td>
                      </tr>
                    )}
                    {grid.students.map((st, i) => (
                      <tr key={st.id}>
                        <th scope="row">{st.displayName || st.nickname}</th>
                        {grid.cells[i].map((cell, j) => (
                          <td key={j} data-cell={cell}>
                            {cell === "done" ? "Done" : cell === "started" ? "Started" : "—"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th scope="row">Finished</th>
                      {grid.counts.map((n) => (
                        <td key={n.lesson}>
                          {n.done} of {n.students}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                </table>
              </div>
          </section>
        </div>
      )}
    </div>
  );
}
