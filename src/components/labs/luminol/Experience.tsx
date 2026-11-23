"use client";

/*
 * The Luminol lab, as one experience: an intro that opens the case, the 3D bench (Scene), the missions and their
 * guides (Dr. Okonkwo and Ray Delgado), the evidence log, Curie.AI where the class has it, and a final report.
 *
 * Every change to the experiment goes through procedure.apply, whether it came from a drag in the scene, a tap, or one
 * of the buttons in the side panel. The buttons are the full keyboard and screen-reader route through the lab.
 * Without WebGL, or by choice, the original 2D lab ("Simple view") is used instead.
 */
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CurieChat } from "@/components/curie/CurieChat";
import { Icon } from "@/components/ui/Icon";
import { LuminolLab, type LabResult } from "../LuminolLab";
import { CAST, CurieMark, Portrait } from "./cast";
import { Inspector } from "./Inspector";
import type { Quality } from "./models";
import { actionsFor, apply, BEAKER_LABEL, currentTask, describeGlow, DILUTION, glowOf, initialState, KIT_ITEMS, OBSERVE_SECONDS, PHASES, progress, RATING_LABEL, resultData, TASKS, type Action, type ItemId, type Rating, type Speaker, type State } from "./procedure";
import type { SceneEvent, View } from "./Scene";
import { LabAudio } from "./sound";
import styles from "./experience.module.css";

const Scene = dynamic(() => import("./Scene"), {
  ssr: false,
  loading: () => (
    <div className={styles.loading} role="status">
      <span className={styles.spinner} aria-hidden="true" />
      Setting up the bench…
    </div>
  ),
});

export type LabMode = "demo" | "class" | "teacher" | "learner";
export type CurieSetup = { available: boolean; lessonSlug: string; lessonTitle: string } | null;

/** Real time it takes to watch a beaker for the procedure's 30 seconds (sped up, and said so on screen). */
const WATCH_MS = 6000;

