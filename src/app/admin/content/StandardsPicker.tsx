"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { NGSS_DOMAIN_LABEL, NGSS_HS, type Standard } from "@/lib/ngss-hs";

// NGSS high-school standards as checkboxes with a live search and discipline filter. Every box stays in the form
// (filtered ones are only hidden), so saving keeps codes that are scrolled or filtered out of view.
export function StandardsPicker({ selected }: { selected: string[] }) {
  const [q, setQ] = useState("");
  const [domain, setDomain] = useState<Standard["domain"] | "">("");
  const [on, setOn] = useState(() => new Set(selected));
  const n = q.trim().toLowerCase();
  const match = (s: Standard) => (!domain || s.domain === domain) && (!n || s.code.toLowerCase().includes(n) || s.title.toLowerCase().includes(n) || s.topic.toLowerCase().includes(n));
  const shown = NGSS_HS.filter(match).length;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="st-toolbar" style={{ margin: 0 }}>
        <div className="st-chips" role="group" aria-label="Discipline">
          <button type="button" className="st-chip" aria-pressed={!domain} onClick={() => setDomain("")}>
            All
          </button>
          {(Object.keys(NGSS_DOMAIN_LABEL) as Standard["domain"][]).map((d) => (
            <button key={d} type="button" className="st-chip" aria-pressed={domain === d} onClick={() => setDomain(d)}>
              {NGSS_DOMAIN_LABEL[d]}
            </button>
          ))}
        </div>
        <div className="st-search">
          <Icon name="search" size={15} />
          <label className="sr-only" htmlFor="std-q">
            Search standards
          </label>
          <input id="std-q" className="input" placeholder="Code, topic or words" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <p className="hint" style={{ margin: 0 }}>
        {on.size} selected · showing {shown} of {NGSS_HS.length}
      </p>
      <ul style={{ listStyle: "none", padding: 0, margin: 0, maxHeight: 320, overflowY: "auto", border: "1px solid var(--st-border)", borderRadius: 12 }}>
        {NGSS_HS.map((s) => (
          <li key={s.code} hidden={!match(s)} style={{ padding: "8px 12px", borderBottom: "1px solid var(--st-border)" }}>
            <label className="row" style={{ gap: 10, alignItems: "flex-start", cursor: "pointer" }}>
              <input
                type="checkbox"
                name="code"
                value={s.code}
                checked={on.has(s.code)}
                onChange={(e) =>
                  setOn((prev) => {
                    const next = new Set(prev);
                    if (e.target.checked) next.add(s.code);
                    else next.delete(s.code);
                    return next;
                  })
                }
              />
              <span>
                <strong>{s.code}</strong> <span className="hint">· {s.topic}</span>
                <br />
                <span>{s.title}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
