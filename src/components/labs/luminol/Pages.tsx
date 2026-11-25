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

/** Story pages, by card id. */
export function StoryPage({ card }: { card: string }) {
  switch (card) {
    case "assignment":
      return (
        <Page eyebrow="Assignment · 07:50 · Forensic Chemistry Unit" title="You start today">
          <div className={pg.split}>
            <div className={pg.stack}>
              <p className={fk.p}>You are the newest analyst in the Forensic Chemistry Unit. It is 7:50 in the morning and there is already a case on your bench.</p>
              <p className={fk.p}>Somebody broke into the museum last night. They took something, cleaned up after themselves, and left. There is no blood anywhere in that room.</p>
              <p className={`${fk.p} ${pg.strong}`}>Your job is to prove there is.</p>
            </div>
            <Box title="What you get out of today" tone="tint">
              <dl className={pg.dl}>
                <dt>A list</dt>
                <dd>Which of six swabs still carry something biological. You test them.</dd>
                <dt>A name</dt>
                <dd>Three people had access that night. Only one of them fits what you find.</dd>
                <dt>Clearance</dt>
                <dd>Finish the case and you sign off as Level 2.</dd>
              </dl>
            </Box>
          </div>
          <div className={pg.hero} aria-hidden="true">
            <span className={pg.heroHand} />
            <span className={pg.heroText}>Scene was cleaned</span>
          </div>
        </Page>
      );
    case "unit":
      return (
        <Page eyebrow="Your unit" title="Who you work for">
          <div className={pg.people}>
            <Person who="mara" name="Dr. Mara Okonkwo" role="Unit Director · Badge 4471" bio="Runs the lab. Teaches the chemistry. Has given evidence in court 61 times and twice told a prosecutor their case was not strong enough to bring." quote="So you tell me. Then tell me how sure you are. I would rather hear 'I don't know' than something you cannot back up." />
            <Person who="ray" name="Ray Delgado" role="Evidence Technician · Badge 2208" bio="Nineteen years at the bench. He handles the hands on part. Every warning he gives you is something he has watched somebody do." quote="Read the whole thing before you touch a vial. Everyone who has wrecked a run in this lab skipped that." />
          </div>
          <Box title="The three rules">
            <ol className={pg.rules}>
              <li>
                <b>Write it down when it happens.</b> Not at the end. Your memory quietly edits itself to match what you expected.
              </li>
              <li>
                <b>Never claim more certainty than you have.</b> &ldquo;Not sure&rdquo; is a real answer.
              </li>
              <li>
                <b>Do it the same way every time.</b> Change the method halfway and nothing you measured can be compared.
              </li>
            </ol>
          </Box>
        </Page>
      );
    case "scene":
      return (
        <Page eyebrow="The scene · Dispatch 06:14" title="Gallery 3">
          <SceneMap />
          <Fig n={1}>Gallery 3 at 06:14. Case smashed, meteorite gone, floor washed.</Fig>
          <div className={pg.split}>
            <Box title="Things we actually know">
              <ul className={pg.list}>
                <li>The case was broken from the outside</li>
                <li>One meteorite fragment is gone</li>
                <li>Glass sprayed in two places, 2.5 m apart</li>
                <li>The floor was washed. No blood is visible anywhere</li>
                <li>No forced entry: whoever did this had a key</li>
              </ul>
            </Box>
            <Box title="Things we are guessing" tone="amber">
              <ul className={pg.list}>
                <li>That the thief got cut</li>
                <li>That anything of theirs is on the floor</li>
                <li>That any of it survived the mop</li>
                <li>That one person did this alone</li>
              </ul>
            </Box>
          </div>
        </Page>
      );
    case "suspects":
      return (
        <Page eyebrow="Persons of interest · 08:15 · Interview room B" title="Three people had keys">
          <div className={pg.suspects}>
            {SUSPECTS.map((p) => (
              <SuspectCard key={p.id} id={p.id} />
            ))}
          </div>
          <Box title="What would actually settle it" tone="tint">
            <p className={fk.small}>If you can work out when the bleeding happened, you can rule out anybody who was not in the building at that time. Do not pick one yet. Stories are free.</p>
          </Box>
        </Page>
      );
    case "timeline":
      return (
        <Page eyebrow="Persons of interest" title="That night">
          <Timeline />
          <Fig n={2}>The camera cleared Gallery 3 at 11:00pm. By morning it was smashed.</Fig>
          <p className={fk.small}>After 11:00pm the camera has a dead angle, so nobody knows what time the case broke. Could be 11:05pm. Could be 3am.</p>
        </Page>
      );
    case "question":
      return (
        <Page eyebrow="Your job" title="One question">
          <Box tone="tint">
            <p className={`${fk.p} ${pg.strong}`}>Which of the six swabs from the scene still carry something biological?</p>
          </Box>
          <div className={pg.split}>
            <div className={pg.machine} aria-hidden="true">
              <span className={pg.machineScreen} />
              <span className={pg.price}>$4,800 · 6 weeks</span>
            </div>
            <p className={fk.p}>DNA testing costs thousands and takes weeks. Nothing goes upstairs to the sequencer on a hunch. Send the wrong ones and the unit pays for nothing. Miss the right one and the case closes with somebody&rsquo;s trace still on the floor. Six wells, one swab from each spot. Find the ones that light up.</p>
          </div>
          <table className={fk.table}>
            <thead>
              <tr>
                <th>§</th>
                <th>What you do</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["A.0", "Guess the answer before you see anything"],
                ["A.1", "Learn why luminol glows"],
                ["A.2", "Find out what yes looks like"],
                ["A.3", "Screen all six wells"],
                ["A.4", "Pool the whole class and argue about it"],
                ["A.5", "Work out who fits the evidence"],
              ].map(([a, b]) => (
                <tr key={a}>
                  <td className={fk.mono}>{a}</td>
                  <td>{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Page>
      );
    case "swabs":
      return (
        <Page eyebrow="A.0 · The swabs" title="Six swabs">
          <SceneMap />
          <Fig n={13}>The scene from above. Six swab points. Three still carry something biological. Three do not.</Fig>
          <SwabTable />
        </Page>
      );
    case "chemistry":
      return (
        <Page eyebrow="A.1 · The chemistry" title="Why it glows">
          <div className={pg.four}>
            {[
              ["Luminol", "The molecule that makes light. It loses electrons.", "#2f7f86"],
              ["Alkaline", "Sodium carbonate raises the pH to 10-12.", "#6b5bd6"],
              ["Oxidiser", "Hydrogen peroxide takes the electrons.", "#c2410c"],
              ["Catalyst", "Makes it fast enough to see. Never used up.", "#1d6fae"],
            ].map(([t, d, c], i) => (
              <div key={t} className={pg.piece} style={{ borderTopColor: c }}>
                <span className={pg.pieceN}>{i + 1}</span>
                <b>{t}</b>
                <small>{d}</small>
              </div>
            ))}
          </div>
          <Fig n={9}>All four pieces, or no light. Without a catalyst the reaction is unbelievably slow: nothing you could ever see.</Fig>
          <div className={pg.levels} aria-hidden="true">
            <span>GROUND</span>
            <i className={pg.up} />
            <span>EXCITED</span>
            <i className={pg.down} />
            <span className={pg.light}>LIGHT · blue-green</span>
          </div>
          <p className={fk.small}>Once luminol gets oxidised its electrons sit higher than they want to be. They drop back down, and the leftover energy leaves as light. No heat, no battery. A glow stick does the same thing.</p>
        </Page>
      );
    case "catalyst":
      return (
        <Page eyebrow="A.1 · Idea 5" title="Two kinds of catalyst">
          <div className={pg.split}>
            <Box title="Copper · you add it">
              <p className={fk.small}>It always works, so it shows you what yes looks like. That is your control. Beaker 1 only.</p>
            </Box>
            <Box title="Peroxidase · living things make it" tone="tint">
              <p className={fk.small}>If a swab glows with no copper in the beaker, it brought its own catalyst. That is what you are hunting.</p>
            </Box>
          </div>
          <Box title="This bit is the whole lab" tone="amber">
            <p className={fk.small}>A catalyst is not used up, so a tiny number of molecules can still make light. Less catalyst means fewer reactions per second, so less light: a faint glow still counts, and the room has to be dark.</p>
          </Box>
        </Page>
      );
    case "lawyer":
      return (
        <Page eyebrow="09:42 · Briefing room · Live: defence counsel" title="The lawyer">
          <div className={pg.lawyer}>
            <div className={pg.screen}>
              <Portrait who="lawyer" size={150} framed={false} />
              <span className={pg.live}>● LIVE · DEFENCE COUNSEL</span>
            </div>
            <blockquote className={pg.bubble}>&ldquo;The floor was washed. Anything that glows could be cleaning fluid, or the lab&rsquo;s own mess. And the lab cannot prove otherwise.&rdquo;</blockquote>
          </div>
          <p className={fk.p}>One of your suspects has hired a lawyer. If the court agrees with them, every swab from Gallery 3 is gone, and so is anything you find today.</p>
        </Page>
      );
    case "prove":
      return (
        <Page eyebrow="A.3 · The screen" title="So prove it">
          <p className={fk.p}>You are looking for every well where you can honestly say you saw light. Same steps, every well, wells 1 to 6 in order. No copper anywhere near Beaker 2.</p>
          <Box title="What rides on this" tone="tint">
            <dl className={pg.dl}>
              <dt>A false yes</dt>
              <dd>A clean spot looks guilty. Money wasted.</dd>
              <dt>A false no</dt>
              <dd>Real evidence gets thrown out, and the case loses the swab that mattered.</dd>
            </dl>
          </Box>
          <Box title="“Not sure” counts" tone="amber">
            <p className={fk.small}>You and your partner disagree about a faint glow? Write NOT SURE. Calling a guess positive is exactly what that lawyer says you will do.</p>
          </Box>
        </Page>
      );
    case "cracked":
      return (
        <Page eyebrow="A.5 · Evidence Locker 3 · Open" title="You cracked it">
          <div className={pg.cracked}>
            <Stamp>Case cracked</Stamp>
            <div className={pg.badge}>
              <span>LEVEL</span>
              <b>2</b>
              <span>CLEARANCE</span>
            </div>
          </div>
          <p className={fk.p}>The locker clicks open. Okonkwo signs the DNA request without reading it twice. She never does that.</p>
          <p className={`${fk.p} ${pg.strong}`}>Swab 3 → DNA lab. Request approved.</p>
        </Page>
      );
    case "limits":
      return (
        <Page eyebrow="A.5 · Close" title="What luminol can't do">
          <p className={fk.p}>Luminol cannot name a person. All it told you is that something with peroxidase in it was in those three places. Luminol also reacts to bleach, to horseradish, to some metals. On its own it is not proof of anything.</p>
          <Box title="Which is most of what a real lab does" tone="tint">
            <p className={fk.small}>You did not close this case. You made it possible to close. What your screen did was make the next step worth paying for: Swab 3 goes to DNA now, because you showed there is something biological on it worth testing.</p>
          </Box>
          <Box title="Ray Delgado">
            <p className={fk.small}>&ldquo;Nineteen years and I still can&rsquo;t promise you a glow means blood. Nobody can. I can tell you what we ran, what we checked, and how sure I am. That is the honest answer, not the weak one.&rdquo;</p>
          </Box>
        </Page>
      );
    default:
      return null;
  }
}

function Person({ who, name, role, bio, quote }: { who: "mara" | "ray"; name: string; role: string; bio: string; quote: string }) {
  return (
    <div className={pg.person}>
      <div className={pg.mug}>
        <Portrait who={who} size={112} framed={false} />
      </div>
      <div className={pg.stack}>
        <p className={pg.suspectName}>{name}</p>
        <p className={pg.suspectRole}>{role}</p>
        <p className={fk.small}>{bio}</p>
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
