"use client";

// The full case's questions, forms and end screen, loaded only when a case reaches them. The short public demo never
// does, so it doesn't download any of this.
import { useState } from "react";
import { BrightnessStrip, Box, fk, Quote } from "../fieldkit/Chrome";
import { KIT, RATING, SUSPECTS, YOU_BRING, type DecideTask, type Input, type Rating, type Saw, type State, type Sure, type Suspect } from "./case";
import { CAST, type LabMode } from "./Experience";
import { BoardPage, GridPage, LockerPage, PredictPage, RevealPage } from "./Pages";
import ex from "./experience.module.css";

export function DecidePanel({ task, s, send, onInspect }: { task: DecideTask; s: State; send: (i: Input) => boolean; onInspect: (id: string) => void }) {
  const f = task.form;
  switch (f.type) {
    case "kitcheck": {
      const done = KIT.filter((k) => s.inspected.includes(k.id)).length;
      return (
        <>
          <div className={ex.checklist} role="group" aria-label="Tick it off">
            {KIT.map((k, i) => (
              <button key={k.id} type="button" className={ex.check} aria-pressed={s.inspected.includes(k.id)} onClick={() => onInspect(k.id)}>
                <span className={ex.box} aria-hidden="true">
                  {s.inspected.includes(k.id) ? "✓" : i + 1}
                </span>
                <span>
                  {k.name} <small>{k.qty}</small>
                </span>
              </button>
            ))}
          </div>
          <p className={fk.small}>
            <b className={fk.mono}>YOU BRING:</b> {YOU_BRING}.
          </p>
          <button type="button" className={fk.primary} disabled={done < KIT.length} onClick={() => send({ type: "kitcheck" })}>
            {done < KIT.length ? `Ticked ${done} of ${KIT.length}` : "All here · continue →"}
          </button>
        </>
      );
    }
    case "mcq":
      return <Mcq f={f} send={send} />;
    case "darkcheck":
      return <DarkCheck send={send} />;
    case "log":
      return <LogForm target={f.target} s={s} send={send} />;
    case "findings":
      return (
        <>
          <table className={fk.table}>
            <thead>
              <tr>
                <th className={fk.num}>Well</th>
                <th>Saw light?</th>
                <th className={fk.num}>Rating</th>
                <th className={fk.num}>First light</th>
              </tr>
            </thead>
            <tbody>
              {s.logs.map((l, i) => (
                <tr key={i}>
                  <td className={fk.num}>{i + 1}</td>
                  <td>{l.saw === "yes" ? "YES" : l.saw === "no" ? "NO" : "NOT SURE"}</td>
                  <td className={fk.num}>{l.rating ?? "—"}</td>
                  <td className={fk.num}>{l.firstLight !== null ? `${l.firstLight} s` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Box title="Two things to notice" tone="tint">
            <p className={fk.small}>Did any well glow brighter or faster than your copper control ({s.control.rating ?? "?"}, first light {s.control.firstLight ?? "?"} s)? Was there a well where you weren&rsquo;t sure?</p>
          </Box>
          <button type="button" className={fk.primary} onClick={() => send({ type: "findings" })}>
            Take it to the class →
          </button>
        </>
      );
    default:
      return null;
  }
}

function Mcq({ f, send }: { f: Extract<DecideTask["form"], { type: "mcq" }>; send: (i: Input) => boolean }) {
  return (
    <fieldset className={ex.fieldset}>
      <legend className={fk.p}>
        <b>{f.question}</b>
      </legend>
      <div className={fk.choices}>
        {f.choices.map((c, i) => (
          <button key={c.id} type="button" className={fk.choice} onClick={() => send({ type: "answer", key: f.key, choice: c.id })}>
            <span className={fk.choiceKey}>{String.fromCharCode(65 + i)}</span>
            {c.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function DarkCheck({ send }: { send: (i: Input) => boolean }) {
  const items = ["Blinds shut", "Every screen off, phones face down", "Door closed, corridor light blocked", "Hold up your hand: you can't count your fingers after a minute"];
  const [on, setOn] = useState<boolean[]>(items.map(() => false));
  return (
    <>
      <div className={ex.checklist} role="group" aria-label="Is the room actually dark?">
        {items.map((x, i) => (
          <button key={x} type="button" className={ex.check} aria-pressed={on[i]} onClick={() => setOn((o) => o.map((v, k) => (k === i ? !v : v)))}>
            <span className={ex.box} aria-hidden="true">
              {on[i] ? "✓" : ""}
            </span>
            <span>{x}</span>
          </button>
        ))}
      </div>
      <button type="button" className={fk.primary} disabled={!on.every(Boolean)} onClick={() => send({ type: "darkcheck" })}>
        {on.every(Boolean) ? "The room is dark →" : `Checked ${on.filter(Boolean).length} of ${items.length}`}
      </button>
    </>
  );
}

function LogForm({ target, s, send }: { target: "control" | number; s: State; send: (i: Input) => boolean }) {
  const [saw, setSaw] = useState<Saw | null>(null);
  const [sure, setSure] = useState<Sure | null>(null);
  const [rating, setRating] = useState<number | null>(null);
  const first = target === "control" ? s.control.firstLight : s.logs[target - 1].firstLight;
  const ready = saw && sure && rating !== null;
  return (
    <>
      <p className={fk.small}>
        <b className={fk.mono}>Seconds to first light:</b> {first !== null ? `${first} s` : "you didn't tap"}
      </p>
      <Seg label="Saw light?" value={saw} set={setSaw} options={[["yes", "Yes"], ["no", "No"], ["unsure", "Not sure"]]} />
      <Seg label="How sure?" value={sure} set={setSure} options={[["sure", "Sure"], ["fairly", "Fairly"], ["guessing", "Guessing"]]} />
      <div>
        <p className={fk.boxTitle}>Brightness · rate it against the strip (Fig. 11)</p>
        <BrightnessStrip value={rating} onChange={setRating} label="Brightness, 0 to 5" />
      </div>
      <button type="button" className={fk.primary} disabled={!ready} onClick={() => send({ type: "log", saw: saw!, sure: sure!, rating: rating as Rating })}>
        {ready ? `Log it: ${RATING[rating!]} →` : "Fill all three to log it"}
      </button>
    </>
  );
}

function Seg<T extends string>({ label, value, set, options }: { label: string; value: T | null; set: (v: T) => void; options: [T, string][] }) {
  return (
    <div>
      <p className={fk.boxTitle}>{label}</p>
      <div className={fk.seg} role="radiogroup" aria-label={label}>
        {options.map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} className={fk.choice} onClick={() => set(v)}>
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- Paper-and-pencil pages that take the whole left side ----------

export function FormPage({ task, s, send, revealLocked, onCheck }: { task: DecideTask; s: State; send: (i: Input) => boolean; revealLocked: boolean; onCheck: () => void }) {
  const f = task.form;
  const [wells, setWells] = useState<number[]>([]);
  const [same, setSame] = useState<State["predict"]["same"]>(null);
  const [suspect, setSuspect] = useState<Suspect | null>(null);
  const [pick, setPick] = useState<number[]>([]);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [status, setStatus] = useState<State["status"]>(null);
  const toggle = (list: number[], set: (v: number[]) => void, k: number, max = 6) => set(list.includes(k) ? list.filter((x) => x !== k) : list.length < max ? [...list, k] : list);

  if (f.type === "predict")
    return (
      <div className={ex.formPage}>
        <PredictPage wells={wells} toggle={(k) => toggle(wells, setWells, k, 3)} />
        <div className={ex.formFoot}>
          <Seg label="A.0.2 · Will every group get the same answer?" value={same} set={setSame} options={[["same", "Yes, all the same"], ["differ", "No, we'll differ"], ["unknown", "No idea"]]} />
          <Seg label="A.0.3 · Gut call: who is lying?" value={suspect} set={setSuspect} options={SUSPECTS.map((p) => [p.id, p.name.split(" ")[0]] as [Suspect, string])} />
          <button type="button" className={fk.primary} disabled={wells.length !== 3 || !same || !suspect} onClick={() => send({ type: "predict", wells, same, suspect: suspect! })}>
            {wells.length !== 3 ? `Circle three wells (${wells.length}/3)` : !same || !suspect ? "Answer both questions" : "Lock my predictions →"}
          </button>
        </div>
      </div>
    );
  if (f.type === "board")
    return (
      <div className={ex.formPage}>
        <BoardPage s={s} pick={pick} toggle={(k) => toggle(pick, setPick, k)} />
        <div className={ex.formFoot}>
          <button type="button" className={fk.primary} disabled={!pick.length} onClick={() => send({ type: "labList", wells: pick })}>
            {pick.length ? `Send wells ${[...pick].sort().join(", ")} to the lab →` : "Tap the wells going to the lab"}
          </button>
        </div>
      </div>
    );
  if (f.type === "reveal" && revealLocked)
    return (
      <div className={ex.formPage}>
        <article className={ex.closure}>
          <p className={fk.eyebrow}>A.5 · The unit&rsquo;s screen</p>
          <h2 className={fk.h}>Wait for your teacher</h2>
          <p className={fk.p}>Your teacher unlocks what the forensic unit found once the whole class has pooled its data.</p>
          <button type="button" className={fk.primary} onClick={onCheck}>
            Check again
          </button>
        </article>
      </div>
    );
  if (f.type === "reveal")
    return (
      <div className={ex.formPage}>
        <RevealPage s={s} />
        <div className={ex.formFoot}>
          <button type="button" className={fk.primary} onClick={() => send({ type: "reveal" })}>
            Pin it on the board →
          </button>
        </div>
      </div>
    );
  if (f.type === "grid")
    return (
      <div className={ex.formPage}>
        <GridPage s={s} set={(p, row, value) => send({ type: "grid", suspect: p, row, value })} />
        <div className={ex.formFoot}>
          <p className={fk.boxTitle}>Everything points at…</p>
          <div className={fk.seg}>
            {SUSPECTS.map((p) => (
              <button key={p.id} type="button" className={fk.choice} onClick={() => send({ type: "name", suspect: p.id })}>
                {p.name}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  if (f.type === "locker")
    return (
      <div className={ex.formPage}>
        <LockerPage code={code} press={(d) => setCode((c) => (c.length < 4 ? c + d : c))} back={() => setCode((c) => c.slice(0, -1))} />
        <div className={ex.formFoot}>
          <button type="button" className={fk.primary} disabled={code.length !== 4} onClick={() => send({ type: "locker", code }) || setCode("")}>
            {code.length === 4 ? `Try ${code.slice(0, 2)}:${code.slice(2)} →` : "Enter four digits"}
          </button>
        </div>
      </div>
    );
  if (f.type === "closure")
    return (
      <div className={ex.formPage}>
        <article className={ex.closure}>
          <p className={fk.eyebrow}>Case LMN-2026 · Closure</p>
          <h2 className={fk.h}>Sign it off</h2>
          <table className={fk.table}>
            <tbody>
              <tr>
                <th>Best candidate named</th>
                <td>{SUSPECTS.find((p) => p.id === s.named)?.name}</td>
              </tr>
              <tr>
                <th>Strongest piece of evidence</th>
                <td>Swab 3, staff door frame: the trace left by the staff door, not the front</td>
              </tr>
              <tr>
                <th>One thing we still do not know</th>
                <td>Whose blood it is. That takes the DNA test.</td>
              </tr>
              <tr>
                <th>Wells reported positive</th>
                <td>{s.labList.join(", ")}</td>
              </tr>
            </tbody>
          </table>
          <label className={ex.field}>
            <span className={fk.boxTitle}>Analyst (first name or a made-up one)</span>
            <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </label>
          <Seg label="Scene status" value={status} set={setStatus} options={[["open", "Stays open"], ["closed", "Closed"], ["inconclusive", "Inconclusive"]]} />
          <button type="button" className={fk.primary} disabled={!name.trim() || !status} onClick={() => send({ type: "closure", analyst: name, status: status! })}>
            Sign the file →
          </button>
        </article>
      </div>
    );
  return null;
}

export function Done({ s, mode, saved, save, restart }: { s: State; mode: LabMode; saved: string | null; save: () => void; restart: () => void }) {
  const right = s.predict.wells.filter((w) => w <= 3).length;
  return (
    <>
      <p className={fk.eyebrow}>Closure · Level 2 cleared</p>
      <h2 className={fk.h}>Case file closed.</h2>
      <Quote who="ray" cast={CAST} tone="ok">
        &ldquo;Told you. Slow and boring wins.&rdquo;
      </Quote>
      <Box title="Back on page 20" tone="tint">
        <p className={fk.small}>
          You circled wells {s.predict.wells.join(", ")}. {right} of them were real. Your gut said {SUSPECTS.find((p) => p.id === s.predict.suspect)?.name.split(" ")[0]}; the evidence said Theo.
        </p>
      </Box>
      {!saved ? (
        <button type="button" className={fk.primary} onClick={save} autoFocus>
          {mode === "class" ? "Hand in my results" : mode === "teacher" ? "Save results" : "Finish"} →
        </button>
      ) : (
        <p className={fk.small} role="status">
          ✓ {saved}
        </p>
      )}
      <button type="button" className={fk.secondary} onClick={() => window.print()}>
        Print the certificate
      </button>
      <button type="button" className={fk.secondary} onClick={restart}>
        Run the case again
      </button>
    </>
  );
}
