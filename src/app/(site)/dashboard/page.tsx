import type { Metadata } from "next";
import { count, eq } from "drizzle-orm";
import Link from "next/link";
import { ClassCard } from "@/app/(site)/classes/ClassCard";
import { KitArt } from "@/components/kit/KitArt";
import { Checklist, type ChecklistStep } from "@/components/ui/Checklist";
import { EmptyState, Flash } from "@/components/ui/Feedback";
import { Icon } from "@/components/ui/Icon";
import { db } from "@/db";
import { teachers } from "@/db/schema";
import { requireSchool } from "@/lib/auth/viewer";
import { MAX_CLASSES_PER_TEACHER } from "@/lib/class-limits";
import { assignedCounts, classesFor, finishedThisWeek } from "@/lib/classes";
import { PLANS } from "@/lib/plans";
import { manageableSubscriptions } from "@/lib/subscriptions";
import { dollars, quotesForOrg } from "@/lib/store";
import { pilotForOrg } from "@/lib/pilot";
import { checkinDue } from "@/lib/pilot-metrics";
import { checkinAction } from "./checkin-actions";
import { accessReasons } from "@/lib/plan-sales";
import { operatorNoticeFor } from "@/lib/separation";
import { operatorAction } from "./operator-actions";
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
import styles from "./dashboard.module.css";
import { brand } from "@/config/brand";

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
  const [kits, access, recent, myClasses, d] = await Promise.all([
    listKits(),
    viewerAccess(),
    recentViews(v.teacher.id, 5),
    features.classes ? classesFor(v.teacher.id) : [],
    db(),
  ]);
  const ids = myClasses.map((r) => r.c.id);
  const [subs, myQuotes, pilot, due, reasons, notice] = await Promise.all([manageableSubscriptions(v), quotesForOrg(v.org.id), pilotForOrg(v.org.id), checkinDue(v.teacher.id), accessReasons(v.teacher.id, v.org.id), v.teacher.isOrgAdmin ? operatorNoticeFor(v.org.id) : null]);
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

  return (
    <div className="container-wide">
      <header className={styles.head}>
        <div>
          <p className="eyebrow">{v.org.name}</p>
          <h1 className="h1">Welcome back, {greetingName(v.teacher.name)}.</h1>
        </div>
        <div className={styles.headActions}>
          <form
            action="/library"
            method="get"
            className={styles.quickSearch}
            role="search"
          >
            <label htmlFor="home-q" className="sr-only">
              Find a lesson
            </label>
            <Icon name="search" size={17} className={styles.quickIcon} />
            <input
              id="home-q"
              name="q"
              type="search"
              className="input"
              placeholder="Find a lesson"
              autoComplete="off"
            />
          </form>
          {setupDone && canAdd && (
            <Link href="/classes#new" className="btn btn-solid">
              <Icon name="plus" size={16} /> New class
            </Link>
          )}
        </div>
      </header>

      <Flash ok={sp.ok} err={sp.err} />
      {v.teacher.membership === "pending" && (
        <p className="alert alert-warning" role="status">
          Your school admin hasn&apos;t approved you yet. Until then you see
          free lessons and any kits you activated yourself.
        </p>
      )}
      <SchoolMembers v={v} />

      {notice && (
        <form action={operatorAction} className={styles.checkin} aria-label="Operator change">
          <p className="eyebrow">For school admins</p>
          <h2 className="h3">{notice.legalName} now runs {brand.shortName}.</h2>
          <p style={{ margin: 0 }}>
            Your access continues to the end of what you paid for. Your school&rsquo;s data moves to {notice.legalName} only if you accept their{" "}
            <Link href="/terms">terms</Link>. If you decline, you can export your data first.
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="submit" name="decision" value="accept" className="btn btn-solid">
              Accept
            </button>
            <button type="submit" name="decision" value="decline" className="btn">
              Decline
            </button>
          </div>
        </form>
      )}
      {pilot && (
        <section className={styles.pilot} aria-label="Your pilot">
          <div>
            <p className="eyebrow">{pilot.program.name}</p>
            <h2 className="h3">
              {v.org.name} has {pilot.school.freeUnits + pilot.school.paidOrdered} Luminol kits
              {pilot.school.paidOrdered ? ` (${pilot.school.freeUnits} free + ${pilot.school.paidOrdered} ordered)` : " (free with the pilot)"}. The Luminol unit is ready.
            </h2>
          </div>
          {myClasses.length === 0 ? (
            <Link href="/classes#new" className="btn btn-solid btn-lg">
              Create your first class
            </Link>
          ) : (
            <Link href="/order" className="btn btn-lg">
              Order more kits
            </Link>
          )}
        </section>
      )}
      {due && (
        <form action={checkinAction} id="checkin" className={styles.checkin} aria-label="Pilot check-in">
          <p className="eyebrow">Pilot check-in · 4 quick questions</p>
          <h2 className="h3">Your class ran the Luminol lab. How did it go?</h2>
          <fieldset>
            <legend>1. Did you run it?</legend>
            <label>
              <input type="radio" name="ran" value="yes" defaultChecked /> Yes
            </label>
            <label>
              <input type="radio" name="ran" value="no" /> Not yet
            </label>
          </fieldset>
          <label>
            2. Setup took (minutes) <input name="minutes" type="number" min={0} max={600} className="input" style={{ maxWidth: 100 }} />
          </label>
          <label>
            3. Anything broken or missing? <input name="broke" className="input" maxLength={1000} />
          </label>
          <fieldset>
            <legend>4. Would you buy refills or more kits?</legend>
            {["yes", "maybe", "no"].map((x) => (
              <label key={x}>
                <input type="radio" name="buy" value={x} required /> {x[0].toUpperCase() + x.slice(1)}
              </label>
            ))}
          </fieldset>
          <button type="submit" className="btn btn-solid">
            Send
          </button>
        </form>
      )}
      <AccessStrip
        reasons={reasons.map((r) => ({ what: r.what === "Kit" ? (kits.find((k) => k.id === r.kitId)?.shortName ?? "Kit") + " kit" : r.what, why: r.why, until: r.until }))}
        planName={access.grants.subscription ? (PLANS.find((p) => p.id === subs[0]?.plan)?.name ?? "Paid") + " plan" : "Free plan"}
        planEnds={access.grants.subscriptionEndsAt}
        kits={kits.map((k) => ({ slug: k.slug, name: k.shortName, on: owns(k.id), available: k.status === "available" }))}
        school={v.org.name}
        quotes={myQuotes.slice(0, 3).map((q) => ({ id: q.id, number: q.number, total: dollars(q.totalCents), qty: q.quantity, status: q.status }))}
      />
      <div className={styles.sections}>
        {!setupDone && (
          <Checklist title="Get your first class running" steps={steps} />
        )}

        {features.classes && (
          <section aria-labelledby="classes-title">
            <div className={styles.sectionHead}>
              <h2 id="classes-title" className="h3">
                Your classes
              </h2>
              <span className={styles.count}>
                {myClasses.length} of {MAX_CLASSES_PER_TEACHER}
              </span>
            </div>
            {myClasses.length ? (
              <ul className={styles.classGrid}>
                {myClasses.map(({ c, students }) => (
                  <li key={c.id}>
                    <ClassCard
                      id={c.id}
                      name={c.name}
                      code={c.classCode}
                      students={students}
                      assigned={counts.get(c.id) ?? 0}
                      finished={finished.get(c.id) ?? 0}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title="No classes yet."
                action={
                  <Link href="/classes#new" className="btn btn-sm">
                    <Icon name="plus" size={15} /> Create a class
                  </Link>
                }
              >
                Each class gets a join code. Students type it on any Chromebook,
                with no account or email.
              </EmptyState>
            )}
          </section>
        )}

        <div className={styles.twoUp}>
          <section aria-labelledby="recent-title">
            <div className={styles.sectionHead}>
              <h2 id="recent-title" className="h3">
                Pick up where you left off
              </h2>
              <Link href="/library" className="text-link">
                Library <Icon name="arrow" size={14} />
              </Link>
            </div>
            {recent.length ? (
              <ul className={styles.recent}>
                {recent.map(({ item, at }) => (
                  <li key={item.id}>
                    <Link
                      href={contentHref(item)}
                      className={styles.recentLink}
                    >
                      <span className={styles.recentIcon} aria-hidden="true">
                        <Icon name={item.type} size={16} />
                      </span>
                      <span className={styles.recentTitle}>{item.title}</span>
                      <span className={styles.recentMeta}>
                        {TYPE_LABEL[item.type]}
                        <time dateTime={at.toISOString()}>
                          {at.toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                          })}
                        </time>
                      </span>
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

          <section aria-labelledby="kits-title">
            <div className={styles.sectionHead}>
              <h2 id="kits-title" className="h3">
                Lessons by kit
              </h2>
              <Link href="/redeem" className="text-link">
                <Icon name="key" size={14} /> Activate a kit
              </Link>
            </div>
            <ul className={styles.kitList}>
              {[...kitItems]
                .sort((a, b) => Number(owns(b.kit.id)) - Number(owns(a.kit.id)))
                .map(({ kit: k, lessons }) => {
                  const open = owns(k.id);
                  return (
                    <li key={k.id} data-cap={k.accent}>
                      <Link href={`/kits/${k.slug}`} className={styles.kitRow}>
                        <span className={styles.kitThumb} aria-hidden="true">
                          <KitArt kit={k.slug} />
                        </span>
                        <span className={styles.kitText}>
                          <strong>{k.name}</strong>
                          <span>
                            {k.gradeBand} · {lessons} lesson
                            {lessons === 1 ? "" : "s"}
                          </span>
                        </span>
                        <span
                          className={open ? styles.kitOpen : styles.kitClosed}
                        >
                          <Icon name={open ? "unlock" : "lock"} size={14} />{" "}
                          {open ? "Active" : "Not activated"}
                        </span>
                      </Link>
                    </li>
                  );
                })}
            </ul>
          </section>
        </div>

        <section
          className={`card ${styles.school}`}
          id="school"
          aria-labelledby="school-title"
        >
          <div>
            <h2 id="school-title" className="h4">
              {v.org.name}
            </h2>
            <p className="hint">
              {colleagues} teacher{colleagues === 1 ? "" : "s"}
              {access.grants.subscription
                ? ` · subscription ${access.grants.subscriptionEndsAt ? `until ${access.grants.subscriptionEndsAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : "active"}`
                : ""}
            </p>
          </div>
          <div className={styles.join}>
            <span className="hint">
              Colleagues join your school with this code
              {v.teacher.isOrgAdmin ? "; you approve each one" : ""}.
            </span>
            <CopyCode code={v.org.joinCode} />
          </div>
        </section>
      </div>
    </div>
  );
}

/** What this teacher has: their plan, and which kits are activated. Always at the top of home. */
const QUOTE_STATUS: Record<string, string> = { sent: "Quote ready", po_received: "PO sent", approved: "Approved", cancelled: "Cancelled", refunded: "Refunded" };

function AccessStrip({ planName, planEnds, kits, school, quotes, reasons }: { reasons: { what: string; why: string; until: Date | null }[]; planName: string; planEnds: Date | null; kits: { slug: string; name: string; on: boolean; available: boolean }[]; school: string; quotes: { id: string; number: string; total: string; qty: number; status: string }[] }) {
  return (
    <section className={styles.access} aria-label="Your plan and kits">
      <div className={styles.accessPlan}>
        <span className={styles.accessLabel}>Your plan</span>
        <b>{planName}</b>
        <span className={styles.accessSub}>{planEnds ? `Until ${planEnds.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}` : "Kit lessons are always free"}</span>
        <Link href="/plans" className="text-link">
          {planEnds ? "Manage" : "See plans"}
        </Link>
        {reasons.length > 0 && (
          <details className={styles.why}>
            <summary>Why you have access</summary>
            <ul>
              {reasons.map((r, i) => (
                <li key={i}>
                  <b>{r.what}</b>: {r.why}
                  {r.until ? `, until ${r.until.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : ", for good"}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <div className={styles.accessKits}>
        <span className={styles.accessLabel}>Your kits</span>
        <ul>
          {kits.map((k) => (
            <li key={k.slug} data-on={k.on || undefined}>
              <span className={styles.kitDot} aria-hidden="true">
                {k.on ? <Icon name="check" size={14} /> : <Icon name="lock" size={13} />}
              </span>
              <span>
                <b>{k.name}</b>
                <small>{k.on ? "Activated" : k.available ? "Not activated" : "Coming soon"}</small>
              </span>
            </li>
          ))}
        </ul>
        <span className={styles.accessActions}>
          <Link href="/order" className="btn btn-sm btn-solid">
            Order kits for {school}
          </Link>
          <Link href="/redeem" className="btn btn-sm">
            Activate a kit
          </Link>
        </span>
        {quotes.length > 0 && (
          <ul className={styles.quotes}>
            {quotes.map((q) => (
              <li key={q.id}>
                <Link href={`/quotes/${q.id}`} className="text-link">
                  {q.number}
                </Link>{" "}
                · {q.qty} kits · {q.total} · <b>{QUOTE_STATUS[q.status] ?? q.status}</b>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
