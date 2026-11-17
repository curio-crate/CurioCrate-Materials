import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Checklist } from "@/components/ui/Checklist";
import { CodeDisplay } from "@/components/ui/CodeDisplay";
import { DemoBanner, EmptyState, ErrorState, Flash, ProgressBar, Skeleton, StatusPill } from "@/components/ui/Feedback";
import { Icon } from "@/components/ui/Icon";
import { LessonCard } from "@/components/ui/LessonCard";
import { QrCode } from "@/components/ui/QrCode";
import { Tabs } from "@/components/ui/Tabs";
import { ToastDemo } from "./ToastDemo";
import styles from "./styleguide.module.css";

export const metadata: Metadata = { title: "Style guide", robots: { index: false } };

const SWATCHES = ["--sx-brand", "--sx-fill", "--sx-accent", "--sx-heading", "--sx-text", "--sx-muted", "--sx-bg", "--sx-surface", "--sx-surface-2", "--sx-sunken", "--sx-sky", "--sx-border", "--sx-border-strong", "--sx-navy", "--sx-bp-bg", "--sx-success", "--sx-warning", "--sx-danger", "--sx-cap-lum", "--sx-cap-blue", "--sx-cap-gold"];
const SPACE = ["--sx-1", "--sx-2", "--sx-3", "--sx-4", "--sx-5", "--sx-6", "--sx-8", "--sx-10", "--sx-14", "--sx-18", "--sx-24"];
const RADII = ["--sx-r-xs", "--sx-r-sm", "--sx-r-md", "--sx-r-lg", "--sx-r-xl"];
const lesson = { title: "Find your limit: serial dilution lab", summary: "Dilute a sample five times and find the faintest stain luminol can still detect.", type: "lab", typeLabel: "Online lab", minutes: 20, kitName: "Luminol", cap: "lum", ngss: ["MS-PS1-2"], href: "/styleguide" };

