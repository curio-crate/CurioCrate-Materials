"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { assignTaskAction } from "./actions";

type Director = { id: string; name: string; roleLabel: string; department: string };
type Option = { id: string; name: string };

const pad = (n: number) => String(n).padStart(2, "0");
/** Tomorrow at 5 pm, in the browser's own time zone, as a datetime-local value. */
function tomorrowFive() {
  const d = new Date(Date.now() + 86400_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T17:00`;
}

// The deadline is picked in the head's own time zone and sent as an exact moment (ISO), so everyone sees the same
// deadline in their own local time.
export function AssignForm({ directors, dept, kits = [], lessons = [], open = [], defaultKit = "" }: { directors: Director[]; dept: string; kits?: Option[]; lessons?: Option[]; open?: Option[]; defaultKit?: string }) {
  const [due, setDue] = useState(tomorrowFive);
  const [start, setStart] = useState("");
  const startIso = (() => {
    if (!start) return "";
    const t = new Date(`${start}T09:00`);
    return Number.isNaN(t.getTime()) ? "" : t.toISOString();
  })();
  const iso = (() => {
    const t = new Date(due);
    return Number.isNaN(t.getTime()) ? "" : t.toISOString();
  })();
  const groups = ["Curriculum", "Production"].map((g) => ({ g, people: directors.filter((d) => d.department === g) })).filter((x) => x.people.length);
  return (
    <form action={assignTaskAction} className="st-card stack" style={{ gap: 14 }} aria-labelledby="assign-h">
      <div>
        <h2 id="assign-h" className="st-h2">
          Give a to-do
        </h2>
        <p className="hint">Goes to a Director of Curriculum or a Product Officer. Their department sees it with the deadline and who gave it; you&apos;re notified when it&apos;s done.</p>
      </div>
      <input type="hidden" name="d" value={dept} />
      <input type="hidden" name="due" value={iso} />
      <input type="hidden" name="start" value={startIso} />
      <div className="field">
        <label className="label" htmlFor="task-title">
          To-do
        </label>
        <input id="task-title" name="title" className="input" required minLength={3} maxLength={200} placeholder="e.g. Finish the Magnetism teacher manual" />
      </div>
      <div className="st-fields">
        <div className="field">
          <label className="label" htmlFor="task-who">
            Give to
          </label>
          <select id="task-who" name="assignee" className="select" required defaultValue="">
            <option value="" disabled>
              {directors.length ? "Choose a person" : "No Directors of Curriculum or Product Officers yet"}
            </option>
            {groups.map(({ g, people }) => (
              <optgroup key={g} label={g}>
                {people.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.roleLabel})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="task-due">
            Deadline
          </label>
          <input id="task-due" type="datetime-local" className="input" required value={due} onChange={(e) => setDue(e.target.value)} />
        </div>
      </div>
      <div className="st-fields">
        <div className="field">
          <label className="label" htmlFor="task-kit">
            Kit <span className="hint">(optional)</span>
          </label>
          <select id="task-kit" name="kitId" className="select" defaultValue={defaultKit}>
            <option value="">No kit</option>
            {kits.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="task-lesson">
            Lesson <span className="hint">(optional)</span>
          </label>
          <select id="task-lesson" name="contentId" className="select" defaultValue="">
            <option value="">No lesson</option>
            {lessons.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="task-start">
            Starts <span className="hint">(optional, for the timeline)</span>
          </label>
          <input id="task-start" type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div className="field">
          <label className="label" htmlFor="task-deps">
            Waits for <span className="hint">(can&apos;t be done before these)</span>
          </label>
          <select id="task-deps" name="dependsOn" className="select" multiple size={Math.min(4, Math.max(2, open.length))}>
            {open.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label className="label" htmlFor="task-notes">
          Notes <span className="hint">(optional)</span>
        </label>
        <textarea id="task-notes" name="notes" className="textarea" rows={2} maxLength={2000} />
      </div>
      <div>
        <button className="btn btn-solid" disabled={!directors.length || !iso}>
          <Icon name="send" size={16} /> Give to-do
        </button>
      </div>
    </form>
  );
}
