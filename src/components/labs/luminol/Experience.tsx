"use client";

/*
 * Case LMN-2026, the Luminol lab, as one experience. It follows the printed Luminol Field Manual page for page.
 *
 * Layout: the manual's running head and section bar on top; the night bench (Stage, pre-rendered 3D played as 2D)
 * or a case page on the left; the case panel on the right (on phones, below). The panel always shows exactly one
 * obvious next thing to do, as a big button, and the same thing glows on the bench, so it can't be missed.
 *
 * Every change to the case goes through case.apply, whether it came from a tap on the bench, a button, or a form,
 * so the buttons are a complete keyboard and screen-reader route through the lab.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CurieChat } from "@/components/curie/CurieChat";
import type { LabResult } from "../LuminolLab";
import { fieldkitFonts } from "../fieldkit/fonts";
import { BrightnessStrip, Box, Fig, fk, Kit, PageFoot, Quote, RunningHead, SectionBar, type Cast } from "../fieldkit/Chrome";
import { CurieMark } from "./cast";
import {
  apply,
  DEMO_TASKS,
  currentTask,
  glowAt,
  initialState,
  KIT,
  RATING,
  resultData,
  SECTIONS,
  SPOT_NAME,
  SUSPECTS,
  TASKS,
  wellOf,
  YOU_BRING,
  type BenchTask,
  type DecideTask,
  type Input,
  type Rating,
  type Saw,
  type Spot,
  type State,
  type Sure,
  type Suspect,
  type Task,
  type WatchTask,
} from "./case";
import { BoardPage, Certificate, GridPage, LockerPage, PredictPage, RevealPage, StoryPage } from "./Pages";
import { PackageReveal } from "./PackageReveal";
import { LabAudio } from "./sound";
import { animMs, Stage, type Scene, type StageEvent } from "./Stage";
import ex from "./experience.module.css";

export type LabMode = "demo" | "class" | "teacher" | "learner";
export type CurieSetup = { available: boolean; lessonSlug: string; lessonTitle: string } | null;

type Say = { speaker: "mara" | "ray"; text: string; tone: "info" | "warn" | "ok"; at: number; kind: "warn" | "answer" };

/** The kit's page in the landing catalog, opened on this kit. */
const KIT_HREF = "/?kit=luminol#kits";

const CAST: Cast = {
  mara: { name: "Dr. Mara Okonkwo", role: "Unit Director", person: "mara" },
  ray: { name: "Ray Delgado", role: "Evidence Technician", person: "ray" },
};

/** Real time for the lab's timed looks. The lab clock runs faster, and says so. */
const REAL_MS = { adjust: 6000, control: 6000, well: 15000 } as const;

const REDUCED = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (cb: () => void) => {
  const mq = window.matchMedia(REDUCED);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

const ADD_INDEX = Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [n, TASKS.findIndex((t) => t.id === `w${n}-add`)]));

function level(v: State["C"]) {
  if (!v.water) return v.lum || v.carb || v.h2o2 ? 0.08 : 0;
  return 0.78 + 0.035 * (Number(v.lum) + Number(v.carb) + Number(v.h2o2)) + (v.well ? 0.03 : 0);
}

