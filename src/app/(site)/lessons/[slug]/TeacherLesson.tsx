import { cookies } from "next/headers";
import Link from "next/link";
import { NgssTags } from "@/components/content/ContentBits";
import { LessonBlocks } from "@/components/content/LessonBlocks";
import type { Block } from "@/db/schema";
import { answersAction, shareAction, taughtAction } from "@/app/(site)/teach/actions";
import type { TeacherViewer } from "@/lib/auth/viewer";
import { classesFor } from "@/lib/classes";
import { childrenOf, getContent, getContentById, type ContentItem } from "@/lib/content";
import { features } from "@/lib/features";
import { computeMaterials, RUN_LESSON } from "@/lib/school-orders";
import { dollars } from "@/lib/store";
import { classSizes, unitFor } from "@/lib/teach";
import { LAST_CLASS_COOKIE } from "@/lib/teacher-ui";
import { viewerAccess } from "@/lib/viewer-grants";
import { LessonExtras } from "./LessonExtras";
import { Presenter, type Slide } from "./Presenter";
import { CurieOnPage } from "@/components/curie/CurieOnPage";
import { addRefillsAction } from "./teacher-actions";
import styles from "./teacher-lesson.module.css";

type Kit = { id: string; slug: string; name: string; shortName: string };
const TABS = [
  ["teach", "Teach"],
  ["prep", "Prep"],
  ["answers", "Answers"],
] as const;

/** Slides for Present, straight from the lesson: title, safety, each step, each question for the class. */
export function slidesFor(item: Pick<ContentItem, "title" | "summary" | "body">): Slide[] {
  const out: Slide[] = [{ kind: "title", heading: item.title, text: item.summary }];
  for (const b of item.body) {
    if (b.type === "callout" && b.tone === "safety") out.push({ kind: "safety", heading: b.title, text: b.text });
    if (b.type === "steps") b.items.forEach((t, i) => out.push({ kind: "step", n: i + 1, heading: t, text: "" }));
    if (b.type === "explain") out.push({ kind: "ask", heading: b.prompt, text: "" });
  }
  return out;
}

/*
 * The lesson page for teachers on the new view (docs/TEACHER_AUDIT.md §4): one primary button (Present), a quiet
 * "Share with class", and three tabs. Prep works out what the classes need from the school's stock; Answers holds the
 * answer key and the one switch that shows students the unit's reveal.
 */
