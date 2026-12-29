"use client";

/*
 * The case pages: the Field Manual's story spreads and the paper-and-pencil parts of the case (predictions, the class
 * board, the timeline grid, Evidence Locker 3, the certificate), laid out like the printed book. Text is the manual's.
 */
import type { ReactNode } from "react";
import { Box, Fig, fk, Stamp } from "../fieldkit/Chrome";
import { Portrait } from "../fieldkit/portraits";
import { classBoard, GRID_FACTS, GRID_ROWS, majority, RATING, SUSPECTS, TIMELINE, WELL_SPOTS, YOUR_GROUP, type State, type Suspect } from "./case";
import pg from "./pages.module.css";

export function Page({ eyebrow, title, children, wide }: { eyebrow: string; title: string; children: ReactNode; wide?: boolean }) {
  return (
    <article className={pg.page} data-wide={wide || undefined}>
      <p className={fk.eyebrow}>{eyebrow}</p>
      <h2 className={`${fk.h} ${pg.title}`}>{title}</h2>
      <div className={pg.body}>{children}</div>
    </article>
  );
}

/** Gallery 3 from above, with the six swab points (manual p. 19, Fig. 13). */
export function SceneMap({ highlight = [], onToggle, picked = [] }: { highlight?: number[]; onToggle?: (n: number) => void; picked?: number[] }) {
  const pts: Record<number, [number, number]> = { 1: [300, 150], 2: [410, 250], 3: [520, 70], 4: [70, 250], 5: [640, 200], 6: [140, 345] };
  return (
    <svg viewBox="0 0 720 400" className={pg.map} role={onToggle ? "group" : "img"} aria-label="Gallery 3 from above, with six swab points">
      <rect x="10" y="10" width="700" height="380" fill="#fbfaf5" stroke="#121a1d" strokeWidth="3" />
      {/* rooms */}
      <rect x="180" y="40" width="390" height="300" fill="#e1efec" stroke="#121a1d" strokeWidth="2.5" />
      <text x="375" y="325" textAnchor="middle" className={pg.mapRoom}>
        GALLERY 3 · MINERALOGY
      </text>
      <rect x="590" y="40" width="110" height="300" fill="#f1efe8" stroke="#121a1d" strokeWidth="2" />
      <text x="645" y="325" textAnchor="middle" className={pg.mapSmall}>
        GALLERY 2
      </text>
      <rect x="20" y="40" width="140" height="190" fill="#f1efe8" stroke="#121a1d" strokeWidth="2" />
      <text x="90" y="62" textAnchor="middle" className={pg.mapSmall}>
        MAIN ENTRANCE
      </text>
      <rect x="40" y="300" width="200" height="70" fill="#f1efe8" stroke="#121a1d" strokeWidth="2" />
      <text x="140" y="365" textAnchor="middle" className={pg.mapSmall}>
        FRONT DESK
      </text>
      {/* display case, smashed */}
      <rect x="260" y="120" width="80" height="60" fill="#fff" stroke="#121a1d" strokeWidth="2.5" />
      <path d="M268 128 L300 160 L285 175 M300 160 L332 130" stroke="#a3261b" strokeWidth="2" fill="none" />
      <text x="300" y="112" textAnchor="middle" className={pg.mapSmall}>
        DISPLAY CASE
      </text>
      {/* glass */}
      {[
        [350, 200],
        [362, 214],
        [340, 222],
        [450, 160],
        [462, 172],
      ].map(([x, y], i) => (
        <path key={i} d={`M${x} ${y} l8 -6 l4 10 z`} fill="#fff" stroke="#121a1d" strokeWidth="1.2" />
      ))}
      {/* bucket and mop trail */}
      <circle cx="410" cy="270" r="16" fill="#fff" stroke="#121a1d" strokeWidth="2.5" />
      <text x="410" y="300" textAnchor="middle" className={pg.mapSmall}>
        BUCKET
      </text>
      <path d="M215 290 C300 240 380 300 470 250 C520 222 540 120 520 60" stroke="#2f7f86" strokeWidth="3" strokeDasharray="8 7" fill="none" />
      <text x="470" y="290" className={pg.mapNote}>
        MOPPED LAST NIGHT
      </text>
      {/* staff door */}
      <rect x="495" y="32" width="54" height="16" fill="#121a1d" />
      <text x="522" y="28" textAnchor="middle" className={pg.mapSmall}>
        STAFF DOOR
      </text>
      {/* swab points */}
      {Object.entries(pts).map(([n, [x, y]]) => {
        const k = Number(n);
        const on = picked.includes(k) || highlight.includes(k);
        const label = WELL_SPOTS[k - 1].place;
        const dot = (
          <g>
            <circle cx={x} cy={y} r="19" fill={on ? "#0f4c52" : "#fff"} stroke="#121a1d" strokeWidth="2.5" />
            <text x={x} y={y + 6} textAnchor="middle" className={pg.mapNum} fill={on ? "#fff" : "#121a1d"}>
              {n}
            </text>
          </g>
        );
        return onToggle ? (
          <g key={n} role="checkbox" aria-checked={on} aria-label={`Well ${n}: ${label}`} tabIndex={0} className={pg.mapHit} onClick={() => onToggle(k)} onKeyDown={(e) => (e.key === " " || e.key === "Enter") && (e.preventDefault(), onToggle(k))}>
            <circle cx={x} cy={y} r="32" fill="transparent" />
            {dot}
          </g>
        ) : (
          <g key={n}>{dot}</g>
        );
      })}
    </svg>
  );
}

