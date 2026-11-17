import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { canAssignTasks, canSeeDepartmentTasks, departmentOf, DEPARTMENT_LABEL, DEPARTMENTS, receivesTasks, ROLE_LABEL, type Department } from "@/lib/auth/roles";
import { requireAdmin } from "@/lib/auth/viewer";
import { assignableDirectors, visibleTasks } from "@/lib/team/tasks";
import { listAllKits } from "@/lib/content";
import { studioLessons } from "@/lib/cms";
import { stageDeadlines } from "@/lib/pipeline";
import { STAGE_LABEL } from "@/lib/pipeline-shared";
import { Avatar } from "../Avatar";
import { ConfirmSubmit } from "../Confirm";
import { LocalTime } from "../LocalTime";
import { Notice } from "../Notice";
import { StudioHead } from "../StudioHead";
import { AssignForm } from "./AssignForm";
import { completeTaskAction, removeTaskAction, reopenTaskAction } from "./actions";

export const metadata = { title: "To-dos" };

type Task = Awaited<ReturnType<typeof visibleTasks>>[number];

export default async function TasksPage(props: PageProps<"/admin/tasks">) {
  const actor = await requireAdmin();
  const sp = await props.searchParams;
  const both = DEPARTMENTS.filter((d) => canSeeDepartmentTasks(actor.role, d));
  const dept = both.length > 1 && DEPARTMENTS.includes(sp.d as Department) ? (sp.d as Department) : null;
  const assigner = canAssignTasks(actor.role);
  const view = sp.view === "calendar" || sp.view === "timeline" ? sp.view : "list";
  const kitFilter = typeof sp.kit === "string" && /^[0-9a-f-]{36}$/i.test(sp.kit) ? sp.kit : null;
  const [all, directors, kitList, lessonList] = await Promise.all([visibleTasks(actor), assigner ? assignableDirectors() : [], listAllKits(), assigner ? studioLessons().then((x) => x.lessons) : []]);
  const tasks = all.filter((t) => (!dept || t.department === dept) && (!kitFilter || t.kitId === kitFilter));
  const qs = (p: Record<string, string | null>) => {
    const q = new URLSearchParams();
    const merged = { d: dept, kit: kitFilter, view: view === "list" ? null : view, ...p };
    for (const [k, v] of Object.entries(merged)) if (v) q.set(k, v);
    const t = q.toString();
    return `/admin/tasks${t ? `?${t}` : ""}`;
  };
  const open = tasks.filter((t) => t.status === "open");
  const done = tasks.filter((t) => t.status === "done").sort((a, b) => (b.doneAt?.getTime() ?? 0) - (a.doneAt?.getTime() ?? 0)).slice(0, 30);
  const now = new Date().getTime();
  const myDept = departmentOf(actor.role);

  const card = (t: Task) => {
    const mine = t.assigneeId === actor.adminId;
    const late = t.status === "open" && t.dueAt.getTime() < now;
    const soon = t.status === "open" && !late && t.dueAt.getTime() - now < 2 * 86400_000;
    return (
      <li key={t.id} id={`task-${t.id}`} className={`st-task ${t.status === "done" ? "st-taskDone" : ""} ${mine ? "st-taskMine" : ""}`}>
        <div className="st-taskMain">
          <div className="st-taskTop">
            <span className="st-taskTitle">{t.title}</span>
            {late && <span className="st-pill st-pill-bad">Overdue</span>}
            {soon && <span className="st-pill st-pill-warn">Due soon</span>}
            {t.status === "done" && <span className="st-pill st-pill-ok">Done</span>}
            {both.length > 1 && <span className="st-pill st-pill-muted">{DEPARTMENT_LABEL[t.department]}</span>}
          </div>
          {t.notes && <p className="st-taskNotes">{t.notes}</p>}
          {(t.kitName || t.lessonTitle || t.dependsOn.length > 0) && (
            <p className="hint" style={{ margin: 0 }}>
              {t.kitName && t.kitId && (
                <>
                  Kit: <Link className="link" href={`/admin/kits/${t.kitId}?tab=tasks`}>{t.kitName}</Link>{" "}
                </>
              )}
              {t.lessonTitle && t.contentId && (
                <>
                  Lesson: <Link className="link" href={`/admin/content/${t.contentId}`}>{t.lessonTitle}</Link>{" "}
                </>
              )}
              {t.dependsOn.length > 0 && (
                <>
                  Waits for:{" "}
                  {t.dependsOn.map((x, i) => (
                    <span key={x.id}>
                      {i > 0 && ", "}
                      <a className="link" href={`#task-${x.id}`}>{x.title}</a>
                      {x.status === "done" ? " (done)" : " (open)"}
                    </span>
                  ))}
                </>
              )}
            </p>
          )}
          <div className="st-taskPeople">
            <span className="st-taskWho">
              <Avatar person={t.assignee} size={22} />
              <span>
                {mine ? "You" : t.assignee.name} <span className="hint">· {t.assignee.role}</span>
              </span>
            </span>
            <span className="hint">
              <Icon name="calendar" size={13} /> Due <LocalTime iso={t.dueAt.toISOString()} />
            </span>
            <span className="hint">
              Given by {t.giver ? (t.giver.id === actor.adminId ? "you" : `${t.giver.name}${t.giver.role ? ` (${t.giver.role})` : ""}`) : "a former member"}
            </span>
            {t.doneAt && (
              <span className="hint">
                Done <LocalTime iso={t.doneAt.toISOString()} />
              </span>
            )}
          </div>
        </div>
        <div className="st-taskActions">
          {t.status === "open" && (mine || actor.role === "admin") && (
            <form action={completeTaskAction}>
              <input type="hidden" name="id" value={t.id} />
              <input type="hidden" name="d" value={dept ?? ""} />
              <input type="hidden" name="view" value={view === "list" ? "" : view} />
              <button className="btn btn-sm btn-solid">
                <Icon name="check" size={15} /> Done
              </button>
            </form>
          )}
          {t.status === "done" && (mine || t.giver?.id === actor.adminId || actor.role === "admin") && (
            <form action={reopenTaskAction}>
              <input type="hidden" name="id" value={t.id} />
              <input type="hidden" name="d" value={dept ?? ""} />
              <input type="hidden" name="view" value={view === "list" ? "" : view} />
              <button className="btn btn-xs">Reopen</button>
            </form>
          )}
          {(t.giver?.id === actor.adminId || actor.role === "admin") && (
            <form action={removeTaskAction}>
              <input type="hidden" name="id" value={t.id} />
              <input type="hidden" name="d" value={dept ?? ""} />
              <input type="hidden" name="view" value={view === "list" ? "" : view} />
              <ConfirmSubmit className="btn btn-xs btn-danger" aria-label={`Delete ${t.title}`} title={`Are you sure you want to delete “${t.title}”?`} message="The to-do is removed for everyone. This can't be undone.">
                Delete
              </ConfirmSubmit>
            </form>
          )}
        </div>
      </li>
    );
  };

  return (
    <>
      <Notice sp={sp} />
      <StudioHead
        title="To-dos"
        sub={
          assigner
            ? "Give Directors of Curriculum and Product Officers to-dos with a deadline. You're notified the moment they're done."
            : receivesTasks(actor.role)
              ? "To-dos the heads gave you and your department. Mark yours done when they're finished."
              : `What the heads have given the ${myDept ? DEPARTMENT_LABEL[myDept].toLowerCase() : ""} department, with deadlines.`
        }
      />

      {assigner && (
        <section className="st-section" style={{ marginTop: 0, marginBottom: 28 }}>
          <AssignForm
            directors={directors.map((d) => ({ id: d.id, name: d.name, roleLabel: ROLE_LABEL[d.role], department: DEPARTMENT_LABEL[departmentOf(d.role)!] }))}
            dept={dept ?? ""}
            kits={kitList.map((k) => ({ id: k.id, name: k.name }))}
            lessons={lessonList.map((l) => ({ id: l.id, name: l.title }))}
            open={all.filter((t) => t.status === "open").map((t) => ({ id: t.id, name: `${t.title} (${t.assignee.name})` }))}
            defaultKit={kitFilter ?? ""}
          />
        </section>
      )}

      <nav className="st-tabs" aria-label="To-do views">
        {(["list", "calendar", "timeline"] as const).map((v) => (
          <Link key={v} className="st-tab" href={qs({ view: v === "list" ? null : v })} aria-current={view === v ? "page" : undefined} scroll={false}>
            {v === "list" ? "List" : v === "calendar" ? "Calendar" : "Timeline"}
          </Link>
        ))}
      </nav>

      <div className="st-toolbar">
        {both.length > 1 ? (
          <nav className="st-chips" aria-label="Department">
            <Link className="st-chip" href={qs({ d: null })} aria-current={!dept ? "page" : undefined}>
              All
            </Link>
            {both.map((d) => (
              <Link key={d} className="st-chip" href={qs({ d })} aria-current={dept === d ? "page" : undefined}>
                {DEPARTMENT_LABEL[d]}
              </Link>
            ))}
          </nav>
        ) : (
          <span />
        )}
        <form action="/admin/tasks" className="row" style={{ gap: 6 }}>
          {dept && <input type="hidden" name="d" value={dept} />}
          {view !== "list" && <input type="hidden" name="view" value={view} />}
          <label className="sr-only" htmlFor="kit-filter">
            Kit
          </label>
          <select id="kit-filter" name="kit" className="select" defaultValue={kitFilter ?? ""} style={{ width: "auto" }}>
            <option value="">Every kit</option>
            {kitList.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
          <button className="btn btn-sm">Filter</button>
        </form>
      </div>

      {view === "calendar" && <Calendar tasks={tasks} month={typeof sp.m === "string" ? sp.m : null} qs={qs} stages={await stageDeadlines(new Date(now - 62 * 86400_000), new Date(now + 400 * 86400_000))} />}
      {view === "timeline" && <Timeline tasks={tasks} />}

      {view === "list" && (
      <>
      <section aria-labelledby="open-h">
        <div className="st-sectionHead">
          <h2 id="open-h" className="st-h2">
            Open
          </h2>
          <span className="hint">{open.length}</span>
        </div>
        {open.length ? <ul className="st-tasks">{open.map(card)}</ul> : <p className="st-card st-empty">Nothing open. {assigner ? "Give someone a to-do above." : ""}</p>}
      </section>

      {!!done.length && (
        <section className="st-section" aria-labelledby="done-h">
          <div className="st-sectionHead">
            <h2 id="done-h" className="st-h2">
              Done
            </h2>
            <span className="hint">latest {done.length}</span>
          </div>
          <ul className="st-tasks">{done.map(card)}</ul>
        </section>
      )}
      </>
      )}
    </>
  );
}

const DAY = 86400_000;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Month grid (UTC days) of to-do deadlines and kit stage due dates. */
function Calendar({ tasks, month, qs, stages }: { tasks: Task[]; month: string | null; qs: (p: Record<string, string | null>) => string; stages: Awaited<ReturnType<typeof stageDeadlines>> }) {
  const now = new Date();
  const [y, m] = month && /^\d{4}-\d{2}$/.test(month) ? month.split("-").map(Number) : [now.getUTCFullYear(), now.getUTCMonth() + 1];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const start = new Date(first.getTime() - ((first.getUTCDay() + 6) % 7) * DAY); // Monday first
  const days = Array.from({ length: 42 }, (_, i) => new Date(start.getTime() + i * DAY));
  const shift = (n: number) => {
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  };
  const today = ymd(now);
  return (
    <section aria-label="Calendar">
      <div className="st-sectionHead">
        <h2 className="st-h2">{first.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}</h2>
        <span className="row" style={{ gap: 8 }}>
          <Link className="btn btn-sm" href={qs({ m: shift(-1) })} scroll={false}>
            Previous
          </Link>
          <Link className="btn btn-sm" href={qs({ m: null })} scroll={false}>
            Today
          </Link>
          <Link className="btn btn-sm" href={qs({ m: shift(1) })} scroll={false}>
            Next
          </Link>
        </span>
      </div>
      <div className="st-cal">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d} className="st-calHead">
            {d}
          </div>
        ))}
        {days.map((d) => {
          const key = ymd(d);
          const items = tasks.filter((t) => ymd(t.dueAt) === key);
          const due = stages.filter((s) => s.due === key);
          return (
            <div key={key} className="st-calDay" data-out={d.getUTCMonth() !== m - 1 || undefined} data-today={key === today || undefined}>
              <span className="st-calNum">{d.getUTCDate()}</span>
              {items.map((t) => (
                <a key={t.id} href={`/admin/tasks${t.kitId ? `?kit=${t.kitId}` : ""}#task-${t.id}`} className="st-calItem" data-late={(t.status === "open" && t.dueAt.getTime() < now.getTime()) || undefined} title={`${t.title} · ${t.assignee.name}`}>
                  {t.status === "done" ? "Done: " : ""}
                  {t.title}
                </a>
              ))}
              {due.map((s) => (
                <Link key={s.kitId + s.stage} href={`/admin/kits/${s.kitId}`} className="st-calItem" data-kind="stage" title={`${s.kitName}: ${STAGE_LABEL[s.stage]} due`}>
                  {s.kitName}: {STAGE_LABEL[s.stage]}
                </Link>
              ))}
            </div>
          );
        })}
      </div>
      <p className="hint" style={{ marginTop: 8 }}>
        Blue: to-do deadlines. Grey: kit stage due dates (set on each kit&apos;s record). Days are in UTC.
      </p>
    </section>
  );
}

