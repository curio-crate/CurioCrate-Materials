import type { CSSProperties } from "react";
import Link from "next/link";
import { KitCatalog, type CatalogKit } from "@/components/kit/KitCatalog";
import { KitArt } from "@/components/kit/KitArt";
import { Icon } from "@/components/ui/Icon";
import { getViewer } from "@/lib/auth/viewer";
import { servesLabel } from "@/lib/pricing";
import { offerFor } from "@/lib/store";
import { CONTENT } from "@/content/lessons";
import { KITS } from "@/content/kits";
import { Blueprint } from "./Blueprint";
import styles from "./landing.module.css";

/*
 * The landing page: pictures and diagrams first, a few words each. The kit showroom sits right under the hero.
 * One primary action throughout: Get started. Nothing here is invented: no testimonials, counts or outcome claims.
 */
const FLOW: { icon: "box" | "key" | "users" | "chart"; title: string; text: string }[] = [
  { icon: "box", title: "Get the kit", text: "Arrives ready to use" },
  { icon: "key", title: "Activate it", text: "Lessons unlock" },
  { icon: "users", title: "Share a code", text: "Students join" },
  { icon: "chart", title: "See results", text: "Every student, live" },
];

export default async function HomePage(props: PageProps<"/">) {
  const sp = await props.searchParams;
  const viewer = await getViewer();
  const offers = await Promise.all(KITS.map((k) => (k.status === "available" ? offerFor(null, k.slug).catch(() => null) : null)));
  const kits: CatalogKit[] = KITS.map((k, i) => ({
    serves: offers[i] ? servesLabel(offers[i]!.sku.serves, offers[i]!.sku.servesSize) : "One kit = one student",
    slug: k.slug,
    name: k.name,
    shortName: k.shortName,
    gradeBand: k.gradeBand,
    tagline: k.tagline,
    description: k.description,
    available: k.status === "available",
    accent: k.accent,
    inTheBox: k.inTheBox,
    ngss: k.ngss,
    image: k.slug === "luminol" ? "/kits/luminol-flatlay.webp" : null,
    // Labs are counted on their own, not as lessons too.
    lessons: CONTENT.filter((c) => c.kit === k.slug && c.type !== "lab" && !("parent" in c && c.parent)).length,
    labs: CONTENT.filter((c) => c.kit === k.slug && c.type === "lab").length,
  }));
  return (
    <>
      <section className={styles.hero} aria-labelledby="hero-title">
        <div className={styles.heroInner}>
          <div className={styles.copy}>
            <p className={`${styles.kicker} rise`}>For science teachers, grades 4 to 10</p>
            <h1 id="hero-title" className={`${styles.display} ${styles.heroHeadline}`}>
              Science kits. Lessons built in.
            </h1>
            <p className={`${styles.lead} rise-3`}>Real labs in a box. Lessons, online labs and results, ready for your class.</p>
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

      <section className={`container-wide ${styles.kits}`} id="kits" aria-labelledby="kits-title">
        <p className="eyebrow">The kits</p>
        <h2 id="kits-title" className={styles.sectionTitle}>
          Everything in the box. Laid out.
        </h2>
        <KitCatalog kits={kits} signedIn={!!viewer} open={typeof sp.kit === "string" ? sp.kit : null} />
      </section>

      <section className={styles.how} id="how" aria-labelledby="how-title">
        <div className="container-wide">
          <p className="eyebrow">How it works</p>
          <h2 id="how-title" className={styles.sectionTitle}>
            Box to classroom
          </h2>
          <ol className={`${styles.flow} reveal`}>
            {FLOW.map((f, i) => (
              <li key={f.title} className={`${styles.flowNode} reveal`}>
                <span className={styles.nodeIcon} aria-hidden="true">
                  <Icon name={f.icon} size={28} />
                </span>
                <span className={styles.nodeN}>{i + 1}</span>
                <h3 className={styles.nodeTitle}>{f.title}</h3>
                <p className={styles.nodeText}>{f.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className={`container-wide ${styles.split}`} aria-label="What teachers and students see">
        <figure className={`${styles.screen} reveal`} style={{ "--stagger": 0 } as CSSProperties}>
          <div className={styles.screenTop} aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          <div className={styles.mockTeacher} aria-hidden="true">
            <span className={styles.mockTitle}>Period 3 Science</span>
            {["Ava", "Ben", "Cruz", "Dee"].map((n, i) => (
              <span key={n} className={styles.mockRow}>
                <span>{n}</span>
                {[0, 1, 2, 3].map((k) => {
                  const on = k <= (i + 1) % 4;
                  return <i key={k} data-on={on || undefined} style={on ? ({ "--i": i + k } as CSSProperties) : undefined} />;
                })}
              </span>
            ))}
          </div>
          <figcaption>
            <b>Teachers</b> switch lessons on and see who&rsquo;s done.
          </figcaption>
        </figure>
        <figure className={`${styles.screen} reveal`} style={{ "--stagger": 1 } as CSSProperties}>
          <div className={styles.screenTop} aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          <div className={styles.mockStudent} aria-hidden="true">
            <span className={styles.mockCode}>
              JOIN CODE <b>KQFMRT</b>
            </span>
            <span className={styles.mockNext}>Up next: Screen the six wells</span>
            <span className={styles.mockBtn}>Start</span>
          </div>
          <figcaption>
            <b>Students</b> type a code. No email, no account.
          </figcaption>
        </figure>
      </section>

      <section className={`container-wide ${styles.demoWrap}`} aria-labelledby="demo-title">
        <div className={`${styles.demo} reveal`} data-cap="lum">
          <div className={styles.demoCopy}>
            <p className={styles.demoKicker}>Luminol kit · 1 minute</p>
            <h2 id="demo-title" className={styles.demoTitle}>
              Find blood on a mopped floor
            </h2>
            <Link href="/demo" className="btn btn-white">
              Try the lab <Icon name="arrow" size={15} />
            </Link>
          </div>
          <div className={styles.demoArt}>
            <KitArt kit="luminol" />
          </div>
        </div>
      </section>

      <section className={`container-wide ${styles.trust}`} aria-label="Built for schools">
        <ul className={styles.trustGrid}>
          <li className="reveal" style={{ "--stagger": 0 } as CSSProperties}>
            <Icon name="shield" size={26} />
            <h3>Student data never sold</h3>
            <Link href="/privacy" className="text-link">
              Privacy
            </Link>
          </li>
          <li className="reveal" style={{ "--stagger": 1 } as CSSProperties}>
            <Icon name="ngss" size={26} />
            <h3>NGSS-aligned</h3>
          </li>
          <li className="reveal" style={{ "--stagger": 2 } as CSSProperties}>
            <Icon name="wifi" size={26} />
            <h3>Runs on Chromebooks</h3>
            <Link href="/schools/it" className="text-link">
              For IT
            </Link>
          </li>
        </ul>
      </section>

      <section className={`${styles.final} reveal`} aria-labelledby="final-title">
        <h2 id="final-title" className={styles.finalTitle}>
          Have a kit? Your lessons are waiting.
        </h2>
        <Link href="/signin?as=teacher" className="btn btn-white btn-lg">
          Get started <Icon name="arrow" size={16} />
        </Link>
      </section>
    </>
  );
}