/** Reads a browser-only value without an effect: the server (and first paint) gets `server`. */
function useClient<T>(read: () => T, server: T, subscribe: (cb: () => void) => () => void = () => () => {}) {
  return useSyncExternalStore(subscribe, read, () => server);
}
const REDUCED = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (cb: () => void) => {
  const mq = window.matchMedia(REDUCED);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
let webglCache: boolean | null = null;
function hasWebGL() {
  if (webglCache !== null) return webglCache;
  try {
    const c = document.createElement("canvas");
    webglCache = !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    webglCache = false;
  }
  return webglCache;
}

function detectQuality(): Quality {
  if (typeof navigator === "undefined") return "high";
  const cores = navigator.hardwareConcurrency ?? 8;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  return cores <= 4 || mem <= 4 ? "low" : "high";
}

export function LuminolExperience({ mode, onSave, curie }: { mode: LabMode; onSave: (r: LabResult) => Promise<void>; curie: CurieSetup }) {
  const [s, setS] = useState<State>(initialState);
  const stateRef = useRef(s);
  const [started, setStarted] = useState(false);
  const [lastEvent, setLastEvent] = useState<SceneEvent | null>(null);
  const [override, setOverride] = useState<{ speaker: Speaker; text: string; n: number; task: number } | null>(null);
  const [toast, setToast] = useState<{ text: string; n: number } | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [emphasis, setEmphasis] = useState(false);
  const [watch, setWatch] = useState<{ start: number; pct: number } | null>(null);
  const [inspecting, setInspecting] = useState<ItemId | null>(null);
  const [tab, setTab] = useState<"step" | "log" | "kit" | "curie">("step");
  const [chosenQuality, setQuality] = useState<Quality | null>(null);
  const [sound, setSound] = useState(false);
  const [chosenSimple, setSimple] = useState(false);
  const webgl = useClient(hasWebGL, true);
  const reduced = useClient(() => window.matchMedia(REDUCED).matches, false, subscribeReduced);
  const detected = useClient(detectQuality, "high" as Quality);
  const quality = chosenQuality ?? detected;
  const simple = chosenSimple || !webgl;
  const [announce, setAnnounce] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const audio = useRef<LabAudio | null>(null);
  const counter = useRef(0);

  const task = currentTask(s);
  /** Something a guide says in reply (a warning, a hint). It lasts until the step changes. */
  const say = useCallback((speaker: Speaker, text: string) => setOverride((o) => ({ speaker, text, n: (o?.n ?? 0) + 1, task: stateRef.current.task })), []);
  // Otherwise the current step's guide is saying what to do.
  const line = override && override.task === s.task ? override : task ? { speaker: task.speaker, text: task.line, n: -s.task } : { speaker: "mara" as Speaker, text: "", n: 0 };

  const cue = (a: Action) => {
    const p = audio.current;
    if (!p) return;
    const map: Partial<Record<Action["type"], Parameters<LabAudio["play"]>[0]>> = { openLid: "lid", pour: "pour", drop: "drop", fillPipette: "click", toSleeve: "slide", empty: "pour", setRoom: "switch", wear: "click", predict: "success", record: "success", rate: "success", limit: "success", finish: "achievement" };
    const c = map[a.type];
    if (c) p.play(c);
  };

  /** The one way anything changes. Returns whether the action happened. */
  const act = useCallback((a: Action) => {
    const r = apply(stateRef.current, a);
    stateRef.current = r.state;
    setS(r.state);
    setLastEvent({ n: ++counter.current, action: a, ok: r.ok });
    if (!r.ok && r.feedback) {
      say(r.feedback.speaker, r.feedback.text);
      setAnnounce(`${CAST[r.feedback.speaker].name}: ${r.feedback.text}`);
      audio.current?.play("error");
    } else if (r.ok) {
      cue(a);
      if (r.achievement) {
        setToast({ text: r.achievement, n: counter.current });
        setTimeout(() => audio.current?.play("achievement"), 350);
      }
      const t = currentTask(r.state);
      if (t) setAnnounce(`Done. Next: ${t.objective}.`);
    }
    return r.ok;
  }, [say]);

  const inspect = useCallback(
    (item: ItemId) => {
      act({ type: "inspect", item });
      setInspecting(item);
      audio.current?.play("click");
    },
    [act],
  );

  // Watching a beaker in the sleeve: the procedure's 30 seconds, shown sped up.
  const startWatch = useCallback(() => {
    const t = currentTask(stateRef.current);
    if (!t?.id.startsWith("observe") || watch) return;
    setWatch({ start: performance.now(), pct: 0 });
  }, [watch]);
  useEffect(() => {
    if (!watch) return;
    let raf = 0;
    let lastTick = -1;
    const dur = reduced ? 1500 : WATCH_MS;
    const step = () => {
      const pct = Math.min(1, (performance.now() - watch.start) / dur);
      const sec = Math.floor(pct * 6);
      if (sec !== lastTick) {
        lastTick = sec;
        audio.current?.play("tick");
      }
      if (pct >= 1) {
        setWatch(null);
        const st = stateRef.current;
        const b = st.sleeve ? st.beakers[st.sleeve] : null;
        const g = b ? glowOf(b, st.room) : 0;
        act({ type: "observe" });
        if (g > 0) audio.current?.play("glow");
        const what = st.sleeve === "test" && b?.sample ? `Tube ${b.sample}` : st.sleeve ? BEAKER_LABEL[st.sleeve] : "The beaker";
        setAnnounce(`${what}: you see ${describeGlow(g)}.`);
        return;
      }
      setWatch((w) => (w ? { ...w, pct } : w));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per watch
  }, [watch?.start]);

  // Show me: make the targets pulse and reframe the camera for a few seconds.
  const [reframe, setReframe] = useState(0);
  const showMe = () => {
    setEmphasis(true);
    setReframe((n) => n + 1);
    setTimeout(() => setEmphasis(false), 4000);
    if (task) say(task.speaker, task.line);
  };

  const toggleSound = async () => {
    if (sound) {
      audio.current?.disable();
      setSound(false);
    } else {
      audio.current ??= new LabAudio();
      await audio.current.enable();
      setSound(true);
    }
  };

  const begin = async (withSound: boolean) => {
    if (withSound && !sound) await toggleSound();
    setStarted(true);
  };

  const inSleeve = s.sleeve ? s.beakers[s.sleeve] : null;
  const lookingIn = !!task && s.sleeve !== null && /^(observe|record|rate)/.test(task.id);
  const view: View = useMemo(() => {
    if (!started) return "intro";
    if (lookingIn || watch) return "observe";
    if (!task) return "bench";
    if (task.focus === "kit") return "kit";
    return task.focus;
    // reframe forces a new value object for "show me"
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, lookingIn, watch, task, reframe]);
  const viewKey = `${view}-${reframe}`;

  const phaseIndex = task ? PHASES.findIndex((p) => p.id === task.phase) : PHASES.length - 1;
  const phase = PHASES[Math.max(0, phaseIndex)];
  const glowNow = inSleeve && (watch || s.observed) ? glowOf(inSleeve, s.room) : 0;

  const save = async () => {
    await onSave(resultData(s) as LabResult);
    setSaved(mode === "demo" ? "This is the demo, so nothing was saved." : mode === "learner" ? "Done. Results from a student account aren't stored; write them in your evidence log." : mode === "teacher" ? "Saved to your account." : "Saved. Your teacher can see your results.");
  };
  const restart = () => {
    const fresh = initialState();
    stateRef.current = fresh;
    setS(fresh);
    setOverride(null);
    setSaved(null);
    setHeld(null);
    setWatch(null);
  };

  if (simple)
    return (
      <div className={styles.simpleWrap}>
        <div className={styles.simpleBar}>
          <p>{webgl ? "Simple view: the same lab, without the 3D bench." : "This device can't show the 3D lab, so here is the simple version. Your results count the same."}</p>
          {webgl && (
            <button type="button" className="btn btn-sm" onClick={() => setSimple(false)}>
              Back to the 3D lab
            </button>
          )}
        </div>
        <LuminolLab onSave={onSave} />
      </div>
    );

  return (
    <section className={styles.lab} aria-label="Luminol Forensics Kit online lab" data-full={!started || s.done || undefined}>
      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>
      <div className={styles.stage} data-dark={s.room === "dark" || undefined}>
        <div className={styles.canvas} aria-hidden="true">
          <Scene
            key={quality}
            state={s}
            act={act}
            onInspect={inspect}
            onSleeve={startWatch}
            onRefuse={(t) => say("ray", t)}
            lastEvent={lastEvent}
            emphasis={emphasis}
            quality={quality}
            reducedMotion={reduced}
            observing={!!watch || s.observed}
            view={view}
            viewKey={viewKey}
            held={held}
            setHeld={setHeld}
            onHover={setHover}
          />
        </div>

        {/* goggles on: a faint visor edge, so the person can tell they're suited up */}
        {s.goggles && <div className={styles.visor} aria-hidden="true" />}

        {!started && <Intro onBegin={begin} onSimple={() => setSimple(true)} />}

        {started && !s.done && (
          <>
            <div className={styles.mission}>
              <p className={styles.missionKicker}>
                Mission {phaseIndex + 1} of {PHASES.length} · {phase.title} <span>{phase.section}</span>
              </p>
              <p className={styles.objective}>{task?.objective}</p>
              <div className={styles.track} role="progressbar" aria-label="Lab progress" aria-valuemin={0} aria-valuemax={TASKS.length} aria-valuenow={s.task}>
                <span style={{ width: `${progress(s) * 100}%` }} />
              </div>
              <ol className={styles.phases} aria-hidden="true">
                {PHASES.map((p, i) => (
                  <li key={p.id} data-state={i < phaseIndex ? "done" : i === phaseIndex ? "now" : "next"} title={p.title} />
                ))}
              </ol>
              <button type="button" className={styles.showMe} onClick={showMe}>
                <Icon name="search" size={15} /> Show me
              </button>
            </div>

            <div className={styles.tools}>
              <button type="button" className={styles.tool} aria-pressed={sound} onClick={toggleSound} title={sound ? "Sound on" : "Sound off"}>
                <Icon name={sound ? "spark" : "x"} size={16} /> Sound
              </button>
              <button type="button" className={styles.tool} onClick={() => setQuality(quality === "high" ? "low" : "high")} aria-label={`Graphics quality: ${quality}. Switch to ${quality === "high" ? "low" : "high"}.`} title="Graphics quality">
                <Icon name="grid" size={16} /> {quality === "high" ? "High" : "Low"}
              </button>
              <button type="button" className={styles.tool} onClick={() => setSimple(true)}>
                Simple view
              </button>
            </div>

            {hover && <p className={styles.hoverTag}>{hover}</p>}
            {held && (
              <p className={styles.heldTag}>
                Holding: <strong>{held.replace("bottle-", "Solution ").replace("beaker-", "").replace("pipette", s.pipette ? `Pipette (tube ${s.pipette})` : "Pipette").toUpperCase()}</strong>
                <button type="button" onClick={() => setHeld(null)}>
                  Put down
                </button>
              </p>
            )}

            {task?.id.startsWith("observe") && (
              <div className={styles.watch}>
                {watch ? (
                  <>
                    <span className={styles.watchRing} style={{ ["--p" as string]: watch.pct }} aria-hidden="true" />
                    <span>
                      <strong>{Math.round(watch.pct * OBSERVE_SECONDS)} s</strong> of {OBSERVE_SECONDS} s · sped up
                    </span>
                  </>
                ) : (
                  <button type="button" className="btn btn-solid" onClick={startWatch}>
                    <Icon name="clock" size={16} /> Watch for {OBSERVE_SECONDS} seconds
                  </button>
                )}
              </div>
            )}

            {(watch || s.observed) && inSleeve && /^(observe|record|rate)/.test(task?.id ?? "") && (
              <p className={styles.observation} data-glow={glowNow > 0 || undefined}>
                {watch ? "Watching…" : `You see ${describeGlow(glowNow)}.`}
              </p>
            )}

            <Dialogue key={`${line.n}-${line.text}`} speaker={line.speaker} text={line.text} reduced={reduced} />
          </>
        )}

        {toast && <Achievement key={toast.n} text={toast.text} onDone={() => setToast(null)} />}
        {s.done && <Report s={s} mode={mode} saved={saved} onSave={save} onRestart={restart} />}
        {inspecting && <Inspector item={inspecting} quality={quality} onClose={() => setInspecting(null)} />}
      </div>

      {started && !s.done && (
        <aside className={styles.panel} aria-label="Lab controls and evidence">
          <div className={styles.tabs} role="tablist" aria-label="Lab panel">
            {(
              [
                ["step", "This step"],
                ["log", "Evidence log"],
                ["kit", "Kit"],
                ["curie", "Curie.AI"],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`pane-${id}`} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>
          <div className={styles.pane} role="tabpanel" id={`pane-${tab}`} aria-labelledby={`tab-${tab}`}>
            {tab === "step" && <StepPane s={s} act={act} startWatch={startWatch} watching={!!watch} />}
            {tab === "log" && <EvidenceLog s={s} />}
            {tab === "kit" && <KitPane s={s} onInspect={inspect} />}
            {tab === "curie" && <CuriePane mode={mode} curie={curie} />}
          </div>
        </aside>
      )}
    </section>
  );
}

// ---------- Pieces ----------

function Intro({ onBegin, onSimple }: { onBegin: (sound: boolean) => void; onSimple: () => void }) {
  const [withSound, setWithSound] = useState(false);
  return (
    <div className={styles.intro}>
      <div className={styles.introCard}>
        <p className={styles.caseNo}>Case LMN-2026 · Cerritos Science Museum</p>
        <h2 className={styles.introTitle}>Find your limit.</h2>
        <p className={styles.introText}>Last night someone broke into the gem gallery and mopped the floor. The mop water looks perfectly clean. Your job: find out how small a trace the luminol test can still see.</p>
        <ul className={styles.team} aria-label="Your team">
          {(["mara", "ray"] as const).map((who) => (
            <li key={who}>
              <Portrait who={who} size={64} />
              <div>
                <strong>{CAST[who].name}</strong>
                <span className={styles.badge}>
                  {CAST[who].role} · Badge {CAST[who].badge}
                </span>
                <p>{CAST[who].bio}</p>
              </div>
            </li>
          ))}
        </ul>
        <label className={styles.soundOpt}>
          <input type="checkbox" checked={withSound} onChange={(e) => setWithSound(e.target.checked)} /> Play lab sounds
        </label>
        <div className={styles.introCtas}>
          <button type="button" className="btn btn-solid btn-lg" onClick={() => onBegin(withSound)} autoFocus>
            Open the case <Icon name="arrow" size={16} />
          </button>
          <button type="button" className="btn btn-ghost" onClick={onSimple}>
            Use the simple view
          </button>
        </div>
        <p className={styles.introHint}>Drag tools onto what they&apos;re used on, or tap. Drag the background to look around. Every step can also be done with the buttons beside the bench.</p>
      </div>
    </div>
  );
}

/** The guide's line, typed out. Remounted (by key) for each new line, so it always starts from the beginning. */
function Dialogue({ speaker, text, reduced }: { speaker: Speaker; text: string; reduced: boolean }) {
  const [shown, setShown] = useState(reduced ? text : "");
  useEffect(() => {
    if (reduced) return;
    let i = 0;
    const id = setInterval(() => {
      i += 2;
      setShown(text.slice(0, i));
      if (i >= text.length) clearInterval(id);
    }, 16);
    return () => clearInterval(id);
  }, [text, reduced]);
  if (!text) return null;
  const c = CAST[speaker];
  return (
    <div className={styles.dialogue}>
      <Portrait who={speaker} size={56} />
      <div>
        <p className={styles.speaker}>
          {c.name} <span>· {c.role}</span>
        </p>
        <p className={styles.line} aria-hidden="true">
          {shown}
        </p>
        <p className="sr-only">{text}</p>
      </div>
    </div>
  );
}

function Achievement({ text, onDone }: { text: string; onDone: () => void }) {
  useEffect(() => {
    const id = setTimeout(onDone, 2800);
    return () => clearTimeout(id);
  }, [onDone]);
  return (
    <div className={styles.achievement} role="status">
      <span className={styles.medal} aria-hidden="true">
        <Icon name="check" size={20} />
      </span>
      <span>
        <small>Milestone</small>
        <strong>{text}</strong>
      </span>
    </div>
  );
}

/** The decisions for the current step, then a button for every scene action (the keyboard route). */
function StepPane({ s, act, startWatch, watching }: { s: State; act: (a: Action) => boolean; startWatch: () => void; watching: boolean }) {
  const t = currentTask(s);
  if (!t) return null;
  const buttons = actionsFor(s);
  const lastRated = s.ratings.findLastIndex((r) => r !== null);
  return (
    <div className={styles.step}>
      <h3 className={styles.paneTitle}>{t.objective}</h3>
      {t.why && <p className={styles.why}>{t.why}</p>}

      {t.decision === "predict" && (
        <fieldset className={styles.choices}>
          <legend>The last tube that will still glow</legend>
          {DILUTION.map((d, i) => (
            <button key={d} type="button" className={styles.choice} onClick={() => act({ type: "predict", tube: i + 1 })}>
              <strong>Tube {i + 1}</strong>
              <span>{d}</span>
            </button>
          ))}
        </fieldset>
      )}
      {t.decision === "record" && (
        <fieldset className={styles.choices}>
          <legend>Did {t.id.endsWith("control") ? "CONTROL" : "POSITIVE"} glow?</legend>
          <button type="button" className={styles.choice} onClick={() => act({ type: "record", beaker: t.id.endsWith("control") ? "control" : "positive", glowed: true })}>
            <strong>Yes, it glowed</strong>
          </button>
          <button type="button" className={styles.choice} onClick={() => act({ type: "record", beaker: t.id.endsWith("control") ? "control" : "positive", glowed: false })}>
            <strong>No glow</strong>
          </button>
        </fieldset>
      )}
      {t.decision === "rate" && (
        <fieldset className={styles.choices}>
          <legend>Rate the glow of tube {t.id.split("-")[1]}</legend>
          {RATING_LABEL.map((label, r) => (
            <button key={label} type="button" className={styles.choice} onClick={() => act({ type: "rate", tube: Number(t.id.split("-")[1]), rating: r as Rating })}>
              <strong>{r}</strong>
              <span>{label.slice(2)}</span>
            </button>
          ))}
        </fieldset>
      )}
      {t.decision === "limit" && (
        <>
          <EvidenceLog s={s} compact />
          <fieldset className={styles.choices}>
            <legend>Our limit of detection: the last tube that glowed</legend>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" className={styles.choice} onClick={() => act({ type: "limit", tube: n })}>
                <strong>Tube {n}</strong>
                <span>{DILUTION[n - 1]}</span>
              </button>
            ))}
          </fieldset>
        </>
      )}
      {t.decision === "finish" && (
        <div className={styles.verdict}>
          <p>
            You predicted <strong>tube {s.prediction}</strong>. Your evidence says <strong>tube {s.limit}</strong>.
          </p>
          <p>{s.prediction === s.limit ? "Your prediction held up against the evidence." : s.prediction! < s.limit! ? "The test saw further than you predicted: it detects much fainter traces than most people expect." : "The test didn't reach as far as you predicted."}</p>
          <button type="button" className="btn btn-solid" onClick={() => act({ type: "finish" })}>
            Close the case file
          </button>
        </div>
      )}

      {t.id.startsWith("observe") && (
        <button type="button" className="btn btn-solid btn-block" onClick={startWatch} disabled={watching}>
          {watching ? "Watching…" : `Watch for ${OBSERVE_SECONDS} seconds`}
        </button>
      )}

      {!!buttons.length && (
        <div className={styles.doIt}>
          <p className={styles.doItLabel}>Do it with buttons</p>
          {buttons.map((b) => (
            <button key={b.label} type="button" className="btn btn-sm btn-block" onClick={() => act(b.action)}>
              {b.label}
            </button>
          ))}
        </div>
      )}
      {lastRated >= 0 && t.phase === "series" && (
        <p className={styles.why}>
          Last result: tube {lastRated + 1}, rated {s.ratings[lastRated]}.
        </p>
      )}
    </div>
  );
}

function EvidenceLog({ s, compact = false }: { s: State; compact?: boolean }) {
  const yn = (v: boolean | null) => (v === null ? "—" : v ? "YES" : "NO");
  return (
    <div className={styles.log}>
      {!compact && <h3 className={styles.paneTitle}>Evidence log · Case LMN-2026</h3>}
      {!compact && (
        <dl className={styles.facts}>
          <div>
            <dt>Prediction (A.0)</dt>
            <dd>{s.prediction ? `Tube ${s.prediction}` : "—"}</dd>
          </div>
          <div>
            <dt>POSITIVE glowed?</dt>
            <dd>{yn(s.controls.positive)}</dd>
          </div>
          <div>
            <dt>CONTROL glowed?</dt>
            <dd>{yn(s.controls.control)}</dd>
          </div>
          <div>
            <dt>Room lights</dt>
            <dd>{s.room === "dark" ? "Off" : "Dimmed"}</dd>
          </div>
        </dl>
      )}
      <table className={styles.logTable}>
        <caption className="sr-only">Glow rating for each tube (3 bright, 2 dim, 1 barely, 0 none)</caption>
        <thead>
          <tr>
            <th scope="col">Tube</th>
            <th scope="col">Dilution</th>
            <th scope="col">Glow</th>
          </tr>
        </thead>
        <tbody>
          {DILUTION.map((d, i) => (
            <tr key={d}>
              <th scope="row">{i + 1}</th>
              <td>{d}</td>
              <td>
                {s.ratings[i] === null ? (
                  "—"
                ) : (
                  <span className={styles.rating}>
                    <span className={styles.ratingBar} style={{ width: `${(s.ratings[i]! / 3) * 100}%` }} aria-hidden="true" />
                    {s.ratings[i]}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!compact && s.limit && (
        <p className={styles.why}>
          Limit of detection: <strong>tube {s.limit}</strong> ({DILUTION[s.limit - 1]}).
        </p>
      )}
    </div>
  );
}

function KitPane({ s, onInspect }: { s: State; onInspect: (i: ItemId) => void }) {
  return (
    <div>
      <h3 className={styles.paneTitle}>What&apos;s on the bench</h3>
      <ul className={styles.kit}>
        {KIT_ITEMS.map((i) => (
          <li key={i.id}>
            <span>
              <strong>{i.name}</strong>
              <small>{i.inKit ? "In the kit" : "From the classroom"}</small>
            </span>
            {s.inspected.includes(i.id) && <Icon name="check" size={15} className={styles.seen} />}
            <button type="button" className="btn btn-xs" onClick={() => onInspect(i.id)} disabled={!s.lidOpen && i.inKit}>
              Inspect
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CuriePane({ mode, curie }: { mode: LabMode; curie: CurieSetup }) {
  return (
    <div className={styles.curie}>
      <div className={styles.curieHead}>
        <CurieMark size={40} />
        <div>
          <h3 className={styles.paneTitle}>Curie.AI</h3>
          <p className={styles.why}>An AI lab partner. It gives hints, not answers, and your teacher can read every chat.</p>
        </div>
      </div>
      {curie?.available ? (
        <CurieChat lessons={[{ slug: curie.lessonSlug, title: curie.lessonTitle }]} />
      ) : (
        <p className={styles.curieOff}>
          {mode === "class"
            ? "Your teacher hasn't turned Curie.AI on for your class. Ask Dr. Okonkwo and Ray instead: press “Show me” for a hint."
            : mode === "teacher"
              ? "Turn Curie.AI on for a class in that class's Settings tab, and switch this lab on for the class. Your students will see Curie here."
              : "Curie.AI is available inside a class, when the teacher turns it on. In this lab, press “Show me” for a hint from the team."}
        </p>
      )}
    </div>
  );
}

function Report({ s, mode, saved, onSave, onRestart }: { s: State; mode: LabMode; saved: string | null; onSave: () => void; onRestart: () => void }) {
  const controlsOk = s.controls.control === false && s.controls.positive === true;
  return (
    <div className={styles.report}>
      <div className={styles.reportCard}>
        <p className={styles.caseNo}>Case LMN-2026 · Lab report</p>
        <h2 className={styles.introTitle}>Case file closed.</h2>
        <div className={styles.reportGrid}>
          <div className={styles.reportStat}>
            <small>Limit of detection</small>
            <strong>Tube {s.limit}</strong>
            <span>{s.limit ? DILUTION[s.limit - 1] : ""}</span>
          </div>
          <div className={styles.reportStat}>
            <small>Your prediction</small>
            <strong>Tube {s.prediction}</strong>
            <span>{s.prediction === s.limit ? "Matched the evidence" : "Checked against the evidence"}</span>
          </div>
          <div className={styles.reportStat}>
            <small>Controls</small>
            <strong>{controlsOk ? "Passed" : "Check"}</strong>
            <span>Water dark, tube 1 glowed</span>
          </div>
        </div>
        <EvidenceLog s={s} compact />
        <div className={styles.dialogueStatic}>
          <Portrait who="mara" size={52} />
          <p>
            <strong>{CAST.mara.name}:</strong> Tube 5 holds a millionth of what tube 1 holds, and in the dark it can still be seen. That&apos;s why a mopped floor isn&apos;t clean to chemistry. Next, in A.4, the whole class pools results: one group can be a fluke, thirty make a pattern.
          </p>
        </div>
        <div className={styles.explain}>
          <h3>Explain (write it in your evidence log)</h3>
          <p>Was your prediction from A.0 correct? Use your data to explain why or why not.</p>
        </div>
        <div className={styles.introCtas}>
          {!saved ? (
            <button type="button" className="btn btn-solid btn-lg" onClick={onSave}>
              {mode === "class" ? "Hand in my results" : mode === "teacher" ? "Save results" : "Finish"}
            </button>
          ) : (
            <p className="alert alert-success" role="status">
              <Icon name="check" size={16} /> {saved}
            </p>
          )}
          <button type="button" className="btn" onClick={onRestart}>
            Run it again
          </button>
          {mode === "class" && (
            <Link href="/class" className="btn btn-ghost">
              Back to my class
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
