import Link from "next/link";
import { SigninForm } from "@/app/(site)/student/StudentForms";
import { Icon } from "@/components/ui/Icon";
import { enabledProviders, isTestMode, PROVIDERS } from "@/lib/auth/providers";
import { MAX_STUDENTS_PER_CLASS } from "@/lib/class-limits";
import { STUDENT_MIN_AGE } from "@/lib/terms";
import styles from "./signin.module.css";

const TEACHER_ERRORS: Record<string, string> = {
  signin_slow: "Too many sign-in attempts from this network. Wait ten minutes and try again.",
  state: "Your sign-in took too long or was opened in another tab. Please try again.",
  exchange: "We couldn't finish signing you in. Please try again.",
  cancelled: "Sign-in was cancelled.",
  provider: "That sign-in method isn't available.",
};
const STUDENT_ERRORS: Record<string, string> = {
  slow_down: "Lots of joins from this network right now. Wait a few minutes and try again.",
  code: "That code didn't work. Check it with your teacher and try again.",
  full: `That class is full (${MAX_STUDENTS_PER_CLASS} students). Ask your teacher.`,
  paused: "Your teacher has paused joining for that class. Ask your teacher.",
  signups_paused: "Joining new classes is paused right now. Ask your teacher.",
};

/**
 * The one way in. Two panels side by side: students type a class code, teachers use their school account.
 * `first` decides which panel leads (and comes first on a phone). Used by /signin and by /join, the short address
 * teachers say out loud.
 */
export function SignInPanels({ first, next, error, code, inClass }: { first: "student" | "teacher"; next: string; error?: string; code?: string; inClass?: { name: string } | null }) {
  const providers = enabledProviders();
  const anyTest = providers.some(isTestMode);
  const studentError = error && STUDENT_ERRORS[error];
  const teacherError = error && !studentError ? (TEACHER_ERRORS[error] ?? TEACHER_ERRORS.exchange) : null;

  const student = (
    <section className={`card ${styles.panel}`} aria-labelledby="student-title" key="student">
      <span className={styles.icon} aria-hidden="true">
        <Icon name="users" size={22} />
      </span>
      <h2 id="student-title" className="h3">
        I&apos;m a student
      </h2>
      {inClass && (
        <p className="alert alert-success" role="status">
          You&apos;re already in {inClass.name}.{" "}
          <Link href="/class" className="link">
            Go to my class
          </Link>
        </p>
      )}
      <form action="/join/check" method="get" className={styles.form}>
        {studentError && (
          <p className="alert alert-danger" role="alert" id="code-error">
            {studentError}
          </p>
        )}
        <div className="field">
          <label htmlFor="class-code" className="label">
            Class code
          </label>
          <input
            id="class-code"
            name="code"
            className="input input-code"
            required
            minLength={6}
            maxLength={8}
            pattern="[A-Za-z \-]{6,8}"
            title="6 letters"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            defaultValue={code}
            aria-describedby={studentError ? "code-error code-hint" : "code-hint"}
          />
          <span className="hint" id="code-hint">
            6 letters. Your teacher has it.
          </span>
        </div>
        <button type="submit" className="btn btn-solid btn-lg btn-block">
          Next <Icon name="arrow" size={16} />
        </button>
      </form>
      <details className={styles.more}>
        <summary>I have a student account</summary>
        <div className={styles.moreBody}>
          <SigninForm />
          <p className="hint">
            {STUDENT_MIN_AGE} or older and exploring on your own?{" "}
            <Link href="/student/signup" className="link">
              Create a free account
            </Link>
          </p>
        </div>
      </details>
    </section>
  );

  const teacher = (
    <section className={`card ${styles.panel}`} aria-labelledby="teacher-title" key="teacher">
      <span className={styles.icon} aria-hidden="true">
        <Icon name="school" size={22} />
      </span>
      <h2 id="teacher-title" className="h3">
        I&apos;m a teacher
      </h2>
      <p className="muted">Use your school account. New here? Signing in sets up your account.</p>
      {teacherError && (
        <p className="alert alert-danger" role="alert">
          {teacherError}
        </p>
      )}
      {!providers.length && (
        <p className="alert alert-warning" role="status">
          Teacher sign-in is being set up. Please check back soon.
        </p>
      )}
      <div className={styles.providers}>
        {providers.map((p) => (
          <a key={p} href={`/api/auth/${p}/start?next=${encodeURIComponent(next)}`} className={styles.provider}>
            {/* eslint-disable-next-line @next/next/no-img-element -- tiny static provider icon; the link text names the provider */}
            <img src={`/icons/${p}.svg`} alt="" width={24} height={24} />
            Continue with {PROVIDERS[p].label}
            {isTestMode(p) && <span className="badge badge-plain badge-sub">Test mode</span>}
            <span className={styles.providerArrow} aria-hidden="true">
              <Icon name="arrow" size={16} />
            </span>
          </a>
        ))}
      </div>
      {anyTest && <p className="hint">Test mode: sign-in keys are not set, so this uses the local test sign-in.</p>}
      <p className="hint">
        By continuing you agree to the{" "}
        <Link href="/terms#teachers" className="link">
          Terms of Use
        </Link>{" "}
        and{" "}
        <Link href="/privacy" className="link">
          Privacy Policy
        </Link>
        .
      </p>
    </section>
  );

  return <div className={styles.grid}>{first === "student" ? [student, teacher] : [teacher, student]}</div>;
}
