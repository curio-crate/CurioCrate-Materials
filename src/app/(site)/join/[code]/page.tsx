import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { PageHead } from "@/components/ui/PageHead";
import { MAX_STUDENTS_PER_CLASS } from "@/lib/class-limits";
import { currentStudent, lookupClass, normalizeClassCode } from "@/lib/classes";
import styles from "@/app/(site)/(account)/signin/signin.module.css";

export const metadata: Metadata = { title: "Join your class", robots: { index: false } };

/**
 * Step 2 of joining, and where a class's join link and QR code land: shows which class the code belongs to before the
 * student commits, so a mistyped code can't put them in someone else's class.
 */
export default async function JoinConfirmPage(props: PageProps<"/join/[code]">) {
  const [{ code: raw }, sp] = await Promise.all([props.params, props.searchParams]);
  const code = normalizeClassCode(decodeURIComponent(raw));
  const cls = await lookupClass(code);
  if (!cls) redirect(`/join?error=code${code ? `&code=${code}` : ""}`);
  const st = await currentStudent();
  if (st?.c.id === cls.id) redirect("/class");

  return (
    <div className="container">
      <PageHead center size="h1" eyebrow="Students" title="Is this your class?" />
      <form action="/api/join" method="post" className={`card ${styles.panel} ${styles.confirm}`}>
        <input type="hidden" name="code" value={cls.code} />
        <div>
          <p className={styles.className} data-testid="join-class-name">
            {cls.name}
          </p>
          <p className="muted">Teacher: {cls.teacherName}</p>
        </div>
        {cls.paused ? (
          <p className="alert alert-warning" role="status">
            Your teacher has paused joining for this class. Ask your teacher to open it again.
          </p>
        ) : cls.full ? (
          <p className="alert alert-warning" role="status">
            This class is full ({MAX_STUDENTS_PER_CLASS} students). Ask your teacher.
          </p>
        ) : (
          <>
            {sp.error === "name" && (
              <p className="alert alert-danger" role="alert" id="name-error">
                Type your first name and the first letter of your last name. Letters only.
              </p>
            )}
            {cls.asksName ? (
              <fieldset className={styles.form} style={{ border: 0, padding: 0 }}>
                <legend className="sr-only">Your name</legend>
                <div className={styles.nameRow}>
                  <div className="field">
                    <label htmlFor="first" className="label">
                      First name
                    </label>
                    <input id="first" name="first" className="input" required maxLength={20} autoComplete="given-name" autoCapitalize="words" aria-describedby="name-hint" />
                  </div>
                  <div className="field">
                    <label htmlFor="initial" className="label">
                      Last initial
                    </label>
                    <input id="initial" name="initial" className="input" required maxLength={1} autoComplete="off" autoCapitalize="characters" aria-describedby="name-hint" />
                  </div>
                </div>
                <span className="hint" id="name-hint">
                  Only your teacher sees this. Don&apos;t type your full last name.
                </span>
              </fieldset>
            ) : (
              <p className="hint">You&apos;ll get a nickname like “Curious Otter”. No name or email needed.</p>
            )}
            <button type="submit" className="btn btn-solid btn-lg btn-block">
              Join class <Icon name="arrow" size={16} />
            </button>
          </>
        )}
        <p className="hint">
          Not your class?{" "}
          <Link href="/join" className="link">
            Type a different code
          </Link>
        </p>
      </form>
    </div>
  );
}
