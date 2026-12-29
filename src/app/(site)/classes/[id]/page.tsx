import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AssignSwitch } from "@/components/ui/AssignSwitch";
import { CodeDisplay, CopyButton } from "@/components/ui/CodeDisplay";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { EmptyState, Flash, StatusPill } from "@/components/ui/Feedback";
import { Icon } from "@/components/ui/Icon";
import { QrCode } from "@/components/ui/QrCode";
import { Tabs } from "@/components/ui/Tabs";
import { requireSchool } from "@/lib/auth/viewer";
import { MAX_STUDENTS_PER_CLASS } from "@/lib/class-limits";
import { assignments, classProgress, classResults, classRoster, classUsesNames, ownedClass, studentLabel } from "@/lib/classes";
import { contentHref, isShipped, listAllContent, listKits, TYPE_LABEL } from "@/lib/content";
import { classConversations, usageToday } from "@/lib/curie";
import { env } from "@/lib/env";
import { features } from "@/lib/features";
import { labTitles } from "@/lib/lab-studio/publications";
import { CURIE_RETENTION_DAYS } from "@/lib/legal";
import { viewerAccess } from "@/lib/viewer-grants";
import { assignAction, curieAction, deleteClassAction, namesModeAction, newCodeAction, pauseJoinAction, removeStudentAction, renameClassAction } from "../actions";
import styles from "../classes.module.css";
import { CurieForTeachers } from "@/components/curie/CurieForTeachers";

export const metadata: Metadata = { title: "Class" };

const day = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
const TABS = ["lessons", "students", "results", "settings"] as const;
type TabId = (typeof TABS)[number];

