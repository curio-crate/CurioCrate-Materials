"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import styles from "./teacher-curie.module.css";

type Card = { id: string; kind: string; label: string; status: "pending" | "done" | "failed"; result?: string; quantity?: number; unitCents?: number | null };
type Output = { id: string; title: string; kind: string };
type Draft = { kind: "message"; to: string; subject: string; body: string };
export type Turn = { id: string | null; role: "teacher" | "curie"; text: string; cards?: Card[]; outputs?: Output[]; drafts?: Draft[]; tools?: string[] };

const TOOL_WORDS: Record<string, string> = {
  get_teaching_context: "Reading your classes and notes",
  search_lessons: "Looking up lessons",
  get_lesson: "Opening the lesson",
  compute_materials: "Working out what you need",
  get_class_progress: "Counting results",
  get_school_orders: "Checking school orders",
  adapt_lesson: "Saving a plan",
  make_handout: "Making a handout",
};

const money = (c: number) => `$${(c / 100).toFixed(2)}`;

/**
 * Curie for teachers. Answers stream in; anything that changes something arrives as a card with one Confirm button.
 * Used on the Curie page and in the slide-in panel.
 */
export function TeacherCurie({ initial = [], threadId: startThread = null, chips, classId, page, autoAsk, compact = false, left, per = "today" }: { initial?: Turn[]; threadId?: string | null; chips: string[]; classId?: string | null; page?: string; autoAsk?: string | null; compact?: boolean; left?: number | null; per?: "today" | "this month" }) {
  const [turns, setTurns] = useState<Turn[]>(initial);
  const [thread, setThread] = useState<string | null>(startThread);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [text, setText] = useState("");
  const [remaining, setRemaining] = useState(left ?? null);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [turns, status]);

  async function ask(q: string) {
    const message = q.trim();
    if (!message || busy) return;
    setBusy(true);
    setText("");
    setRemaining((r) => (r == null ? r : Math.max(0, r - 1)));
    setStatus("Curie is thinking…");
    setTurns((t) => [...t, { id: null, role: "teacher", text: message }, { id: null, role: "curie", text: "" }]);
    const patch = (f: (c: Turn) => Turn) => setTurns((t) => [...t.slice(0, -1), f(t[t.length - 1])]);
    try {
      const res = await fetch("/api/curie/teacher", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message, threadId: thread, classId, page }) });
      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        patch((c) => ({ ...c, text: err.error ?? "Curie couldn't answer. Try again." }));
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const e = JSON.parse(line) as { t: string; [k: string]: unknown };
          if (e.t === "thread") setThread(e.id as string);
          else if (e.t === "text") {
            setStatus("");
            patch((c) => ({ ...c, text: c.text + (e.d as string) }));
          } else if (e.t === "tool") setStatus(`${TOOL_WORDS[e.name as string] ?? "Working"}…`);
          else if (e.t === "cards") patch((c) => ({ ...c, cards: e.cards as Card[] }));
          else if (e.t === "extras") patch((c) => ({ ...c, outputs: e.outputs as Output[], drafts: e.drafts as Draft[] }));
          else if (e.t === "done") patch((c) => ({ ...c, id: e.messageId as string }));
          else if (e.t === "error") patch((c) => ({ ...c, text: e.message as string }));
        }
      }
    } catch {
      patch((c) => ({ ...c, text: c.text || "Curie couldn't answer. Check your connection and try again." }));
    } finally {
      setBusy(false);
      setStatus("");
      input.current?.focus();
    }
  }

  // A question that came with the link (from Teach's "Ask Curie" box or a chip) is asked once on arrival. The timer is
  // cancelled on cleanup, so React's development double-run still asks exactly once.
  useEffect(() => {
    if (!autoAsk) return;
    const t = setTimeout(() => void ask(autoAsk), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ask once, on mount
  }, [autoAsk]);

  async function confirm(messageId: string | null, card: Card) {
    if (!messageId) return;
    const res = await fetch("/api/curie/teacher/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messageId, cardId: card.id }) });
    const r = (await res.json().catch(() => ({}))) as { status?: Card["status"]; result?: string; error?: string };
    setTurns((t) => t.map((x) => (x.id === messageId ? { ...x, cards: x.cards?.map((c) => (c.id === card.id ? { ...c, status: r.status ?? "failed", result: r.result ?? r.error } : c)) } : x)));
  }

  return (
    <div className={`${styles.chat} ${compact ? styles.compact : ""}`}>
      <div className={styles.log} aria-live="polite" aria-busy={busy}>
        {!turns.length && (
          <div className={styles.hello}>
            <p className={styles.helloTitle}>Ask Curie</p>
            <p className={styles.muted}>Plans around your curriculum, explains, adapts, and does the busywork. Anything that changes something waits for your Confirm.</p>
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className={styles.turn} data-role={t.role}>
            {t.role === "teacher" ? (
              <p className={styles.mine}>{t.text}</p>
            ) : (
              <div className={styles.curie}>
                {t.text ? <p className={styles.answer}>{t.text}</p> : busy && i === turns.length - 1 ? <p className={styles.muted}>{status || "Curie is thinking…"}</p> : null}
                {t.cards?.map((c) => (
                  <div key={c.id} className={styles.card} data-status={c.status}>
                    <span>
                      {c.label}
                      {c.kind === "cart" && c.unitCents != null && c.quantity ? <span className={styles.muted}> · {money(c.unitCents * c.quantity)}</span> : null}
                    </span>
                    {c.status === "pending" ? (
                      <button type="button" className="btn btn-sm btn-solid" onClick={() => void confirm(t.id, c)} disabled={!t.id}>
                        Confirm
                      </button>
                    ) : (
                      <span className={styles.result} role="status">
                        {c.status === "done" ? "✓ " : ""}
                        {c.result}
                        {c.kind === "cart" && c.status === "done" && (
                          <>
                            {" "}
                            <Link href="/orders">Orders</Link>
                          </>
                        )}
                      </span>
                    )}
                  </div>
                ))}
                {t.outputs?.map((o) => (
                  <p key={o.id} className={styles.output}>
                    <Link href={`/curie/outputs/${o.id}`}>{o.title}</Link> <span className={styles.muted}>· printable {o.kind === "plan" ? "plan" : "handout"}</span>
                  </p>
                ))}
                {t.drafts?.map((dr, j) => (
                  <div key={j} className={styles.draft}>
                    <p className={styles.muted}>Draft to your {dr.to} (you send it):</p>
                    <p>
                      <strong>{dr.subject}</strong>
                    </p>
                    <pre>{dr.body}</pre>
                    <button type="button" className="btn btn-sm" onClick={() => void navigator.clipboard?.writeText(`${dr.subject}\n\n${dr.body}`)}>
                      Copy
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
        <div ref={end} />
      </div>

      {!turns.length && (
        <ul className={styles.chips}>
          {chips.map((c) => (
            <li key={c}>
              <button type="button" onClick={() => void ask(c)} disabled={busy}>
                {c}
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        className={styles.ask}
        onSubmit={(e) => {
          e.preventDefault();
          void ask(text);
        }}
      >
        <label htmlFor={compact ? "curie-panel-q" : "curie-q"} className="sr-only">
          Ask Curie
        </label>
        <textarea
          ref={input}
          id={compact ? "curie-panel-q" : "curie-q"}
          className="textarea"
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void ask(text);
            }
          }}
          placeholder="Ask about a lesson, your unit, or what to order…"
          disabled={busy}
        />
        <div className={styles.askRow}>
          <span className={styles.muted}>{remaining != null ? `${remaining} questions left ${per}` : ""}</span>
          {thread && (
            <button
              type="button"
              className={styles.quiet}
              onClick={() => {
                setTurns([]);
                setThread(null);
              }}
            >
              New chat
            </button>
          )}
          <button type="submit" className="btn btn-solid" disabled={busy || !text.trim()}>
            Ask
          </button>
        </div>
      </form>
    </div>
  );
}
