import type { CSSProperties } from "react";
import { KitArt } from "@/components/kit/KitArt";
import { StatusPill } from "@/components/ui/Feedback";
import { Icon } from "@/components/ui/Icon";
import { BlueprintSwitch } from "./BlueprintSwitch";
import styles from "./landing.module.css";

/*
 * The landing page's signature piece: a schematic of how CurioCrate works, as four connected stations.
 * It explains the product at rest (every station is labelled), and picking a station shows the real thing a teacher
 * or student handles at that step.
 *
 * Built from radio buttons and CSS, with no script: it works before the page's JavaScript loads and with it turned
 * off, arrow keys move between stations, and screen readers announce "2 of 4". On a phone the four sheets simply
 * stack as a numbered list, which reads better than a shrunken diagram.
 */

const STATIONS = [
  { n: 1, label: "The kit", where: "on the desk", title: "A kit arrives with everything for the class.", text: "Open the box, find the code inside, and type it in once. That unlocks every lesson, lab and guide made for that kit." },
  { n: 2, label: "The lesson", where: "on the board", title: "Each lesson is ready to teach.", text: "Slides, a teacher guide, handouts and a short training video come with it. Switch a lesson on and your class can open it." },
  { n: 3, label: "The lab", where: "on Chromebooks", title: "Students join with a 6-letter code.", text: "No accounts to set up. They run the online lab beside the real kit and record what they see." },
  { n: 4, label: "The results", where: "on your dashboard", title: "You see who has started and who is done.", text: "One row per student, one column per lesson. Open any lab result to see the numbers behind it." },
] as const;

function Thing({ n }: { n: number }) {
  if (n === 1)
    return (
      <div className={`${styles.thing} ${styles.thingKit}`} data-cap="lum">
        <KitArt kit="luminol" />
        <span className={styles.thingCaption}>Luminol Forensics Kit · grades 6–8</span>
      </div>
    );
  if (n === 2)
    return (
      <div className={styles.thing}>
        <ul className={styles.miniList}>
          {[
            { t: "Predict: which swabs glow?", m: "Lesson · 35 min", on: true, icon: "instructions" },
            { t: "Screen the six wells", m: "Online lab · 20 min", on: true, icon: "lab" },
            { t: "Why luminol glows", m: "Video · 6 min", on: false, icon: "video" },
          ].map((r) => (
            <li key={r.t} data-cap="lum">
              <span className={styles.miniIcon}>
                <Icon name={r.icon} size={16} />
              </span>
              <span className={styles.miniText}>
                <strong>{r.t}</strong>
                <span>{r.m}</span>
              </span>
              <BlueprintSwitch initial={r.on} label={r.t} />
            </li>
          ))}
        </ul>
      </div>
    );
  if (n === 3)
    return (
      <div className={`${styles.thing} ${styles.thingJoin}`}>
        <span className={styles.joinAddr}>materials.curiocrate.org/join</span>
        <code className="sx-ticket">KQWMTR</code>
        <span className="sx-example">Example code</span>
        <span className={styles.seats} role="img" aria-label="24 of 35 students joined">
          {Array.from({ length: 35 }, (_, i) => (
            <span
              key={i}
              className={i < 24 ? styles.seatOn : undefined}
              style={i < 24 ? ({ "--i": i } as CSSProperties) : undefined}
            />
          ))}
        </span>
      </div>
    );
  return (
    <div className={styles.thing}>
      <table className={styles.miniTable}>
        <caption className="sr-only">Example results for three students</caption>
        <thead>
          <tr>
            <th scope="col">Student</th>
            <th scope="col">Predict</th>
            <th scope="col">Six-well screen</th>
          </tr>
        </thead>
        <tbody>
          {[
            ["Maya R.", "done", "done"],
            ["Leo T.", "done", "opened"],
            ["Ana G.", "opened", "todo"],
          ].map(([name, a, b]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>
                <StatusPill state={a as "done"} />
              </td>
              <td>
                <StatusPill state={b as "done"} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <span className="sx-example">Example students</span>
    </div>
  );
}

export function Blueprint() {
  return (
    <div className={`${styles.bp} rise-2`}>
      <p className={styles.bpTitle} id="bp-title">
        <span>How it fits together</span>
        <span className={styles.bpFig} aria-hidden="true">
          FIG. 1
        </span>
      </p>
      <div className={styles.rail} role="radiogroup" aria-labelledby="bp-title">
        {STATIONS.map((s) => (
          <label key={s.n} className={styles.node}>
            <input type="radio" name="bp-station" value={s.n} defaultChecked={s.n === 1} className={styles.nodeInput} />
            <span className={styles.nodeNum} aria-hidden="true">
              {s.n}
            </span>
            <span className={styles.nodeLabel}>{s.label}</span>
            <span className={styles.nodeWhere}>{s.where}</span>
          </label>
        ))}
      </div>
      <ol className={styles.sheets}>
        {STATIONS.map((s) => (
          <li key={s.n} className={styles.sheet} data-n={s.n}>
            <div className={styles.sheetCopy}>
              <span className={styles.sheetStep}>
                {s.label}, {s.where}
              </span>
              <h3 className={styles.sheetTitle}>{s.title}</h3>
              <p>{s.text}</p>
            </div>
            <Thing n={s.n} />
          </li>
        ))}
      </ol>
    </div>
  );
}
