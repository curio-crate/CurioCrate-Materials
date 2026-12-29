import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Notice } from "@/components/ui/Notice";
import { ContentList, ContentRow } from "@/components/content/ContentBits";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { PageHead } from "@/components/ui/PageHead";
import { currentStudent } from "@/lib/classes";
import { contentHref, isShipped, listAllContent, listKits } from "@/lib/content";
import { learnerMayOpen } from "@/lib/guard";
import { currentLearner } from "@/lib/students";
import { deleteAccountAction } from "./actions";
import styles from "./student.module.css";
import { brand } from "@/config/brand";

export const metadata: Metadata = { title: "My learning" };

/** A free student account's home: the free student material of every kit, plus the class they're in (if any). */
export default async function StudentHome(props: PageProps<"/student">) {
  const me = await currentLearner();
  if (!me) redirect("/student/signin");
  const sp = await props.searchParams;
  const [kits, all, inClass] = await Promise.all([listKits(), listAllContent(), currentStudent()]);
  const open = all.filter((c) => !c.parentId && isShipped(c) && learnerMayOpen(c));
  const groups = [
    ...kits.map((k) => ({ kit: { id: k.id, slug: k.slug, name: k.name, accent: k.accent as string | undefined, gradeBand: k.gradeBand }, items: open.filter((c) => c.kitId === k.id) })),
    // Published Playground labs that don't belong to a kit
    { kit: { id: "labs", slug: "labs", name: "Labs without a kit", accent: undefined, gradeBand: "" }, items: open.filter((c) => !c.kitId && c.type === "lab") },
  ].filter((g) => g.items.length);

  return (
    <div className="container">
      <PageHead eyebrow={`Hi, ${me.nickname}`} size="h1" title="My learning" lead={`Free lessons, labs and videos from every ${brand.shortName} kit. Your teacher can unlock more in class.`} />
      {sp.welcome && (
        <p className="alert alert-success" role="status" style={{ marginBottom: 24 }}>
          Your account is ready. Pick anything below to start.
        </p>
      )}
      <Notice sp={sp} />

      <div className={styles.layout}>
        <div className={styles.main}>
          {groups.map(({ kit, items }) => (
            <section key={kit.id} className={styles.kit} aria-labelledby={`k-${kit.slug}`} data-cap={kit.accent}>
              <div className={styles.kitHead}>
                <h2 id={`k-${kit.slug}`} className={`h3 ${styles.kitName}`}>
                  <span className="sx-dot" aria-hidden="true" />
                  {kit.name}
                </h2>
                {kit.gradeBand && <span className="badge badge-plain">{kit.gradeBand}</span>}
              </div>
              <ContentList>
                {items.map((c) => (
                  <ContentRow key={c.id} item={c} href={contentHref(c)} state="open" />
                ))}
              </ContentList>
            </section>
          ))}
          {!groups.length && (
            <div className="sx-empty">
              <strong>Nothing free to explore yet.</strong>
              <span>New lessons are added through the year. If your teacher gave you a class code, join your class on the right.</span>
            </div>
          )}
        </div>

        <aside className={styles.aside} aria-label="Class and account">
          <div className="card card-pad-sm stack" style={{ gap: 12 }}>
            <h2 className="h4">My class</h2>
            {inClass ? (
              <>
                <p className="hint">You&apos;re in {inClass.c.name}.</p>
                <Link href="/class" className="btn btn-sm">
                  Open my class
                </Link>
              </>
            ) : (
              <form action="/api/join" method="post" className="stack" style={{ gap: 10 }}>
                <label htmlFor="class-code" className="hint">
                  Got a code from your teacher?
                </label>
                <input id="class-code" name="code" className="input input-code" required minLength={6} maxLength={8} autoComplete="off" placeholder="ABCDEF" />
                <button type="submit" className="btn btn-solid btn-sm">
                  Join class
                </button>
              </form>
            )}
          </div>
          <details className={`card card-pad-sm ${styles.account}`}>
            <summary className="h4">My account</summary>
            <p className="hint">
              Signed in as {me.email}. We store only your email, password (scrambled), nickname and birth year.
            </p>
            <form action={deleteAccountAction} className="stack" style={{ gap: 10 }}>
              <ConfirmButton title="Delete your account?" text="Your nickname, email and everything you saved are deleted. This can't be undone." confirmLabel="Delete my account" fields={{ confirm: "on" }}>
                Delete my account
              </ConfirmButton>
            </form>
          </details>
        </aside>
      </div>
    </div>
  );
}