function Block({ title, children }: { title: string; children: ReactNode }) {
  const id = title.toLowerCase().replace(/[^a-z]+/g, "-");
  return (
    <section className={styles.block} aria-labelledby={id}>
      <h2 id={id} className="h3">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Every shared component in every state. Not linked from the site; switch Light / Dark in the footer to check both. */
export default async function StyleGuidePage() {
  return (
    <div className="container-wide">
      <header className="page-head">
        <span className="eyebrow">Design system</span>
        <h1 className="h1">Style guide</h1>
        <p className="lead">Every token and shared component the teacher and student pages are built from. Use the Appearance buttons in the footer to check light and dark.</p>
      </header>

      <Block title="Color">
        <ul className={styles.swatches}>
          {SWATCHES.map((t) => (
            <li key={t}>
              <span style={{ background: `var(${t})` }} />
              <code>{t}</code>
            </li>
          ))}
        </ul>
      </Block>

      <Block title="Type">
        <p className="display">Display 54</p>
        <p className="h1">Heading 1</p>
        <p className="h2">Heading 2</p>
        <p className="h3">Heading 3</p>
        <p className="h4">Heading 4</p>
        <p className="lead">Lead: Lexend, built for reading ease.</p>
        <p>Body 16. Students switch on what each class sees.</p>
        <p className="muted">Muted secondary text.</p>
        <p className="eyebrow">Eyebrow</p>
      </Block>

      <Block title="Spacing and radius">
        <ul className={styles.space}>
          {SPACE.map((t) => (
            <li key={t}>
              <span style={{ width: `var(${t})` }} />
              <code>{t}</code>
            </li>
          ))}
        </ul>
        <ul className={styles.radii}>
          {RADII.map((t) => (
            <li key={t} style={{ borderRadius: `var(${t})` }}>
              <code>{t.replace("--sx-r-", "")}</code>
            </li>
          ))}
        </ul>
      </Block>

      <Block title="Buttons">
        <div className={styles.row}>
          <button className="btn btn-solid btn-lg">Primary large</button>
          <button className="btn btn-solid">Primary</button>
          <button className="btn">Secondary</button>
          <button className="btn btn-ghost">Quiet</button>
          <button className="btn btn-danger">Danger</button>
          <button className="btn btn-sm">Small</button>
          <button className="btn btn-solid" disabled>
            Disabled
          </button>
          <button className="btn btn-solid" aria-busy="true">
            Saving…
          </button>
        </div>
        <p className="hint">One primary button per page. A ledge (solid bottom edge) means it can be pressed.</p>
      </Block>

      <Block title="Form fields">
        <div className={styles.twoUp}>
          <div className="field">
            <label className="label" htmlFor="sg-name">
              Class name
            </label>
            <input id="sg-name" className="input" defaultValue="Period 3 Science" />
            <span className="hint">Students see this when they join.</span>
          </div>
          <div className="field">
            <label className="label" htmlFor="sg-err">
              Class code
            </label>
            <input id="sg-err" className="input input-code" defaultValue="ABC" aria-invalid="true" aria-describedby="sg-err-msg" />
            <span className="hint" id="sg-err-msg" style={{ color: "var(--sx-danger)" }}>
              A class code has 6 letters.
            </span>
          </div>
        </div>
        <div className={styles.row}>
          <button type="button" className="sx-switch" aria-pressed="true" aria-label="Example switch, on" />
          <button type="button" className="sx-switch" aria-pressed="false" aria-label="Example switch, off" />
          <div className="sx-chips">
            <button type="button" className="sx-chip" aria-pressed="true">
              All
            </button>
            <button type="button" className="sx-chip" aria-pressed="false">
              Lessons
            </button>
            <button type="button" className="sx-chip" aria-pressed="false">
              Online labs
            </button>
          </div>
        </div>
      </Block>

      <Block title="Codes and sharing">
        <div className={styles.row}>
          <CodeDisplay code="KQWMTR" testId="sg-code" />
          <CodeDisplay code="KQWMTR" size="lg" testId="sg-code-lg" />
          <QrCode value="https://materials.curiocrate.org/join/KQWMTR" size={120} label="Example QR code for joining a class" />
        </div>
      </Block>

      <Block title="Lesson cards">
        <div className={styles.stack}>
          <LessonCard item={lesson} cta="Open" />
          <LessonCard item={lesson} state="assigned" />
          <LessonCard item={lesson} state="opened" cta="Continue" />
          <LessonCard item={lesson} state="done" />
          <LessonCard item={lesson} state="locked" />
          <LessonCard item={lesson} size="big" cta="Start" />
        </div>
      </Block>

      <Block title="Tabs">
        <Tabs label="Example tabs" base="/styleguide" current="lessons" tabs={[{ id: "lessons", label: "Lessons", count: 4 }, { id: "students", label: "Students", count: 24 }, { id: "results", label: "Results" }, { id: "settings", label: "Settings" }]} />
      </Block>

      <Block title="Progress and status">
        <div className={styles.twoUp}>
          <ProgressBar done={3} total={5} />
          <div className={styles.row}>
            <StatusPill state="todo" />
            <StatusPill state="opened" />
            <StatusPill state="done" />
            <span className="badge badge-free">Free</span>
            <span className="badge badge-kit">Kit</span>
          </div>
        </div>
      </Block>

      <Block title="First-run checklist">
        <Checklist
          title="Get your first class working"
          steps={[
            { title: "Activate your kit", text: "The code is inside the kit box.", done: true, href: "/styleguide", cta: "Activate" },
            { title: "Create a class", text: "Each class gets its own join code.", done: false, href: "/styleguide", cta: "Create a class" },
            { title: "Share the code", text: "Students type it at materials.curiocrate.org/join.", done: false, href: "/styleguide", cta: "Share" },
          ]}
        />
      </Block>

      <Block title="Messages">
        <div className={styles.stack}>
          <Flash ok="Class created. Share the code with your students." />
          <Flash err="That code didn't work. Check it and try again." />
          <p className="alert alert-warning" role="status">
            Your school admin hasn&apos;t approved you yet.
          </p>
          <DemoBanner />
          <ToastDemo />
        </div>
      </Block>

      <Block title="Empty, loading and error states">
        <div className={styles.threeUp}>
          <EmptyState
            title="No classes yet."
            action={
              <button className="btn btn-sm btn-solid">
                <Icon name="plus" size={15} /> Create your first class
              </button>
            }
          >
            Each class gets a join code for your students.
          </EmptyState>
          <Skeleton rows={3} height={56} />
          <ErrorState title="We couldn't load your results." action={<button className="btn btn-sm">Try again</button>}>
            Check your connection. Nothing was lost.
          </ErrorState>
        </div>
      </Block>

      <Block title="Table">
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Example table">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Student</th>
                <th scope="col">Predict: what will glow?</th>
                <th scope="col">Find your limit</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Maya R.</th>
                <td>
                  <StatusPill state="done" />
                </td>
                <td>
                  <StatusPill state="opened" />
                </td>
              </tr>
              <tr>
                <th scope="row">Curious Otter</th>
                <td>
                  <StatusPill state="done" />
                </td>
                <td>
                  <StatusPill state="todo" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Block>
    </div>
  );
}