/** One class, in four tabs. Each tab has its own address (?tab=…), so links, reloads and the back button all work. */
export default async function ClassPage(props: PageProps<"/classes/[id]">) {
  const { id } = await props.params;
  const sp = await props.searchParams;
  const v = await requireSchool(`/classes/${id}`);
  const c = await ownedClass(id, v.teacher.id);
  if (!c) notFound();
  const tab: TabId = TABS.includes(sp.tab as TabId) ? (sp.tab as TabId) : "lessons";
  const [assigned, roster] = await Promise.all([assignments(c.id), classRoster(c.id)]);
  const base = `/classes/${c.id}`;
  const full = roster.length >= MAX_STUDENTS_PER_CLASS;
  const joinUrl = `${env.appUrl()}/join/${c.classCode}`;
  const joinHost = env.appUrl().replace(/^https?:\/\//, "");
  const label = (st: { nickname: string; displayName?: string | null }) => studentLabel(st, c);

  return (
    <div className="container-wide">
      <CurieForTeachers />
      <Link href="/classes" className={styles.back}>
        <Icon name="back" size={15} /> All classes
      </Link>
      <header className={styles.classHead}>
        <div>
          <p className="eyebrow">Class</p>
          <h1 className="h1">{c.name}</h1>
          <p className={styles.classFacts}>
            <span>
              <strong>{roster.length}</strong> of {MAX_STUDENTS_PER_CLASS} students
            </span>
            <span>
              <strong>{assigned.length}</strong> switched on
            </span>
            {c.joinPaused && <span className="badge badge-danger">Joining paused</span>}
          </p>
        </div>
        <div className={styles.classShare}>
          <span className={styles.tileLabel}>Class code</span>
          <CodeDisplay code={c.classCode} size="lg" />
          <Link href={`${base}/share`} className={`btn ${tab === "students" ? "" : "btn-solid"}`}>
            <Icon name="share" size={16} /> Show on the board
          </Link>
        </div>
      </header>
      <Flash ok={sp.ok} err={sp.err} />

      <Tabs
        label="Class sections"
        base={base}
        current={tab}
        tabs={[
          { id: "lessons", label: "Lessons", count: assigned.length },
          { id: "students", label: "Students", count: roster.length },
          { id: "results", label: "Results" },
          { id: "settings", label: "Settings" },
        ]}
      />

      {tab === "lessons" && <LessonsTab classId={c.id} assignedIds={new Set(assigned.map((a) => a.item.id))} hasStudents={roster.length > 0} base={base} />}

      {tab === "students" && (
        <div className={styles.twoCol}>
          <section aria-labelledby="roster-h">
            <div className={styles.sectionHead}>
              <h2 id="roster-h" className="h2">
                Students
              </h2>
              <p>{classUsesNames(c) ? "Students type a first name and last initial when they join." : "Each device that joins gets a nickname, so no names are collected."} Removing a student frees the seat and deletes their work.</p>
            </div>
            {full && (
              <p className="alert alert-warning" role="status">
                This class is full. Remove a student to free a seat.
              </p>
            )}
            {roster.length ? (
              <ul className={styles.roster}>
                {roster.map((st) => (
                  <li key={st.id} className={styles.student}>
                    <span>
                      <strong>{label(st)}</strong>
                      <span>Joined {day(st.joinedAt)}</span>
                    </span>
                    <form action={removeStudentAction}>
                      <input type="hidden" name="classId" value={c.id} />
                      <input type="hidden" name="studentId" value={st.id} />
                      <ConfirmButton className={styles.iconBtn} ariaLabel={`Remove ${label(st)}`} title={`Remove ${label(st)}?`} text="Their seat opens up and their progress and lab results are deleted. They can join again with the class code." confirmLabel="Remove student">
                        <Icon name="x" size={15} />
                      </ConfirmButton>
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No students yet.">Show the code on the board, or share the link. Each student who joins appears here.</EmptyState>
            )}
          </section>

          <aside className={`card ${styles.sharePanel}`} aria-labelledby="share-h">
            <h2 id="share-h" className="h3">
              Share this class
            </h2>
            <ol className={styles.shareSteps}>
              <li>
                Students go to <strong>{joinHost}/join</strong>
              </li>
              <li>
                They type <strong className="mono">{c.classCode}</strong>
              </li>
            </ol>
            <Link href={`${base}/share`} className="btn btn-solid btn-block">
              <Icon name="share" size={16} /> Show on the board
            </Link>
            <div className={styles.shareQr}>
              <QrCode value={joinUrl} size={132} label={`QR code that opens the join page for ${c.name}`} />
              <div>
                <p className="hint">Or let them scan this, or send the link. Both fill the code in.</p>
                <CopyButton value={joinUrl} label="Copy join link" />
              </div>
            </div>
            <Link href={`${base}/share?print=1`} className="text-link">
              <Icon name="print" size={15} /> Print a handout
            </Link>
          </aside>
        </div>
      )}

      {tab === "results" && <ResultsTab classId={c.id} c={c} roster={roster} assigned={assigned.map((a) => a.item)} hideNames={sp.names === "hide"} base={base} />}

      {tab === "settings" && <SettingsTab c={c} />}
    </div>
  );
}

async function LessonsTab({ classId, assignedIds, hasStudents, base }: { classId: string; assignedIds: Set<string>; hasStudents: boolean; base: string }) {
  const [all, kits, access] = await Promise.all([listAllContent(), listKits(), viewerAccess()]);
  const assignable = all.filter((i) => !i.parentId && i.type !== "training" && isShipped(i) && access.state(i) === "open");
  const groups = [
    ...kits.map((k) => ({ kit: { id: k.id, name: k.name, accent: k.accent as string | undefined }, items: assignable.filter((i) => i.kitId === k.id) })),
    // Published Playground labs that don't belong to a kit
    { kit: { id: "labs", name: "Labs without a kit", accent: undefined }, items: assignable.filter((i) => !i.kitId && i.type === "lab") },
  ].filter((g) => g.items.length);
  return (
    <section aria-labelledby="assign-h">
      <div className={styles.sectionHead}>
        <h2 id="assign-h" className="h2">
          What this class can open
        </h2>
        <p>Switch a lesson on and students see it straight away. Changes save as you go.</p>
      </div>
      {!!assignedIds.size && !hasStudents && (
        <p className="alert" role="status">
          Lessons are on, but nobody has joined yet.{" "}
          <Link href={`${base}?tab=students`} className="link">
            Share the class code
          </Link>
        </p>
      )}
      {groups.map(({ kit, items }) => (
        <div key={kit.id} className={styles.kitGroup} data-cap={kit.accent}>
          <h3>
            <span className="sx-dot" aria-hidden="true" />
            {kit.name}
            <small>
              {items.filter((i) => assignedIds.has(i.id)).length} of {items.length} on
            </small>
          </h3>
          <ul className={styles.assignList}>
            {items.map((i) => (
              <li key={i.id} className={styles.assignRow}>
                <span className={styles.assignIcon} aria-hidden="true">
                  <Icon name={i.type} size={16} />
                </span>
                <span className={styles.assignTitle}>
                  <Link href={contentHref(i)}>{i.title}</Link>
                  <span>
                    <span>{TYPE_LABEL[i.type]}</span>
                    {i.minutes ? <span>{i.minutes} min</span> : null}
                    {i.ngss.slice(0, 2).map((n) => (
                      <span key={n} className="sx-ngss">
                        {n}
                      </span>
                    ))}
                  </span>
                </span>
                <AssignSwitch classId={classId} contentId={i.id} slug={i.slug} title={i.title} initial={assignedIds.has(i.id)} action={assignAction} />
              </li>
            ))}
          </ul>
        </div>
      ))}
      {!groups.length && (
        <EmptyState
          title="Nothing to switch on yet."
          action={
            <Link href="/redeem" className="btn btn-sm btn-solid">
              <Icon name="key" size={15} /> Activate a kit
            </Link>
          }
        >
          Lessons appear here once a kit is on your account. The code is inside the kit box.
        </EmptyState>
      )}
    </section>
  );
}

type Roster = Awaited<ReturnType<typeof classRoster>>;
type ClassRow = NonNullable<Awaited<ReturnType<typeof ownedClass>>>;

async function ResultsTab({ classId, c, roster, assigned, hideNames, base }: { classId: string; c: ClassRow; roster: Roster; assigned: Awaited<ReturnType<typeof assignments>>[number]["item"][]; hideNames: boolean; base: string }) {
  const [progress, runs, convo] = await Promise.all([classProgress(classId), classResults(classId), features.curie ? classConversations(classId) : []]);
  const titles = await labTitles([...new Set(runs.map((r) => r.run.labSlug))]);
  const name = (st: { id: string; nickname: string; displayName?: string | null }) => (hideNames ? `Student ${roster.findIndex((r) => r.id === st.id) + 1}` : studentLabel(st, c));
  const doneCount = (contentId: string) => roster.filter((st) => progress.get(st.id)?.get(contentId)?.state === "done").length;

  if (!assigned.length)
    return (
      <EmptyState
        title="Nothing is switched on for this class yet."
        action={
          <Link href={base} className="btn btn-sm btn-solid">
            Choose lessons
          </Link>
        }
      >
        Once you switch on a lesson, each student&apos;s progress shows up here.
      </EmptyState>
    );
  if (!roster.length)
    return (
      <EmptyState
        title="No students have joined yet."
        action={
          <Link href={`${base}?tab=students`} className="btn btn-sm btn-solid">
            Share the class code
          </Link>
        }
      >
        Results appear here as soon as students join and open a lesson.
      </EmptyState>
    );

  return (
    <>
      <section aria-labelledby="grid-h">
        <div className={styles.sectionHead}>
          <h2 id="grid-h" className="h2">
            Progress
          </h2>
          <p>One row per student, one column for each lesson that&apos;s switched on.</p>
        </div>
        <div className={styles.resultActions}>
          <Link href={`${base}?tab=results${hideNames ? "" : "&names=hide"}`} className="btn btn-sm" scroll={false}>
            {hideNames ? "Show names" : "Hide names"}
          </Link>
          <a href={`${base}/results.csv`} className="btn btn-sm" download>
            <Icon name="download" size={15} /> Download (CSV)
          </a>
        </div>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Student progress, scrolls sideways">
          <table className={`table ${styles.grid}`} data-testid="results-grid">
            <thead>
              <tr>
                <th scope="col">Student</th>
                {assigned.map((i) => (
                  <th scope="col" key={i.id}>
                    <Link href={contentHref(i)}>{i.title}</Link>
                    <small>
                      {doneCount(i.id)} of {roster.length} done
                    </small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {roster.map((st) => (
                <tr key={st.id}>
                  <th scope="row">{name(st)}</th>
                  {assigned.map((i) => (
                    <td key={i.id}>
                      <StatusPill state={progress.get(st.id)?.get(i.id)?.state ?? "todo"} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="res-h">
        <div className={styles.sectionHead}>
          <h2 id="res-h" className="h2">
            Lab results
          </h2>
          <p>What each student recorded in the online labs, newest first.</p>
        </div>
        {runs.length ? (
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Lab results, scrolls sideways">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col">Lab</th>
                  <th scope="col">What they recorded</th>
                  <th scope="col">When</th>
                </tr>
              </thead>
              <tbody>
                {runs.map(({ run, nickname, displayName, studentId }) => (
                  <tr key={run.id}>
                    <th scope="row">{nickname && studentId ? name({ id: studentId, nickname, displayName }) : "You (teacher)"}</th>
                    <td>{titles.get(run.labSlug) ?? run.labSlug}</td>
                    <td>
                      <dl className={styles.runData}>
                        {Object.entries(run.data).map(([k, val]) => (
                          <div key={k}>
                            <dt>{k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ")}</dt>
                            <dd>{Array.isArray(val) ? val.join(", ") : String(val)}</dd>
                          </div>
                        ))}
                      </dl>
                    </td>
                    <td>{run.createdAt.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No lab results yet.">When a student finishes an online lab, what they recorded appears here.</EmptyState>
        )}
      </section>

      {features.curie && (c.curieEnabled || convo.length > 0) && (
        <section className={styles.section} aria-labelledby="chat-h">
          <div className={styles.sectionHead}>
            <h2 id="chat-h" className="h2">
              Curie.AI chats
            </h2>
            <p>Every message your students sent and every reply. Deleted automatically after {CURIE_RETENTION_DAYS} days.</p>
          </div>
          {convo.length ? (
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Curie.AI chats, scrolls sideways">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Student</th>
                    <th scope="col">From</th>
                    <th scope="col">Message</th>
                    <th scope="col">Note</th>
                  </tr>
                </thead>
                <tbody>
                  {convo.map((m) => (
                    <tr key={m.id}>
                      <td>{m.nickname ?? "—"}</td>
                      <td>{m.role === "user" ? "Student" : "Curie"}</td>
                      <td>{m.content}</td>
                      <td className="hint">{m.flagged ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No chats yet.">Students can ask Curie for hints from any lesson you&apos;ve switched on.</EmptyState>
          )}
        </section>
      )}
    </>
  );
}

async function SettingsTab({ c }: { c: ClassRow }) {
  const used = features.curie ? await usageToday(c.id) : 0;
  return (
    <div className={styles.settings}>
      <form action={renameClassAction} className={`card ${styles.tile}`}>
        <input type="hidden" name="classId" value={c.id} />
        <h2 className="h4">Class name</h2>
        <div className={styles.tileRow}>
          <div className="field" style={{ flex: "1 1 260px" }}>
            <label className="label" htmlFor="rename">
              Name
            </label>
            <input id="rename" name="name" className="input" defaultValue={c.name} required maxLength={60} />
          </div>
          <button className="btn" style={{ alignSelf: "flex-end" }}>
            Save name
          </button>
        </div>
      </form>

      <section className={`card ${styles.tile}`} aria-labelledby="join-h">
        <h2 id="join-h" className="h4">
          Joining
        </h2>
        <div className={styles.settingRow}>
          <div>
            <strong>{c.joinPaused ? "Joining is paused" : "Students can join"}</strong>
            <p className="hint">{c.joinPaused ? "The code and link don't let anyone new in. Students already in the class can keep working." : "Anyone with the code or link can join. Pause it once your class is in."}</p>
          </div>
          <form action={pauseJoinAction}>
            <input type="hidden" name="classId" value={c.id} />
            <input type="hidden" name="paused" value={c.joinPaused ? "0" : "1"} />
            <button className="btn">{c.joinPaused ? "Open joining" : "Pause joining"}</button>
          </form>
        </div>
        <div className={styles.settingRow}>
          <div>
            <strong>Class code: {c.classCode}</strong>
            <p className="hint">If the code got out, make a new one. Students already in the class stay in it.</p>
          </div>
          <form action={newCodeAction}>
            <input type="hidden" name="classId" value={c.id} />
            <ConfirmButton className="btn" title="Make a new class code?" text="The old code and join link stop working. Students already in the class are not affected." confirmLabel="Make a new code">
              Make a new code
            </ConfirmButton>
          </form>
        </div>
        {features.studentNames && (
          <div className={styles.settingRow}>
            <div>
              <strong>{c.nicknamesOnly ? "Nicknames only" : "Students give a first name and last initial"}</strong>
              <p className="hint">{c.nicknamesOnly ? "Students get a generated nickname like “Curious Otter”. No names are collected." : "You see names like “Maya R.” in results. Switch to nicknames if your school prefers no names."}</p>
            </div>
            <form action={namesModeAction}>
              <input type="hidden" name="classId" value={c.id} />
              <input type="hidden" name="nicknamesOnly" value={c.nicknamesOnly ? "0" : "1"} />
              <button className="btn">{c.nicknamesOnly ? "Ask for names" : "Use nicknames only"}</button>
            </form>
          </div>
        )}
      </section>

      {features.curie && (
        <form action={curieAction} className={`card ${styles.tile}`} aria-labelledby="curie-h">
          <input type="hidden" name="classId" value={c.id} />
          <input type="hidden" name="enabled" value={c.curieEnabled ? "0" : "1"} />
          <h2 id="curie-h" className="h4">
            Curie.AI <span className={`badge ${c.curieEnabled ? "badge-free" : "badge-plain"}`}>{c.curieEnabled ? "On" : "Off"}</span>
          </h2>
          <p className="hint">
            An optional AI lab partner. It gives hints, not answers, and stays on the lessons you&apos;ve switched on. You can read every chat in Results. {used} of {c.curieDailyLimit} messages used today.
          </p>
          <div className={styles.tileRow}>
            <div className="field" style={{ flex: "1 1 220px" }}>
              <label className="label" htmlFor="limit">
                Daily message limit for the class
              </label>
              <input id="limit" name="limit" type="number" min={10} max={2000} className="input" defaultValue={c.curieDailyLimit} />
            </div>
            <button className="btn" style={{ alignSelf: "flex-end" }}>
              {c.curieEnabled ? "Turn Curie.AI off" : "Turn Curie.AI on"}
            </button>
          </div>
        </form>
      )}

      <form action={deleteClassAction} className={styles.danger}>
        <input type="hidden" name="classId" value={c.id} />
        <div>
          <strong>Delete this class</strong>
          <p>Removes its students, progress, lab results and chats. This can&apos;t be undone.</p>
        </div>
        <ConfirmButton title={`Delete ${c.name}?`} text="Its students, progress, lab results and Curie.AI chats are deleted too. This can't be undone." confirmLabel="Delete class" fields={{ confirm: "on" }}>
          Delete class
        </ConfirmButton>
      </form>
    </div>
  );
}