export async function TeacherLesson({ item, kit, v, sp }: { item: ContentItem; kit: Kit; v: TeacherViewer; sp: Record<string, string | string[] | undefined> }) {
  const [access, mine, jar, children] = await Promise.all([viewerAccess(), classesFor(v.teacher.id), cookies(), childrenOf(item.id)]);
  const list = [...mine].reverse();
  const want = typeof sp.class === "string" ? sp.class : jar.get(LAST_CLASS_COOKIE)?.value;
  const cls = list.find((r) => r.c.id === want)?.c ?? list[0]?.c ?? null;
  const unit = await unitFor(kit, cls?.id ?? null, access.grants);
  const me = unit.lessons.find((l) => l.id === item.id);
  const tab = (TABS.find(([k]) => k === sp.tab)?.[0] ?? "teach") as (typeof TABS)[number][0];
  const href = (t: string) => `/lessons/${item.slug}?${new URLSearchParams({ ...(cls ? { class: cls.id } : {}), tab: t })}`;

  const say = item.body.filter((b) => b.type === "explain" || (b.type === "callout" && (b.tone === "teacher" || b.tone === "tip")));
  const doBlocks = item.body.filter((b) => !say.includes(b) && !(b.type === "callout" && b.tone === "safety") && b.type !== "materials");
  const safety = item.body.filter((b): b is Extract<Block, { type: "callout" }> => b.type === "callout" && b.tone === "safety");
  const materials = item.body.filter((b) => b.type === "materials").flatMap((b) => ("items" in b ? b.items : []));
  const labs = me?.extraIds.length ? await Promise.all(me.extraIds.map((id) => getContentById(id))) : [];
  const training = await getContent(`${kit.slug}-training-walkthrough`);
  const guide = await getContent(`${kit.slug}-teacher-guide`);
  const printables = children.filter((c) => c.type === "pdf" || c.type === "manual");

  return (
    <div className={styles.wrap}>
      <CurieOnPage />
      <header className={styles.head}>
        <p className={styles.kicker}>
          <Link href={cls ? `/teach?class=${cls.id}` : "/teach"}>{kit.shortName}</Link>
          {item.section && <span> · {item.section}</span>}
          {item.minutes && <span> · {item.minutes} min</span>}
          {cls && list.length > 1 && (
            <span className={styles.classPick}>
              {" · for "}
              {list.map((r) => (
                <Link key={r.c.id} href={`/lessons/${item.slug}?class=${r.c.id}&tab=${tab}`} aria-current={r.c.id === cls.id ? "true" : undefined}>
                  {r.c.name}
                </Link>
              ))}
            </span>
          )}
        </p>
        <h1 className={styles.title}>{item.title}</h1>
        <div className={styles.actions}>
          <Presenter slides={slidesFor(item)} title={item.title} />
          {cls && me && (
            <>
              <form action={shareAction}>
                <input type="hidden" name="class" value={cls.id} />
                <input type="hidden" name="lesson" value={item.id} />
                <input type="hidden" name="on" value={me.status === "not_started" ? "1" : "0"} />
                <button type="submit" className={styles.quiet}>
                  {me.status === "not_started" ? `Share with ${cls.name}` : `Shared with ${cls.name} · Unshare`}
                </button>
              </form>
              <form action={taughtAction}>
                <input type="hidden" name="class" value={cls.id} />
                <input type="hidden" name="lesson" value={item.id} />
                <input type="hidden" name="on" value={me.status === "done" ? "0" : "1"} />
                <button type="submit" className={styles.quiet}>
                  {me.status === "done" ? "Taught ✓ · Undo" : "Mark as taught"}
                </button>
              </form>
            </>
          )}
        </div>
      </header>

      <nav className={styles.tabs} role="tablist" aria-label="Lesson">
        {TABS.map(([k, label]) => (
          <Link key={k} href={href(k)} role="tab" aria-selected={tab === k} className={styles.tab} scroll={false}>
            {label}
          </Link>
        ))}
      </nav>

      <div role="tabpanel" className={styles.panel} id={tab}>
        {tab === "teach" && (
          <div className={styles.teach}>
            <section>
              <h2 className={styles.h}>Do</h2>
              <LessonBlocks blocks={doBlocks} />
              {labs.filter(Boolean).map((lab) => (
                <p key={lab!.id} className={styles.lab}>
                  Online lab: <Link href={`/labs/${lab!.labSlug}`}>{lab!.title}</Link> · students open it once you share this lesson.
                </p>
              ))}
            </section>
            <section className={styles.say}>
              <h2 className={styles.h}>Say and ask</h2>
              {say.length ? <LessonBlocks blocks={say} /> : <p className="muted">No talking points for this lesson.</p>}
            </section>
          </div>
        )}

        {tab === "prep" && <Prep item={item} kitSlug={kit.slug} v={v} cls={cls} materials={materials} safety={safety} sp={sp} back={href("prep")} />}

        {tab === "answers" && (
          <div className={styles.answers}>
            {unit.answerKeyId ? <AnswerKey id={unit.answerKeyId} /> : <p className="muted">This unit has no answer key.</p>}
            {say.some((b) => b.type === "callout" && b.tone === "teacher") && <LessonBlocks blocks={say.filter((b) => b.type === "callout" && b.tone === "teacher")} />}
            {cls && unit.answerKeyId && <RevealSwitch classId={cls.id} className={cls.name} keyId={unit.answerKeyId} />}
          </div>
        )}
      </div>

      <div className={styles.more}>
        {!!item.ngss.length && (
          <details>
            <summary>Standards</summary>
            <NgssTags codes={item.ngss} />
          </details>
        )}
        {training && (
          <details>
            <summary>Teacher training video</summary>
            <p>
              <Link href={`/lessons/${training.slug}`}>{training.title}</Link>
            </p>
          </details>
        )}
        {(printables.length > 0 || guide) && (
          <details>
            <summary>Printables</summary>
            <ul>
              {printables.map((c) => (
                <li key={c.id}>
                  <a href={`/api/files/${c.slug}`}>{c.title}</a>
                </li>
              ))}
              {guide && (
                <li>
                  <Link href={`/lessons/${guide.slug}`}>{guide.title}</Link>
                </li>
              )}
            </ul>
          </details>
        )}
        <details>
          <summary>Share and download</summary>
          <LessonExtras slug={item.slug} contentId={item.id} title={item.title} lms={features.lms} />
        </details>
      </div>
    </div>
  );
}

