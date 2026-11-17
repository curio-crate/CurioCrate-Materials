import Link from "next/link";
import { KitArt } from "@/components/kit/KitArt";
import { Icon } from "@/components/ui/Icon";
import { MAX_CLASSES_PER_TEACHER, MAX_STUDENTS_PER_CLASS } from "@/lib/class-limits";
import { Blueprint } from "./Blueprint";
import styles from "./landing.module.css";

/*
 * The landing page. The first screen says what CurioCrate is, who it's for and what to do next, and the blueprint
 * beside it shows how the physical kit, the lessons, the online lab and the results connect.
 * One primary action throughout: Get started. Nothing here is invented: no testimonials, counts or outcome claims.
 */
export default function HomePage() {
  return (
    <>
      <section className={styles.hero} aria-labelledby="hero-title">
        <div className={styles.heroInner}>
          <div className={styles.copy}>
            <p className={`${styles.kicker} rise`}>For science teachers, grades 4 to 10</p>
            <h1 id="hero-title" className={`${styles.display} rise-2`}>
              Hands-on science kits, with the lessons built in.
            </h1>
            <p className={`${styles.lead} rise-3`}>Every CurioCrate kit comes with its lessons, online labs and teacher guide. Switch them on for your class, and see what each student did.</p>
            <div className={`${styles.ctas} rise-4`}>
              <Link href="/signin?as=teacher" className="btn btn-white btn-lg">
                Get started <Icon name="arrow" size={16} />
              </Link>
              <Link href="/demo" className="btn btn-on-blue btn-lg">
                Try a lab
              </Link>
            </div>
            <p className={`${styles.heroTrust} rise-4`}>
              <Icon name="shield" size={16} /> Student data is never sold or used for ads.
            </p>
          </div>
          <Blueprint />
        </div>
      </section>

      <section className={styles.how} id="how" aria-labelledby="how-title">
        <div className="container-wide">
          <p className="eyebrow">How it works</p>
          <h2 id="how-title" className={styles.sectionTitle}>
            From the box to the classroom in three steps
          </h2>
          <ol className={styles.steps}>
            <li className={`${styles.step} reveal`}>
              <h3 className={styles.stepTitle}>Activate your kit</h3>
              <p>Type the code from inside the kit box. Its lessons, labs, videos and teacher guide unlock for you.</p>
            </li>
            <li className={`${styles.step} reveal`}>
              <h3 className={styles.stepTitle}>Set up your class</h3>
              <p>
                Name it and you get a join code. Up to {MAX_CLASSES_PER_TEACHER} classes, {MAX_STUDENTS_PER_CLASS} students each.
              </p>
            </li>
            <li className={`${styles.step} reveal`}>
              <h3 className={styles.stepTitle}>Switch on a lesson</h3>
              <p>Students open it on any Chromebook. You see who has started and who is done.</p>
            </li>
          </ol>
        </div>
      </section>

      <section className={`container-wide ${styles.pair}`} aria-label="What teachers and students get">
        <div className={`${styles.tile} reveal`}>
          <span className={styles.tileIcon} aria-hidden="true">
            <Icon name="school" size={24} />
          </span>
          <h2 className={styles.tileTitle}>For teachers</h2>
          <ul className={styles.ticks}>
            <li>Every lesson comes with slides, a teacher guide, handouts and a short training video.</li>
            <li>One switch per lesson, per class. Students only see what you turn on.</li>
            <li>A results page shows each student&apos;s progress and lab numbers.</li>
            <li>Every lesson lists its NGSS performance expectations.</li>
          </ul>
        </div>
        <div className={`${styles.tile} reveal`}>
          <span className={styles.tileIcon} aria-hidden="true">
            <Icon name="users" size={24} />
          </span>
          <h2 className={styles.tileTitle}>For students</h2>
          <ul className={styles.ticks}>
            <li>Join with a 6-letter code. No account and no email.</li>
            <li>One page shows what to do next and what&apos;s done.</li>
            <li>Online labs run beside the real kit, in the browser.</li>
            <li>Built for school Chromebooks, keyboards and screen readers.</li>
          </ul>
        </div>
      </section>

      <section className={`container-wide ${styles.demoWrap}`} aria-labelledby="demo-title">
        <div className={`${styles.demo} reveal`} data-cap="lum">
          <div className={styles.demoCopy}>
            <p className={styles.demoKicker}>From the Luminol Forensics Kit</p>
            <h2 id="demo-title" className={styles.demoTitle}>
              Try a real lab
            </h2>
            <p className={styles.demoText}>Six tubes and a blackout sleeve. Find the faintest stain luminol can detect, right in your browser. No sign-in needed.</p>
            <Link href="/demo" className="btn btn-white">
              Try a lab <Icon name="arrow" size={15} />
            </Link>
          </div>
          <div className={styles.demoArt}>
            <KitArt kit="luminol" />
          </div>
        </div>
      </section>

      <section className={`container-wide ${styles.trust}`} aria-labelledby="trust-title">
        <h2 id="trust-title" className={styles.sectionTitle}>
          Built for schools
        </h2>
        <ul className={styles.trustGrid}>
          <li>
            <Icon name="shield" size={22} />
            <h3>Private by design</h3>
            <p>Student data is never sold, never used for ads and never used to train AI.</p>
            <Link href="/privacy" className="text-link">
              Read the Privacy Policy
            </Link>
          </li>
          <li>
            <Icon name="ngss" size={22} />
            <h3>NGSS-aligned</h3>
            <p>Each lesson names the performance expectations it covers, so planning is quick.</p>
            <Link href="/signin?as=teacher" className="text-link">
              See the lessons
            </Link>
          </li>
          <li>
            <Icon name="wifi" size={22} />
            <h3>Works on school devices</h3>
            <p>Tested on low-end Chromebooks and slow Wi-Fi, with a domain list for your IT team.</p>
            <Link href="/schools/it" className="text-link">
              For school IT
            </Link>
          </li>
        </ul>
      </section>

      <section className={styles.final} aria-labelledby="final-title">
        <h2 id="final-title" className={styles.finalTitle}>
          Have a kit? Your lessons are waiting.
        </h2>
        <p>Sign in with your school account. It takes about a minute.</p>
        <Link href="/signin?as=teacher" className="btn btn-white btn-lg">
          Get started <Icon name="arrow" size={16} />
        </Link>
      </section>
    </>
  );
}