/** Start-to-deadline bars for the next eight weeks (and the week before). */
function Timeline({ tasks }: { tasks: Task[] }) {
  const now = new Date().getTime();
  const lo = now - 7 * DAY;
  const hi = now + 56 * DAY;
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - lo) / (hi - lo)) * 100));
  const rows = tasks.filter((t) => t.dueAt.getTime() >= lo && (t.startAt ?? t.createdAt).getTime() <= hi);
  return (
    <section aria-label="Timeline">
      <div className="st-sectionHead">
        <h2 className="st-h2">Next eight weeks</h2>
        <span className="hint">
          {rows.length} to-do{rows.length === 1 ? "" : "s"}
        </span>
      </div>
      <div className="st-timeline">
        {rows.map((t) => {
          const a = pct((t.startAt ?? t.createdAt).getTime());
          const b = pct(t.dueAt.getTime());
          return (
            <div key={t.id} className="st-tlRow">
              <a className="link" href={`?view=list#task-${t.id}`} title={t.title} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {t.title} <span className="hint">· {t.assignee.name}</span>
              </a>
              <div className="st-tlTrack" aria-label={`${t.title}: from ${ymd(t.startAt ?? t.createdAt)} to ${ymd(t.dueAt)}`}>
                <span className="st-tlToday" style={{ left: `${pct(now)}%` }} />
                <span className="st-tlBar" data-done={t.status === "done" || undefined} data-late={(t.status === "open" && t.dueAt.getTime() < now) || undefined} style={{ left: `${a}%`, width: `${Math.max(1, b - a)}%` }} />
              </div>
            </div>
          );
        })}
        {!rows.length && <p className="st-card st-empty">Nothing due in this window.</p>}
      </div>
    </section>
  );
}
