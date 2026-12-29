import type { Metadata } from "next";
import Link from "next/link";
import { DemoBanner } from "@/components/ui/Feedback";
import { Icon } from "@/components/ui/Icon";
import { PageHead } from "@/components/ui/PageHead";
import { DemoLab } from "./DemoLab";
import styles from "./demo.module.css";
import { brand } from "@/config/brand";

export const metadata: Metadata = { title: "Demo lab", description: `Try a ${brand.shortName} online lab. A demo: no account needed, nothing saved.` };

// The site's one demo. Open to everyone, no sign-in. It is marked as a demo at the top, in the page title and in the
// browser tab, so it can't be mistaken for a class's real results.
export default function DemoPage() {
  return (
    <>
      <DemoBanner>Nothing you do here is saved. In a real class, each student&apos;s results go to their teacher.</DemoBanner>
      <div className="container-wide" data-cap="lum">
        <PageHead eyebrow="Demo lab · Luminol Forensics Kit · Case LMN-2026 · grades 6–8" size="h1" title="Somebody mopped. Find something anyway." lead="A museum break-in, three people with keys, and six swabs from a washed floor. Run the control, screen every well in the dark, and work out who fits the evidence. The same case a class runs, page for page with the Field Manual." />
        <DemoLab />
        <section className={`card ${styles.cta} reveal`} aria-labelledby="demo-next">
          <div>
            <h2 id="demo-next" className="h3">
              Every kit has lessons like this.
            </h2>
            <p className="muted">
              Sign in to set up your classes and activate your kit. Students:{" "}
              <Link href="/join" className="link">
                join your class with a code
              </Link>
              .
            </p>
          </div>
          <Link href="/signin?as=teacher" className="btn btn-solid">
            Get started <Icon name="arrow" size={15} />
          </Link>
        </section>
      </div>
    </>
  );
}