function Timeline({ mark }: { mark?: string }) {
  return (
    <ol className={pg.timeline}>
      {TIMELINE.map((t) => (
        <li key={t.t} data-mark={mark === t.t || undefined}>
          <span className={pg.tlTime}>{t.t}</span>
          <span>
            <b>{t.what}</b>
            <small>{t.note}</small>
          </span>
        </li>
      ))}
    </ol>
  );
}

function SuspectCard({ id }: { id: Suspect }) {
  const p = SUSPECTS.find((x) => x.id === id)!;
  return (
    <div className={pg.suspect}>
      <div className={pg.mug}>
        <Portrait who={id} size={92} framed={false} />
        <span>{p.tag}</span>
      </div>
      <div>
        <p className={pg.suspectName}>{p.name}</p>
        <p className={pg.suspectRole}>{p.role}</p>
        <p className={fk.small}>{p.story}</p>
      </div>
    </div>
  );
}

/** Story pages, by card id. Pictures first, a few words each. */
export function StoryPage({ card }: { card: string }) {
  switch (card) {
    case "assignment":
      return (
        <Page eyebrow="07:50 · Forensic Chemistry Unit" title="You start today">
          <p className={`${fk.p} ${pg.strong}`}>A museum was robbed. The floor was mopped. Prove someone bled there.</p>
          <div className={pg.hero} aria-hidden="true">
            <span className={pg.heroHand} />
            <span className={pg.heroText}>Scene was cleaned</span>
          </div>
          <div className={pg.split3}>
            <Box title="You get" tone="tint">
              <p className={fk.small}>A list of swabs</p>
            </Box>
            <Box title="You name" tone="tint">
              <p className={fk.small}>One suspect</p>
            </Box>
            <Box title="You earn" tone="tint">
              <p className={fk.small}>Level 2</p>
            </Box>
          </div>
        </Page>
      );
    case "unit":
      return (
        <Page eyebrow="Your unit" title="Your team">
          <div className={pg.people}>
            <Person who="mara" name="Dr. Mara Okonkwo" role="Unit Director" quote="Tell me how sure you are." />
            <Person who="ray" name="Ray Delgado" role="Evidence Technician" quote="I'll tell you what to do." />
          </div>
        </Page>
      );
    case "scene":
      return (
        <Page eyebrow="Dispatch 06:14" title="Gallery 3">
          <SceneMap />
          <Fig n={1}>Case smashed. Meteorite gone. Floor mopped.</Fig>
        </Page>
      );
    case "suspects":
      return (
        <Page eyebrow="Persons of interest" title="Three people had keys">
          <div className={pg.suspects}>
            {SUSPECTS.map((p) => (
              <SuspectCard key={p.id} id={p.id} />
            ))}
          </div>
        </Page>
      );
    case "timeline":
      return (
        <Page eyebrow="That night" title="Who was where">
          <Timeline />
        </Page>
      );
    case "question":
      return (
        <Page eyebrow="Your job" title="Which swabs glow?">
          <SwabTable />
        </Page>
      );
    case "swabs":
      return (
        <Page eyebrow="A.0 · The swabs" title="Six swabs">
          <SceneMap />
          <Fig n={13}>Three of these carry blood. Which three?</Fig>
        </Page>
      );
    case "chemistry":
      return (
        <Page eyebrow="A.1" title="Four things make light">
          <div className={pg.four}>
            {[
              ["Luminol", "#2f7f86"],
              ["Carbonate", "#6b5bd6"],
              ["Peroxide", "#c2410c"],
              ["Catalyst", "#1d6fae"],
            ].map(([t, c], i) => (
              <div key={t} className={pg.piece} style={{ borderTopColor: c }}>
                <span className={pg.pieceN}>{i + 1}</span>
                <b>{t}</b>
              </div>
            ))}
          </div>
          <div className={pg.levels} aria-hidden="true">
            <span>1 + 2 + 3</span>
            <i className={pg.up} />
            <span>nothing</span>
            <span style={{ marginLeft: 18 }}>+ 4</span>
            <i className={pg.up} />
            <span className={pg.light}>LIGHT</span>
          </div>
        </Page>
      );
    case "catalyst":
      return (
        <Page eyebrow="A.1" title="Two catalysts">
          <div className={pg.split}>
            <Box title="Copper">
              <p className={fk.small}>You add it. Always glows. Beaker C only.</p>
            </Box>
            <Box title="Blood" tone="tint">
              <p className={fk.small}>The swab brings it. That&rsquo;s what you hunt.</p>
            </Box>
          </div>
        </Page>
      );
    case "lawyer":
      return (
        <Page eyebrow="09:42 · Live" title="The lawyer">
          <div className={pg.lawyer}>
            <div className={pg.screen}>
              <Portrait who="lawyer" size={150} framed={false} />
              <span className={pg.live}>● LIVE</span>
            </div>
            <blockquote className={pg.bubble}>&ldquo;Any glow could be cleaning fluid.&rdquo;</blockquote>
          </div>
        </Page>
      );
    case "prove":
      return (
        <Page eyebrow="A.3" title="Prove them wrong">
          <p className={`${fk.p} ${pg.strong}`}>Test all six wells. Same steps every time.</p>
        </Page>
      );
    case "cracked":
      return (
        <Page eyebrow="Locker 3 · Open" title="You cracked it">
          <div className={pg.cracked}>
            <Stamp>Case cracked</Stamp>
            <div className={pg.badge}>
              <span>LEVEL</span>
              <b>2</b>
              <span>CLEARANCE</span>
            </div>
          </div>
        </Page>
      );
    case "limits":
      return (
        <Page eyebrow="A.5" title="One more thing">
          <p className={`${fk.p} ${pg.strong}`}>Luminol finds blood. Only DNA can name a person.</p>
        </Page>
      );
    case "demoEnd":
      return (
        <article className={pg.demoEnd}>
          <div className={pg.demoGlow} aria-hidden="true" />
          <p className={pg.demoKicker}>Swab 1 glowed</p>
          <h2 className={pg.demoTitle}>Something was there.</h2>
          <ul className={pg.demoFacts}>
            <li>
              <b>6</b> swabs
            </li>
            <li>
              <b>3</b> suspects
            </li>
            <li>
              <b>1</b> case
            </li>
          </ul>
          <p className={pg.demoNote}>The full case comes in the Luminol kit.</p>
        </article>
      );
    default:
      return null;
  }
}