async function Prep({ item, kitSlug, v, cls, materials, safety, sp, back }: { item: ContentItem; kitSlug: string; v: TeacherViewer; cls: { id: string; name: string } | null; materials: string[]; safety: Extract<Block, { type: "callout" }>[]; sp: Record<string, string | string[] | undefined>; back: string }) {
  const usesRun = RUN_LESSON[kitSlug] === item.slug;
  const sizes = usesRun ? await classSizes(v.teacher.id) : [];
  const all = usesRun && v.org ? await computeMaterials(v.org.id, item.slug, sizes.map((s) => s.students)) : null;
  const assumed = sizes.some((s) => s.assumed);
  const cart = typeof sp.cart === "string" ? sp.cart : null;
  return (
    <div className={styles.prep} id="prep">
      {cart === "added" && (
        <p className="alert alert-success" role="status">
          {sp.merged === "1" ? `Combined with the line already there: ${sp.n}` : `Added ${sp.n}`} {String(sp.what ?? "refills")} in the school cart. <Link href="/orders">See the cart</Link>
        </p>
      )}
      {cart === "none" && <p className="alert alert-success">Your school has enough for this. Nothing to order.</p>}
      {cart === "clash" && (
        <form action={addRefillsAction} className="alert alert-warning">
          <p style={{ margin: "0 0 8px" }}>
            {sp.by || "Someone"} already put {sp.have} {String(sp.what ?? "refills")} in the school cart. You need {sp.want}.
          </p>
          <input type="hidden" name="lesson" value={item.slug} />
          <input type="hidden" name="scope" value={String(sp.scope ?? "all")} />
          <input type="hidden" name="back" value={back} />
          <button name="merge" value="add" className="btn btn-sm">
            Add mine to it ({Number(sp.have) + Number(sp.want)})
          </button>{" "}
          <button name="merge" value="larger" className="btn btn-sm">
            Keep the larger ({Math.max(Number(sp.have), Number(sp.want))})
          </button>
        </form>
      )}
      {cart === "error" && <p className="alert alert-danger">{String(sp.msg ?? "Something went wrong.")}</p>}

      <div className={styles.prepGrid}>
        <section>
          <h2 className={styles.h}>What you need</h2>
          {usesRun && all ? (
            <>
              <p>
                {sizes.length} {sizes.length === 1 ? "class" : "classes"}, {all.students} students{assumed ? " (30 a class where nobody has joined yet)" : ""}: {all.runsNeeded} runs. Your school has enough for {all.runsLeft}.
              </p>
              {all.order ? (
                <form action={addRefillsAction}>
                  <input type="hidden" name="lesson" value={item.slug} />
                  <input type="hidden" name="scope" value="all" />
                  <input type="hidden" name="back" value={back} />
                  {all.order.item === "kit" && <p className="muted" style={{ marginTop: 0 }}>Your school has no kits yet. Each kit is one student&apos;s first run.</p>}
                  <button type="submit" className="btn btn-solid">
                    Add {all.order.quantity} {all.order.item === "kit" ? "kits" : "refills"} for all my classes to the school cart
                  </button>
                  {all.order.unitCents != null && (
                    <span className={styles.price}>
                      {" "}
                      {dollars(all.order.unitCents)} each · {dollars(all.totalCents)}
                    </span>
                  )}
                </form>
              ) : (
                <p className={styles.ok}>Enough for all your classes.</p>
              )}
              {cls && sizes.length > 1 && (
                <form action={addRefillsAction} className={styles.oneClass}>
                  <input type="hidden" name="lesson" value={item.slug} />
                  <input type="hidden" name="scope" value={cls.id} />
                  <input type="hidden" name="back" value={back} />
                  <button type="submit" className={styles.quiet}>
                    Just {cls.name}
                  </button>
                </form>
              )}
            </>
          ) : (
            <p className="muted">This lesson doesn&apos;t use up any kit supplies.</p>
          )}
          {materials.length > 0 && (
            <>
              <h3 className={styles.h3}>You&apos;ll need</h3>
              <ul className={styles.check}>
                {materials.map((m) => (
                  <li key={m}>
                    <label>
                      <input type="checkbox" /> {m}
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
        {safety.length > 0 && (
          <section>
            <LessonBlocks blocks={safety} />
          </section>
        )}
      </div>
    </div>
  );
}

async function AnswerKey({ id }: { id: string }) {
  const key = await getContentById(id);
  if (!key) return null;
  return (
    <section>
      <h2 className={styles.h}>{key.title}</h2>
      <LessonBlocks blocks={key.body.filter((b) => !(b.type === "callout" && b.tone === "teacher"))} />
    </section>
  );
}

async function RevealSwitch({ classId, className, keyId }: { classId: string; className: string; keyId: string }) {
  const { isAssigned } = await import("@/lib/classes");
  const on = await isAssigned(classId, [keyId]);
  return (
    <form action={answersAction} className={styles.reveal}>
      <input type="hidden" name="class" value={classId} />
      <input type="hidden" name="key" value={keyId} />
      <input type="hidden" name="on" value={on ? "0" : "1"} />
      <p>{on ? `${className} can see the reveal in the online lab.` : `${className} can't see the reveal yet. Show it once the class has pooled its data (A.4).`}</p>
      <button type="submit" className="btn">
        {on ? "Hide the reveal" : "Show students the reveal"}
      </button>
    </form>
  );
}