export function LuminolExperience({ mode, onSave, curie }: { mode: LabMode; onSave: (r: LabResult) => Promise<void>; curie: CurieSetup }) {
  const demo = mode === "demo";
  const [s, setS] = useState<State>(() => initialState(demo));
  const [event, setEvent] = useState<StageEvent | null>(null);
  const [say, setSay] = useState<Say | null>(null);
  const [toast, setToast] = useState<{ text: string; n: number } | null>(null);
  const [inspect, setInspect] = useState<string | null>(null);
  const [curieOpen, setCurieOpen] = useState(false);
  const [sound, setSound] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [clock, setClock] = useState<{ task: number; t: number; seen: number | null } | null>(null);
  const n = useRef(0);
  const busyUntil = useRef(0);
  const audio = useRef<LabAudio | null>(null);
  const reduced = useSyncExternalStore(subscribeReduced, () => window.matchMedia(REDUCED).matches, () => false);
  const task = currentTask(s);
  const top = useRef<HTMLDivElement>(null);

  const cue = useCallback((c: Parameters<LabAudio["play"]>[0]) => audio.current?.play(c), []);

  const send = useCallback(
    (input: Input) => {
      const t = currentTask(s);
      const r = apply(s, input);
      if (r.feedback) setSay({ ...r.feedback, at: r.ok ? r.state.i : s.i, kind: r.ok ? "answer" : "warn" });
      if (!r.ok) {
        cue("error");
        return false;
      }
      if (input.type === "tap" && t?.kind === "bench") {
        n.current += 1;
        const into = t.id === "mixC" || t.id === "darkC" || t.id === "copper" || t.id === "cleanC" ? "C" : "T";
        const full = input.spot === "plate" && !t.steps.some((x) => x.spot === "beakerT");
        setEvent({ spot: input.spot, task: t.id, n: n.current, into, full });
        busyUntil.current = performance.now() + (reduced ? 0 : animMs(input.spot, t.id, full));
        setToast({ text: r.feedback?.text ?? "", n: n.current });
        cue(input.spot === "switch" ? "switch" : input.spot === "sleeve" ? "slide" : input.spot === "lid" ? "lid" : input.spot === "copper" || input.spot === "plate" ? "drop" : input.spot === "sink" || input.spot === "lum" || input.spot === "carb" || input.spot === "h2o2" ? "pour" : "click");
        if (r.ok && r.feedback?.tone === "ok") setSay(null);
      } else if (r.state.i !== s.i) cue(r.state.done ? "achievement" : "success");
      setS(r.state);
      return true;
    },
    [s, cue, reduced],
  );

  const tap = useCallback(
    (spot: Spot) => {
      if (performance.now() < busyUntil.current) return;
      const t = currentTask(s);
      if (t?.kind === "decide" && t.form.type === "kitcheck") {
        const item = KIT.find((k) => k.spot === spot);
        if (item) {
          setInspect(item.id);
          send({ type: "inspect", id: item.id });
        }
        return;
      }
      if (t?.kind !== "bench") return;
      send({ type: "tap", spot });
    },
    [s, send],
  );

  // Timed looks: a lab clock that runs while the task is a "watch".
  const watchTask = task?.kind === "watch" ? task : null;
  useEffect(() => {
    if (!watchTask) return;
    const total = REAL_MS[watchTask.what];
    const start = performance.now();
    let raf = 0;
    const tick = () => {
      const f = Math.min(1, (performance.now() - start) / (reduced ? Math.min(total, 2500) : total));
      setClock((c) => ({ task: s.i, t: f * watchTask.seconds, seen: c && c.task === s.i ? c.seen : null }));
      if (f < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [watchTask, s.i, reduced]);
  const t = clock && clock.task === s.i ? clock.t : 0;
  const watchDone = !!watchTask && t >= watchTask.seconds;
  useEffect(() => {
    if (!watchTask || !watchDone || !(watchTask.what === "adjust" || s.demo)) return;
    const id = setTimeout(() => send({ type: "watched", seenAt: null }), 400);
    return () => clearTimeout(id);
  }, [watchTask, watchDone, send, s.demo]);

  // Bring the lab into view when the section changes on small screens.
  const section = task?.section ?? "A.5";
  const sectionIdx = Math.max(0, SECTIONS.findIndex((x) => x.id === section));
  useEffect(() => {
    if (window.innerWidth < 1080) top.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }, [sectionIdx, reduced]);

  // What the bench shows.
  const scene: Scene = useMemo(() => {
    const w = wellOf(task);
    const watchingC = task?.id === "watchC" || task?.id === "logC";
    const watchingT = !!w && (task?.id === `w${w}-watch` || task?.id === `w${w}-log`);
    const tt = task?.kind === "watch" ? t : 60;
    return {
      lidOpen: s.lidOpen,
      worn: s.worn,
      sleeve: s.sleeve,
      dark: s.dark,
      adjust: task?.kind === "watch" && task.what === "adjust" ? t / task.seconds : s.adjusted ? 1 : 0,
      fillC: level(s.C),
      fillT: level(s.T),
      glowC: watchingC ? glowAt(s.C, s.dark, s.adjusted, task?.id === "logC" ? 20 : tt) : 0,
      glowT: watchingT ? glowAt(s.T, s.dark, s.adjusted, tt) : 0,
      drawn: [1, 2, 3, 4, 5, 6].filter((k) => s.i > ADD_INDEX[k]),
    };
  }, [s, task, t]);

  const benchStep = task?.kind === "bench" ? task.steps[s.sub] : null;
  const target = benchStep ? { spot: benchStep.spot, label: benchStep.label, well: benchStep.spot === "plate" ? (wellOf(task) ?? undefined) : undefined } : null;
  const status = [s.worn.goggles && "Goggles ✓", s.worn.coat && "Coat ✓", s.worn.gloves && "Gloves ✓", s.dark && "Lights off"].filter(Boolean) as string[];
  const pins = task?.kind === "decide" && task.form.type === "kitcheck" ? KIT.map((k, i) => ({ spot: k.spot!, n: i + 1, done: s.inspected.includes(k.id), label: k.name })) : undefined;
  const others: Spot[] | undefined = task?.kind === "bench" ? ["goggles", "coat", "gloves", "beakerC", "beakerT", "lum", "carb", "h2o2", "copper", "pipA", "pipB", "plate", "sink", "switch"] : undefined;

  const restart = () => {
    setS(initialState(demo));
    setSay(null);
    setSaved(null);
    setEvent(null);
  };
  const save = async () => {
    await onSave(resultData(s) as LabResult);
    setSaved(mode === "demo" ? "This is the demo, so nothing was saved." : mode === "learner" ? "Done. Results from a student account aren't stored: keep your evidence log." : mode === "teacher" ? "Saved to your account." : "Handed in. Your teacher can see your results.");
  };
  const toggleSound = async () => {
    audio.current ??= new LabAudio();
    if (sound) audio.current.disable();
    else await audio.current.enable();
    setSound(!sound);
  };

  const showPage = !task ? "cert" : task.kind === "read" ? "story" : task.kind === "decide" && !task.view ? "form" : null;
  const page = task ? task.page : 60;

  return (
    <Kit label="Luminol Field Manual online lab, case LMN-2026" className={ex.kit}>
      <div ref={top} />
      <RunningHead
        manual={demo ? "Luminol lab · demo" : "Luminol Field Manual"}
        section={demo ? (task ? `Step ${s.i + 1} of ${DEMO_TASKS.length}` : "Done") : task ? `${task.section === "brief" ? "Briefing" : task.section === "kit" ? "Equipment" : task.section} · ${task.title}` : "Closure · Signed off"}
        tools={
          <>
            {curie && (
              <button type="button" className={fk.toolBtn} onClick={() => setCurieOpen(true)}>
                <CurieMark size={16} /> Curie.AI
              </button>
            )}
            <a href={KIT_HREF} className={fk.toolBtn}>
              See the kit
            </a>
            <button type="button" className={fk.toolBtn} aria-pressed={sound} onClick={toggleSound}>
              Sound {sound ? "on" : "off"}
            </button>
          </>
        }
      />
      {demo ? <StepBar done={s.done ? DEMO_TASKS.length : s.i} total={DEMO_TASKS.length} /> : <SectionBar sections={SECTIONS} current={task ? sectionIdx : SECTIONS.length} />}
      <div className={fk.body}>
        <div className={`${ex.left} ${showPage ? "" : ex.leftStage}`}>
          {showPage === "story" && task?.kind === "read" && <StoryPage key={task.id} card={task.card} />}
          {showPage === "form" && task?.kind === "decide" && <FormPage key={task.id} task={task} s={s} send={send} />}
          {showPage === "cert" && !demo && (
            <div className={ex.certWrap}>
              <Certificate s={s} />
            </div>
          )}
          {showPage === "cert" && demo && <PackageReveal />}
          {!showPage && (
            <Stage
              view={(task as BenchTask | WatchTask | DecideTask).view ?? "bench"}
              scene={scene}
              target={target}
              event={event}
              pins={pins}
              others={others}
              onTap={tap}
              reduced={reduced}
              caption={task ? (demo ? task.title : `${task.section === "kit" ? "Kit" : task.section} · ${task.title}`) : ""}
              toast={toast}
              status={status}
              kitHref={KIT_HREF}
            />
          )}
          {!showPage && !demo && (task?.section === "A.2" || task?.section === "A.3") && <BenchRules />}
        </div>
        <aside className={fk.panel} aria-label="Case panel">
          {task ? (
            <Panel key={task.id} task={task} s={s} send={send} say={say && say.at === s.i ? say : null} t={t} clock={clock?.task === s.i ? clock : null} setClock={setClock} watchDone={watchDone} onInspect={(id) => (setInspect(id), send({ type: "inspect", id }))} doStep={() => benchStep && tap(benchStep.spot)} />
          ) : (
            demo ? <DemoDone restart={restart} /> : <Done s={s} mode={mode} saved={saved} save={save} restart={restart} />
          )}
        </aside>
      </div>
      {!demo && <PageFoot caseNo="LMN-2026" page={page} total={60} />}

      {inspect && (
        <Overlay>
          <Inspector id={inspect} onClose={() => setInspect(null)} />
        </Overlay>
      )}
      {curieOpen && curie && (
        <Overlay>
        <div className={ex.modal} role="dialog" aria-modal="true" aria-label="Curie.AI">
          <div className={ex.modalCard}>
            <div className={ex.modalHead}>
              <p className={fk.eyebrow}>
                <CurieMark size={16} /> Curie.AI · lab assistant
              </p>
              <button type="button" className={fk.secondary} onClick={() => setCurieOpen(false)} autoFocus>
                Close
              </button>
            </div>
            {curie.available ? <CurieChat lessons={[{ slug: curie.lessonSlug, title: curie.lessonTitle }]} /> : <p className={fk.small}>{mode === "class" ? "Your teacher hasn't switched Curie.AI on for this lesson." : mode === "teacher" ? "Curie.AI is available to classes on a plan that includes it." : "Curie.AI is available to classes whose school has it."}</p>}
          </div>
        </div>
        </Overlay>
      )}
    </Kit>
  );
}

function StepBar({ done, total }: { done: number; total: number }) {
  return (
    <div className={ex.stepBar} role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="Progress">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} data-done={i < done || undefined} data-now={i === done || undefined} />
      ))}
    </div>
  );
}