function Person({ who, name, role, quote }: { who: "mara" | "ray"; name: string; role: string; quote: string }) {
  return (
    <div className={pg.person}>
      <div className={pg.mug}>
        <Portrait who={who} size={112} framed={false} />
      </div>
      <div className={pg.stack}>
        <p className={pg.suspectName}>{name}</p>
        <p className={pg.suspectRole}>{role}</p>
        <p className={pg.pull}>&ldquo;{quote}&rdquo;</p>
      </div>
    </div>
  );
}

export function SwabTable({ results }: { results?: (string | null)[] }) {
  return (
    <table className={fk.table}>
      <thead>
        <tr>
          <th className={fk.num}>#</th>
          <th>Swabbed from</th>
          <th>{results ? "Your result" : "What it could tell you"}</th>
        </tr>
      </thead>
      <tbody>
        {WELL_SPOTS.map((w, i) => (
          <tr key={w.n}>
            <td className={fk.num}>{w.n}</td>
            <td>{w.place}</td>
            <td>{results ? (results[i] ?? "—") : w.tells}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ---------- Paper-and-pencil pages ----------

export function PredictPage({ wells, toggle }: { wells: number[]; toggle: (n: number) => void }) {
  return (
    <Page eyebrow="A.0 · Predict · Your teacher checks this page" title="Circle three wells">
      <SceneMap onToggle={toggle} picked={wells} />
      <Fig>Tap three swab points you think will glow. {wells.length}/3 circled.</Fig>
      <SwabTable />
    </Page>
  );
}

export function BoardPage({ s, pick, toggle }: { s: State; pick: number[]; toggle: (n: number) => void }) {
  const { rows, counts } = classBoard(s);
  const max = Math.max(...counts, 1);
  return (
    <Page eyebrow="A.4 · Class data · Briefing room, all groups" title="One board">
      <table className={fk.table}>
        <thead>
          <tr>
            <th>Group</th>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <th key={n} className={fk.num}>
                {n}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.group} className={r.group === YOUR_GROUP ? pg.you : undefined}>
              <td className={fk.mono}>{r.group === YOUR_GROUP ? `${r.group} · you` : r.group}</td>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <td key={n} className={fk.num}>
                  {r.wells.includes(n) ? "●" : ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <Fig>Plot the room: one X above every well a group called glowing.</Fig>
      <div className={pg.plot} role="group" aria-label="Wells going to the lab: tap to choose">
        {counts.map((c, i) => (
          <button key={i} type="button" className={pg.col} aria-pressed={pick.includes(i + 1)} onClick={() => toggle(i + 1)}>
            <span className={pg.xs} aria-hidden="true">
              {Array.from({ length: c }, (_, k) => (
                <i key={k}>×</i>
              ))}
            </span>
            <span className={pg.bar} style={{ height: `${(c / max) * 100}%` }} aria-hidden="true" />
            <b>
              Well {i + 1} <small>{c}/8</small>
            </b>
            <span className={pg.colLabel}>{WELL_SPOTS[i].short}</span>
          </button>
        ))}
      </div>
      <p className={fk.small}>Tap the wells going to the lab. Go with what most of the class agreed on, not one group&rsquo;s lucky or unlucky call.</p>
    </Page>
  );
}

export function RevealPage({ s }: { s: State }) {
  const most = s.labList.length ? s.labList : majority(s);
  return (
    <Page eyebrow="A.5 · Who fits the evidence" title="What lit up">
      <table className={fk.table}>
        <thead>
          <tr>
            <th className={fk.num}>#</th>
            <th>Swabbed from</th>
            <th className={fk.num}>Your class</th>
            <th className={fk.num}>The unit&rsquo;s screen</th>
          </tr>
        </thead>
        <tbody>
          {WELL_SPOTS.map((w) => (
            <tr key={w.n}>
              <td className={fk.num}>{w.n}</td>
              <td>{w.place}</td>
              <td className={fk.num}>{most.includes(w.n) ? "GLOWED" : "nothing"}</td>
              <td className={fk.num}>
                <b>{w.n <= 3 ? "GLOWED" : "nothing"}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className={pg.split3}>
        <Box title="Swab 1">
          <p className={fk.small}>Something that reacts like blood is inside the case.</p>
        </Box>
        <Box title="Swab 2" tone="tint">
          <p className={fk.small}>The same trace is in the mop water. So it was on the floor before the mopping finished.</p>
        </Box>
        <Box title="Swab 3" tone="tint">
          <p className={fk.small}>It is on the staff door as well, and not on the front door.</p>
        </Box>
      </div>
    </Page>
  );
}

export function GridPage({ s, set }: { s: State; set: (p: Suspect, row: number, v: boolean) => void }) {
  return (
    <Page eyebrow="A.5 · Okonkwo's office · The board" title="Work it out">
      <ul className={pg.facts}>
        {GRID_FACTS.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      <table className={`${fk.table} ${pg.grid}`}>
        <thead>
          <tr>
            <th>Question</th>
            {SUSPECTS.map((p) => (
              <th key={p.id} className={fk.num}>
                <span className={pg.gridHead}>
                  <Portrait who={p.id} size={40} />
                  {p.name.split(" ")[0]}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {GRID_ROWS.map((row, r) => (
            <tr key={row}>
              <td>{row}</td>
              {SUSPECTS.map((p) => {
                const v = s.grid[p.id][r];
                return (
                  <td key={p.id} className={fk.num}>
                    <span className={pg.yn} role="radiogroup" aria-label={`${p.name}: ${row}`}>
                      {[true, false].map((b) => (
                        <button key={String(b)} type="button" role="radio" aria-checked={v === b} onClick={() => set(p.id, r, b)}>
                          {b ? "YES" : "NO"}
                        </button>
                      ))}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <Timeline />
      <p className={fk.small}>Swab 2 puts the trace in the mop water: it was on that floor before the mopping finished. Only one person fits every row.</p>
    </Page>
  );
}

export function LockerPage({ code, press, back }: { code: string; press: (d: string) => void; back: () => void }) {
  const digits = code.padEnd(4, "_").slice(0, 4);
  return (
    <Page eyebrow="A.5 · Evidence Locker 3" title="Crack the locker">
      <div className={pg.locker}>
        <div className={pg.lockerDoor}>
          <p className={pg.lockerTitle}>EVIDENCE · 3</p>
          <p className={pg.lockerCode} aria-live="polite">
            {digits.slice(0, 2)}:{digits.slice(2)}
          </p>
          <div className={pg.keypad}>
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0"].map((k) => (
              <button key={k} type="button" onClick={() => (k === "⌫" ? back() : press(k))} aria-label={k === "⌫" ? "Delete" : k}>
                {k}
              </button>
            ))}
          </div>
        </div>
        <div className={pg.stack}>
          <p className={fk.p}>All three suspects left the building at some point that night. Look back through the file and find the time your suspect left.</p>
          <ol className={pg.rules}>
            <li>Their time out, as four digits.</li>
            <li>Add the four digits together.</li>
          </ol>
          <Box title="Got 5?" tone="tint">
            <p className={fk.small}>The locker opens.</p>
          </Box>
          <Box title="Not 5?" tone="amber">
            <p className={fk.small}>Go back to the grid and run it again, one row at a time.</p>
          </Box>
        </div>
      </div>
    </Page>
  );
}

export function Certificate({ s }: { s: State }) {
  const date = new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  return (
    <article className={pg.cert}>
      <p className={pg.certTop}>C U R I O C R A T E · F O R E N S I C   C H E M I S T R Y   U N I T</p>
      <h2 className={pg.certTitle}>Certificate of completion</h2>
      <p className={fk.small}>This certifies that</p>
      <p className={pg.certName}>{s.analyst || "Analyst"}</p>
      <p className={fk.p}>worked Case LMN-2026 from start to finish: ran a control, screened six swabs, pooled the class data, and named the person who fits the evidence.</p>
      <div className={pg.certRow}>
        <Stamp>Case cracked</Stamp>
        <div className={pg.badge}>
          <span>LEVEL</span>
          <b>2</b>
          <span>CLEARANCE</span>
        </div>
        <div className={pg.sig}>
          <span className={pg.sigName}>M. Okonkwo</span>
          <span>Unit Director · {date}</span>
        </div>
      </div>
      <table className={fk.table}>
        <tbody>
          <tr>
            <th>Copper control</th>
            <td>{s.control.rating !== null ? `${s.control.rating} · ${RATING[s.control.rating]}` : "—"}</td>
          </tr>
          <tr>
            <th>Wells you saw glow</th>
            <td>{s.logs.map((l, i) => (l.saw === "yes" ? i + 1 : l.saw === "unsure" ? `${i + 1}?` : null)).filter(Boolean).join(", ") || "none"}</td>
          </tr>
          <tr>
            <th>Your prediction</th>
            <td>{s.predict.wells.join(", ")}</td>
          </tr>
          <tr>
            <th>Wells sent to the lab</th>
            <td>{s.labList.join(", ")}</td>
          </tr>
          <tr>
            <th>Best candidate</th>
            <td>{SUSPECTS.find((p) => p.id === s.named)?.name ?? "—"}</td>
          </tr>
          <tr>
            <th>Scene status</th>
            <td>{s.status === "open" ? "Stays open" : s.status === "closed" ? "Closed" : s.status === "inconclusive" ? "Inconclusive" : "—"}</td>
          </tr>
        </tbody>
      </table>
    </article>
  );
}
