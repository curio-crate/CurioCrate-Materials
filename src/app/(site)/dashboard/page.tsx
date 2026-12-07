import type { Metadata } from "next";
import { count, eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { teacherV2 } from "@/lib/teacher-ui";
import { ClassCard } from "@/app/(site)/classes/ClassCard";
import { KitArt } from "@/components/kit/KitArt";
import { Checklist, type ChecklistStep } from "@/components/ui/Checklist";
import { EmptyState, Flash } from "@/components/ui/Feedback";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { Icon } from "@/components/ui/Icon";
import { db } from "@/db";
import { teachers } from "@/db/schema";
import { requireSchool } from "@/lib/auth/viewer";
import { MAX_CLASSES_PER_TEACHER } from "@/lib/class-limits";
import { assignedCounts, classesFor, finishedThisWeek } from "@/lib/classes";
import { PLANS } from "@/lib/plans";
import { manageableSubscriptions } from "@/lib/subscriptions";
import { pilotForOrg } from "@/lib/pilot";
import { checkinDue } from "@/lib/pilot-metrics";
import { accessReasons } from "@/lib/plan-sales";
import { operatorNoticeFor } from "@/lib/separation";
import { CheckinForm, OperatorForm } from "./SchoolForms";
import {
  contentHref,
  isShipped,
  kitContent,
  listKits,
  TYPE_LABEL,
} from "@/lib/content";
import { features } from "@/lib/features";
import { greetingName } from "@/lib/names";
import { viewerAccess } from "@/lib/viewer-grants";
import { recentViews } from "@/lib/views";
import { CopyCode } from "./CopyCode";
import { SchoolMembers } from "./SchoolMembers";
import { SearchShortcut } from "./SearchShortcut";
import h from "./home.module.css";
import { dollars } from "@/lib/store";
import { cartLines, schoolOrderHistory } from "@/lib/school-orders";
import { CurieForTeachers } from "@/components/curie/CurieForTeachers";

export const metadata: Metadata = { title: "Home" };

/*
 * The teacher's home. It answers three questions, in this order:
 *   1. What do I do next? (a four-step checklist until the first class is running)
 *   2. How are my classes doing? (one card per class: students, lessons on, what was finished this week)
 *   3. Where was I? (the last lessons opened), and what kits do I have.
 * Exactly one primary button on the page: the next unfinished step, or "New class" once everything is set up.
 */
export default async function DashboardPage(props: PageProps<"/dashboard">) {
  const sp = await props.searchParams;
  const v = await requireSchool("/dashboard");
  if (await teacherV2(v)) {
    const pass = new URLSearchParams();
    for (const k of ["ok", "err"]) if (typeof sp[k] === "string") pass.set(k, sp[k] as string);
    redirect(`/teach${pass.size ? `?${pass}` : ""}`);
  }
  const [kits, access, recent, myClasses, d] = await Promise.all([
    listKits(),
    viewerAccess(),
    recentViews(v.teacher.id, 5),
    features.classes ? classesFor(v.teacher.id) : [],
    db(),
  ]);
  const ids = myClasses.map((r) => r.c.id);
  const [subs, pilot, due, reasons, notice] = await Promise.all([manageableSubscriptions(v), pilotForOrg(v.org.id), checkinDue(v.teacher.id), accessReasons(v.teacher.id, v.org.id), v.teacher.isOrgAdmin ? operatorNoticeFor(v.org.id) : null]);
  const [[{ n: colleagues }], counts, finished, kitItems] = await Promise.all([
    d.select({ n: count() }).from(teachers).where(eq(teachers.orgId, v.org.id)),
    assignedCounts(ids),
    finishedThisWeek(ids),
    Promise.all(
      kits.map(async (k) => ({
        kit: k,
        lessons: (await kitContent(k.id)).filter(
          (c) =>
            isShipped(c) &&
            !c.parentId &&
            (c.type === "instructions" ||
              c.type === "interactive" ||
              c.type === "lab"),
        ).length,
      })),
    ),
  ]);
  const owns = (kitId: string) =>
    access.grants.kitIds.has(kitId) || access.grants.subscription;
  const hasKit = kits.some((k) => owns(k.id));
  const first = myClasses[0]?.c;
  const anyOn = myClasses.some(({ c }) => (counts.get(c.id) ?? 0) > 0);
  const anyStudents = myClasses.some(({ students }) => students > 0);
  const canAdd = features.classes && myClasses.length < MAX_CLASSES_PER_TEACHER;

  const steps: ChecklistStep[] = [
    {
      title: "Activate your kit",
      text: "Type the code from inside the kit box. Its lessons and labs unlock for you.",
      done: hasKit,
      href: "/redeem",
      cta: "Activate a kit",
    },
    {
      title: "Create a class",
      text: "Give it a name, like “Period 3 Science”. It gets its own join code.",
      done: myClasses.length > 0,
      href: "/classes#new",
      cta: "Create a class",
    },
    {
      title: "Switch on a lesson",
      text: "Students only see what you switch on, so nothing shows up before you're ready.",
      done: anyOn,
      href: first ? `/classes/${first.id}` : "/classes",
      cta: "Choose lessons",
    },
    {
      title: "Show your students the code",
      text: "Put it on the board. They type it at the join page, with no account or email.",
      done: anyStudents,
      href: first ? `/classes/${first.id}/share` : "/classes",
      cta: "Show the code",
    },
  ];
  // The checklist goes away once a class is running (class, lesson on, students in). Activating a kit is the first
  // step for most teachers, but one teaching only the free lessons shouldn't be nagged by it forever.
  const setupDone = steps.slice(1).every((s) => s.done) || !features.classes;

  const studentsJoined = myClasses.reduce((n, r) => n + r.students, 0);
  const lessonsOn = [...counts.values()].reduce((a, b) => a + b, 0);
  const finishedWeek = [...finished.values()].reduce((a, b) => a + b, 0);
  const [cart, orders] = await Promise.all([cartLines(v.org.id), schoolOrderHistory(v.org.id)]);
  const planName = access.grants.subscription ? (PLANS.find((p) => p.id === subs[0]?.plan)?.name ?? "Paid") + " plan" : "Free plan";

  return (
    <div className={h.page}>
      <CurieForTeachers />
      <section className={h.hero} aria-labelledby="home-title">
        <div className={h.heroMain}>
          <p className={h.heroEyebrow}>
            <Icon name="school" size={15} /> {v.org.name}
          </p>
          <h1 id="home-title" className={h.heroTitle}>
            Welcome back, {greetingName(v.teacher.name)}.
          </h1>
          <p className={h.heroSub}>
            <span className={h.planPill}>{planName}</span>
            {pilot ? <span>{pilot.program.name}</span> : null}
          </p>
        </div>
        <dl className={h.stats}>
          <div>
            <dt>Classes</dt>
            <dd>
              <AnimatedNumber value={myClasses.length} animateOnMount />
            </dd>
          </div>
          <div>
            <dt>Students joined</dt>
            <dd>
              <AnimatedNumber value={studentsJoined} animateOnMount />
            </dd>
          </div>
          <div>
            <dt>Lessons on</dt>
            <dd>
              <AnimatedNumber value={lessonsOn} animateOnMount />
            </dd>
          </div>
          <div>
            <dt>Finished this week</dt>
            <dd>
              <AnimatedNumber value={finishedWeek} animateOnMount />
            </dd>
          </div>
        </dl>
        <div className={h.heroActions}>
          <form action="/library" method="get" className={h.search} role="search">
            <label htmlFor="home-q" className="sr-only">
              Find a lesson
            </label>
            <Icon name="search" size={17} className={h.searchIcon} />
            <input id="home-q" name="q" type="search" placeholder="Find a lesson" autoComplete="off" />
            <SearchShortcut inputId="home-q" className={h.searchKbd} />
          </form>
          {canAdd && (
            <Link href="/classes#new" className={`btn btn-white ${h.heroBtn}`}>
              <Icon name="plus" size={16} /> New class
            </Link>
          )}
        </div>
      </section>

      <Flash ok={sp.ok} err={sp.err} />
      {v.teacher.membership === "pending" && (
        <p className="alert alert-warning" role="status">
          Your school admin hasn&apos;t approved you yet. Until then you see free lessons and any kits you activated yourself.
        </p>
      )}
      <SchoolMembers v={v} />
      {notice && <OperatorForm notice={notice} />}
      {pilot && (
        <section className={h.pilot} aria-label="Your pilot">
          <span className={h.pilotIcon} aria-hidden="true">
            <Icon name="box" size={22} />
          </span>
          <div>
            <p className={h.tileEyebrow}>{pilot.program.name}</p>
            <p className={h.pilotText}>
              {v.org.name} has <strong>{pilot.school.freeUnits + pilot.school.paidOrdered} Luminol kits</strong>
              {pilot.school.paidOrdered ? ` (${pilot.school.freeUnits} free + ${pilot.school.paidOrdered} ordered)` : " (free with the pilot)"}. The Luminol unit is ready.
            </p>
          </div>
          {myClasses.length === 0 ? (
            <Link href="/classes#new" className="btn btn-solid">
              Create your first class
            </Link>
          ) : (
            <Link href="/orders" className="btn">
              Order more
            </Link>
          )}
        </section>
      )}
      {due && <CheckinForm />}
      {!setupDone && (
        <div className={h.checklist}>
          <Checklist title="Get your first class running" steps={steps} />
        </div>
      )}

      <div className={h.bento}>
        {features.classes && (
          <section className={`${h.tile} ${h.classesTile}`} aria-labelledby="classes-title">
            <div className={h.tileHead}>
              <h2 id="classes-title" className={h.tileTitle}>
                <Icon name="users" size={18} /> Your classes
              </h2>
              <span className={h.tileMeta}>
                {myClasses.length} of {MAX_CLASSES_PER_TEACHER}
              </span>
              <Link href="/classes" className={h.tileLink}>
                All classes <Icon name="arrow" size={14} />
              </Link>
            </div>
            {myClasses.length ? (
              <ul className={h.classGrid}>
                {myClasses.map(({ c, students }) => (
                  <li key={c.id}>
                    <ClassCard id={c.id} name={c.name} code={c.classCode} students={students} assigned={counts.get(c.id) ?? 0} finished={finished.get(c.id) ?? 0} />
                  </li>
                ))}
                {canAdd && (
                  <li>
                    <Link href="/classes#new" className={h.addClass}>
                      <span className={h.addIcon} aria-hidden="true">
                        <Icon name="plus" size={20} />
                      </span>
                      <strong>New class</strong>
                      <span>Gets its own join code</span>
                    </Link>
                  </li>
                )}
              </ul>
            ) : (
              <EmptyState
                title="No classes yet."
                action={
                  <Link href="/classes#new" className="btn btn-solid btn-sm">
                    <Icon name="plus" size={15} /> Create a class
                  </Link>
                }
              >
                Each class gets a join code. Students type it on any Chromebook, with no account or email.
              </EmptyState>
            )}
          </section>
        )}

        <section className={`${h.tile} ${h.planTile}`} aria-labelledby="plan-title">
          <div className={h.tileHead}>
            <h2 id="plan-title" className={h.tileTitle}>
              <Icon name="key" size={18} /> Plan and kits
            </h2>
          </div>
          <div className={h.planRow}>
            <div>
              <p className={h.planName}>{planName}</p>
              <p className={h.muted}>{access.grants.subscriptionEndsAt ? `Until ${access.grants.subscriptionEndsAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : "Kit lessons are always free"}</p>
            </div>
            <Link href="/plans" className={h.tileLink}>
              {access.grants.subscriptionEndsAt ? "Manage" : "See plans"}
            </Link>
          </div>
          <ul className={h.kitChips}>
            {kits.map((k) => {
              const on = owns(k.id);
              return (
                <li key={k.id} data-cap={k.accent} data-on={on || undefined}>
                  <span className={h.kitChipDot} aria-hidden="true">
                    <Icon name={on ? "check" : "lock"} size={13} />
                  </span>
                  <span className={h.kitChipText}>
                    <strong>{k.shortName}</strong>
                    <small>{on ? "Active" : k.status === "available" ? "Not activated" : "Coming soon"}</small>
                  </span>
                </li>
              );
            })}
          </ul>
          <div className={h.planActions}>
            <Link href="/orders" className="btn btn-solid btn-sm">
              <Icon name="box" size={15} /> Order kits
            </Link>
            <Link href="/redeem" className="btn btn-sm">
              <Icon name="key" size={15} /> Activate a kit
            </Link>
          </div>
          {reasons.length > 0 && (
            <details className={h.why}>
              <summary>Why you have access</summary>
              <ul>
                {reasons.map((r, i) => (
                  <li key={i}>
                    <b>{r.what === "Kit" ? `${kits.find((k) => k.id === r.kitId)?.shortName ?? "Kit"} kit` : r.what}</b>: {r.why}
                    {r.until ? `, until ${r.until.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : ", for good"}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        <section className={`${h.tile} ${h.recentTile}`} aria-labelledby="recent-title">
          <div className={h.tileHead}>
            <h2 id="recent-title" className={h.tileTitle}>
              <Icon name="clock" size={18} /> Pick up where you left off
            </h2>
            <Link href="/library" className={h.tileLink}>
              Library <Icon name="arrow" size={14} />
            </Link>
          </div>
          {recent.length ? (
            <ul className={h.list}>
              {recent.map(({ item, at }) => (
                <li key={item.id}>
                  <Link href={contentHref(item)} className={h.row}>
                    <span className={h.rowIcon} aria-hidden="true">
                      <Icon name={item.type} size={16} />
                    </span>
                    <span className={h.rowText}>
                      <strong>{item.title}</strong>
                      <small>
                        {TYPE_LABEL[item.type]} · <time dateTime={at.toISOString()}>{at.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</time>
                      </small>
                    </span>
                    <Icon name="arrow" size={15} className={h.rowGo} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title="Lessons you open show up here."
              action={
                <Link href="/library" className="btn btn-sm">
                  Browse the library
                </Link>
              }
            />
          )}
        </section>

        <section className={`${h.tile} ${h.kitsTile}`} aria-labelledby="kits-title">
          <div className={h.tileHead}>
            <h2 id="kits-title" className={h.tileTitle}>
              <Icon name="lab" size={18} /> Lessons by kit
            </h2>
          </div>
          <ul className={h.list}>
            {[...kitItems]
              .sort((a, b) => Number(owns(b.kit.id)) - Number(owns(a.kit.id)))
              .map(({ kit: k, lessons }) => {
                const open = owns(k.id);
                return (
                  <li key={k.id} data-cap={k.accent}>
                    <Link href={`/kits/${k.slug}`} className={h.row}>
                      <span className={h.kitThumb} aria-hidden="true">
                        <KitArt kit={k.slug} />
                      </span>
                      <span className={h.rowText}>
                        <strong>{k.name}</strong>
                        <small>
                          {k.gradeBand} · {lessons} lesson{lessons === 1 ? "" : "s"}
                        </small>
                      </span>
                      <span className={open ? h.badgeOn : h.badgeOff}>
                        <Icon name={open ? "unlock" : "lock"} size={13} /> {open ? "Active" : k.status === "available" ? "Locked" : "Soon"}
                      </span>
                    </Link>
                  </li>
                );
              })}
          </ul>
        </section>

        <section className={`${h.tile} ${h.ordersTile}`} aria-labelledby="orders-title">
          <div className={h.tileHead}>
            <h2 id="orders-title" className={h.tileTitle}>
              <Icon name="inbox" size={18} /> School orders
            </h2>
            <Link href="/orders" className={h.tileLink}>
              Open <Icon name="arrow" size={14} />
            </Link>
          </div>
          <p className={h.cartLine}>
            <strong>{cart.length ? `${cart.reduce((n, l) => n + l.quantity, 0)} items` : "Cart is empty"}</strong>
            <span className={h.muted}>{cart.length ? ` in the school cart (${cart.length} ${cart.length === 1 ? "line" : "lines"})` : " · anyone at your school can add to it"}</span>
          </p>
          {orders.length ? (
            <ul className={h.list}>
              {orders.slice(0, 3).map((o) => (
                <li key={o.id}>
                  <Link href="/orders" className={h.row}>
                    <span className={h.rowText}>
                      <strong>
                        {o.quantity} × {o.item}
                      </strong>
                      <small>
                        {dollars(o.totalCents)} · {o.number}
                      </small>
                    </span>
                    <span className={h.status} data-status={o.status}>
                      {o.status}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className={h.muted}>Nothing ordered yet. Orders your school places show up here for everyone.</p>
          )}
        </section>

        <section className={`${h.tile} ${h.schoolTile}`} id="school" aria-labelledby="school-title">
          <div className={h.tileHead}>
            <h2 id="school-title" className={h.tileTitle}>
              <Icon name="school" size={18} /> {v.org.name}
            </h2>
            <span className={h.tileMeta}>
              {colleagues} teacher{colleagues === 1 ? "" : "s"}
            </span>
          </div>
          <p className={h.muted}>Colleagues join your school with this code{v.teacher.isOrgAdmin ? "; you approve each one" : ""}.</p>
          <CopyCode code={v.org.joinCode} />
        </section>
      </div>
    </div>
  );
}