function DemoDone({ restart }: { restart: () => void }) {
  return (
    <>
      <p className={fk.eyebrow}>Demo done</p>
      <h2 className={fk.h}>That glow is evidence.</h2>
      <Quote who="ray" cast={CAST} size={84}>
        Five more swabs. Three suspects. Your class cracks it.
      </Quote>
      <a href={KIT_HREF} className={fk.primary}>
        See the Luminol kit →
      </a>
      <a href="/signin?as=teacher" className={fk.secondary}>
        Get started free
      </a>
      <button type="button" className={fk.secondary} onClick={restart}>
        Try again
      </button>
    </>
  );
}

/** The manual's two-beaker rule (p. 15, Fig. 4), kept under the bench while you work. */
function BenchRules() {
  return (
    <div className={ex.rules} aria-label="Bench rules">
      <p className={fk.eyebrow}>Bench rules · Fig. 4 · The two-beaker rule</p>
      <div className={ex.rulesRow}>
        <div className={ex.rule}>
          <span className={ex.ruleBeaker}>C</span>
          <p>
            <b>Beaker 1 · control.</b> Copper goes in here only. One copper run, then down the sink. Never gets a sample.
          </p>
        </div>
        <div className={ex.rule}>
          <span className={ex.ruleBeaker}>T</span>
          <p>
            <b>Beaker 2 · test.</b> Fresh for every well. Sink, rinse ×3 between. Never gets copper.
          </p>
        </div>
        <div className={ex.rule}>
          <span className={ex.rulePip}>A · B</span>
          <p>
            <b>Pipette A</b> reagents only. <b>Pipette B</b> samples only.
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Popups render on <body>, not inside the page: the page eases in with a transform, which would otherwise make a
 * fixed popup sit relative to the page instead of the screen. The wrapper carries the lab's colours and fonts.
 */
function Overlay({ children }: { children: ReactNode }) {
  return createPortal(<div className={`${fk.kit} ${fieldkitFonts} ${ex.portal}`}>{children}</div>, document.querySelector(".site") ?? document.body);
}

// ---------- The case panel ----------

function Panel(props: {
  task: Task;
  s: State;
  send: (i: Input) => boolean;
  say: Say | null;
  t: number;
  clock: { task: number; t: number; seen: number | null } | null;
  setClock: (c: { task: number; t: number; seen: number | null }) => void;
  watchDone: boolean;
  onInspect: (id: string) => void;
  doStep: () => void;
}) {
  const { task, s, send, say, t, clock, watchDone } = props;
  const eyebrow = s.demo ? `Step ${s.i + 1} of ${DEMO_TASKS.length}` : `${task.section === "brief" ? "Briefing" : task.section === "kit" ? "Equipment" : `Section ${task.section}`} · p. ${task.page}`;
  const warn = say?.kind === "warn" ? say : null;
  const answer = say?.kind === "answer" && say.text ? say : null;
  const voice = warn ? (
    <Quote who={warn.speaker} cast={CAST} tone="warn">
      {warn.text}
    </Quote>
  ) : task.speaker ? (
    <Quote who={task.speaker} cast={CAST} size={84}>
      {task.line}
    </Quote>
  ) : (
    <p className={fk.p}>{task.line}</p>
  );
  return (
    <>
      <p className={fk.eyebrow}>{eyebrow}</p>
      <h2 className={fk.h}>{task.title}</h2>
      {answer && (
        <Box title={`${CAST[answer.speaker].name.split(" ").pop()} on your last answer`} tone={answer.tone === "ok" ? "tint" : "amber"}>
          <p className={fk.small}>{answer.text}</p>
        </Box>
      )}
      {voice}
      {warn && task.speaker && <p className={fk.small}>{task.line}</p>}
      {"why" in task && task.why && (
        <Box title="Why" tone="tint">
          <p className={fk.small}>{task.why}</p>
        </Box>
      )}
      {task.kind === "read" && (
        <button type="button" className={fk.primary} onClick={() => send({ type: "next" })} autoFocus>
          Continue →
        </button>
      )}
      {task.kind === "bench" && <BenchPanel task={task} s={s} doStep={props.doStep} />}
      {task.kind === "watch" && <WatchPanel demo={s.demo} task={task} t={t} seen={clock?.seen ?? null} done={watchDone} onSee={() => props.setClock({ task: s.i, t, seen: Math.round(t) })} onDone={() => send({ type: "watched", seenAt: clock?.seen ?? null })} />}
      {task.kind === "decide" && <DecidePanel task={task} s={s} send={send} onInspect={props.onInspect} />}
    </>
  );
}

function BenchPanel({ task, s, doStep }: { task: BenchTask; s: State; doStep: () => void }) {
  const step = task.steps[s.sub];
  return (
    <>
      <ol className={fk.steps} aria-label="Steps">
        {task.steps.map((st, i) => (
          <li key={i} className={fk.step} data-state={i < s.sub ? "done" : i === s.sub ? "now" : "todo"}>
            {st.label}
          </li>
        ))}
      </ol>
      {step && (
        <button type="button" className={fk.primary} onClick={doStep}>
          {step.label} →
        </button>
      )}
      <p className={fk.small}>Or tap the orange ring.</p>
    </>
  );
}

function WatchPanel({ task, t, seen, done, onSee, onDone, demo }: { task: WatchTask; t: number; seen: number | null; done: boolean; onSee: () => void; onDone: () => void; demo: boolean }) {
  const pct = Math.min(100, (t / task.seconds) * 100);
  const speed = Math.round(task.seconds / (REAL_MS[task.what] / 1000));
  return (
    <>
      <div className={ex.meter} role="timer" aria-label={`${Math.floor(t)} of ${task.seconds} seconds`}>
        <span style={{ width: `${pct}%` }} />
        <b>
          {String(Math.floor(t)).padStart(2, "0")} / {task.seconds} s
        </b>
      </div>
      <p className={fk.small}>Sped up {speed}×.</p>
      {task.what === "adjust" || demo ? (
        <p className={fk.p}>{done ? "Done." : demo ? "Look for blue light." : "Eyes adjusting…"}</p>
      ) : (
        <>
          <button type="button" className={fk.primary} onClick={onSee} disabled={seen !== null || done}>
            {seen !== null ? `First light at ${seen} s` : "I see light"}
          </button>

          {done && (
            <button type="button" className={fk.secondary} onClick={onDone} autoFocus>
              {seen === null ? "Time's up · I saw nothing" : "Time's up · write it down"} →
            </button>
          )}
        </>
      )}
    </>
  );
}

function DecidePanel({ task, s, send, onInspect }: { task: DecideTask; s: State; send: (i: Input) => boolean; onInspect: (id: string) => void }) {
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

function FormPage({ task, s, send }: { task: DecideTask; s: State; send: (i: Input) => boolean }) {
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

function Done({ s, mode, saved, save, restart }: { s: State; mode: LabMode; saved: string | null; save: () => void; restart: () => void }) {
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

function Inspector({ id, onClose }: { id: string; onClose: () => void }) {
  const k = KIT.find((x) => x.id === id)!;
  const img = k.spot ? `/labs/luminol/item-${k.spot}.webp` : null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className={ex.modal} role="dialog" aria-modal="true" aria-label={k.name} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`${ex.modalCard} ${ex.inspect}`}>
        <div className={ex.inspectArt}>
          {/* eslint-disable-next-line @next/next/no-img-element -- pre-rendered close-up */}
          {img && <img src={img} alt="" />}
        </div>
        <div className={ex.inspectText}>
          <p className={fk.eyebrow}>Equipment · Fig. 3</p>
          <h2 className={fk.h}>{k.name}</h2>
          <p className={ex.qty}>{k.qty}</p>
          <p className={fk.p}>{k.about}</p>
          <Fig>{k.spot ? SPOT_NAME[k.spot] : k.name} · checked</Fig>
          <button type="button" className={fk.primary} onClick={onClose} autoFocus>
            ✓ Checked · put it back
          </button>
        </div>
      </div>
    </div>
  );
}
