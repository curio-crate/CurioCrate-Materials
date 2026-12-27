"use client";

import { useId, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import styles from "./editor.module.css";

// Small form pieces shared by the editor panels.

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <p className={styles.fieldHint}>{hint}</p>}
    </div>
  );
}

/** With `required`, an empty field is only a pause in typing: the last text comes back when the field is left. */
export function TextField({ label, value, onChange, max = 200, rows, placeholder, hint, required }: { label: string; value: string; onChange: (v: string) => void; max?: number; rows?: number; placeholder?: string; hint?: ReactNode; required?: boolean }) {
  const [cleared, setCleared] = useState(false);
  const shared = {
    value: cleared ? "" : value,
    maxLength: max,
    placeholder,
    "aria-invalid": cleared || undefined,
    onChange: (e: { target: { value: string } }) => {
      const t = e.target.value;
      if (required && !t.trim()) return setCleared(true);
      setCleared(false);
      onChange(t);
    },
    onBlur: () => setCleared(false),
  };
  return (
    <Field label={label} hint={hint}>
      {(id) => (rows ? <textarea id={id} className="textarea" rows={rows} {...shared} /> : <input id={id} className="input" {...shared} />)}
    </Field>
  );
}

/**
 * A number that can be typed freely ("-", "1e-", empty) and is only handed on once it reads as a number. With
 * `optional`, clearing it hands on undefined; otherwise the last good value comes back when the field is left.
 */
export function NumberField({ label, value, onChange, unit, min, max, step, optional, hint }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void; unit?: string; min?: number; max?: number; step?: number; optional?: boolean; hint?: ReactNode }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value === undefined ? "" : String(value));
  const parsed = shown.trim() === "" ? undefined : Number(shown);
  const bad = parsed === undefined ? !optional && draft !== null : !Number.isFinite(parsed) || (min !== undefined && parsed < min) || (max !== undefined && parsed > max);
  const range = min !== undefined && max !== undefined ? `From ${min} to ${max}.` : min !== undefined ? `At least ${min}.` : max !== undefined ? `At most ${max}.` : "Enter a number.";
  return (
    <Field label={unit ? `${label} (${unit})` : label} hint={bad ? range : hint}>
      {(id) => (
        <input
          id={id}
          className="input"
          inputMode="decimal"
          autoComplete="off"
          value={shown}
          data-step={step}
          aria-invalid={bad || undefined}
          placeholder={optional ? "Not set" : undefined}
          onChange={(e) => {
            const t = e.target.value;
            setDraft(t);
            if (t.trim() === "") return void (optional && onChange(undefined));
            const n = Number(t);
            if (Number.isFinite(n) && (min === undefined || n >= min) && (max === undefined || n <= max)) onChange(n);
          }}
          onBlur={() => setDraft(null)}
          onKeyDown={(e) => {
            if ((e.key !== "ArrowUp" && e.key !== "ArrowDown") || value === undefined) return;
            e.preventDefault();
            const by = (step ?? 1) * (e.shiftKey ? 10 : 1) * (e.key === "ArrowUp" ? 1 : -1);
            const n = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, Number((value + by).toPrecision(12))));
            setDraft(null);
            onChange(n);
          }}
        />
      )}
    </Field>
  );
}

/** A short list of numbers in one field ("2.15, 7.20"). Text that isn't a number yet is kept while typing. */
export function NumbersField({ label, value, onChange, max, hint }: { label: string; value: number[] | undefined; onChange: (v: number[] | undefined) => void; max: number; hint?: ReactNode }) {
  const [draft, setDraft] = useState<string | null>(null);
  const read = (t: string) => t.split(",").map((v) => v.trim()).filter(Boolean).map(Number);
  const fine = (list: number[]) => list.length <= max && list.every(Number.isFinite);
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <input
          id={id}
          className="input"
          autoComplete="off"
          placeholder="Not set"
          value={draft ?? value?.join(", ") ?? ""}
          aria-invalid={(draft !== null && !fine(read(draft))) || undefined}
          onChange={(e) => {
            setDraft(e.target.value);
            const list = read(e.target.value);
            if (fine(list)) onChange(list.length ? list : undefined);
          }}
          onBlur={() => setDraft(null)}
        />
      )}
    </Field>
  );
}

export type Option = { value: string; label: string; group?: string };

export function SelectField({ label, value, options, onChange, hint, empty }: { label: string; value: string; options: Option[]; onChange: (v: string) => void; hint?: ReactNode; empty?: string }) {
  const groups = [...new Set(options.map((o) => o.group))];
  const known = options.some((o) => o.value === value);
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)}>
          {(empty !== undefined || !known) && <option value={known ? "" : value}>{known || !value ? (empty ?? "Choose one") : `${value} (missing)`}</option>}
          {!known && value && empty !== undefined && <option value="">{empty}</option>}
          {groups.map((g) => {
            const list = options.filter((o) => o.group === g).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ));
            return g ? (
              <optgroup key={g} label={g}>
                {list}
              </optgroup>
            ) : (
              list
            );
          })}
        </select>
      )}
    </Field>
  );
}

export function Check({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={`checkbox ${styles.check}`}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export const Row = ({ children }: { children: ReactNode }) => <div className={styles.row}>{children}</div>;

/** One item of a list (a step, a question, a control): a header that opens it, with move and delete. */
export function Item({ title, meta, open, onToggle, onUp, onDown, onRemove, removeLabel, children, flag }: { title: string; meta?: string; open: boolean; onToggle: () => void; onUp?: () => void; onDown?: () => void; onRemove: () => void; removeLabel: string; children: ReactNode; flag?: "error" | "warning" }) {
  const id = useId();
  return (
    <li className={styles.item} data-open={open || undefined} data-flag={flag}>
      <div className={styles.itemHead}>
        <button type="button" className={styles.itemToggle} aria-expanded={open} aria-controls={id} onClick={onToggle}>
          <Icon name="chevron" size={14} />
          <span className={styles.itemTitle}>{title}</span>
          {meta && <span className={styles.itemMeta}>{meta}</span>}
        </button>
        {onUp && (
          <button type="button" className={styles.iconBtn} aria-label={`Move ${title} up`} onClick={onUp}>
            <span aria-hidden="true">↑</span>
          </button>
        )}
        {onDown && (
          <button type="button" className={styles.iconBtn} aria-label={`Move ${title} down`} onClick={onDown}>
            <span aria-hidden="true">↓</span>
          </button>
        )}
        <button type="button" className={styles.iconBtn} aria-label={removeLabel} title={removeLabel} onClick={onRemove}>
          <Icon name="trash" size={15} />
        </button>
      </div>
      {open && (
        <div id={id} className={styles.itemBody}>
          {children}
        </div>
      )}
    </li>
  );
}

/** Lines of text, one per row (goals, assumptions, protective equipment). */
export function LineList({ label, lines, onChange, max, maxChars, add, placeholder }: { label: string; lines: string[]; onChange: (v: string[]) => void; max: number; maxChars: number; add: string; placeholder?: string }) {
  return (
    <fieldset className={styles.lines}>
      <legend>{label}</legend>
      {lines.map((l, i) => (
        <div key={i} className={styles.line}>
          <input className="input" aria-label={`${label} ${i + 1}`} value={l} maxLength={maxChars} placeholder={placeholder} onChange={(e) => onChange(lines.map((x, k) => (k === i ? e.target.value : x)))} />
          <button type="button" className={styles.iconBtn} aria-label={`Remove ${label.toLowerCase()} ${i + 1}`} onClick={() => onChange(lines.filter((_, k) => k !== i))}>
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
      {lines.length < max && (
        <button type="button" className="btn btn-xs" onClick={() => onChange([...lines, ""])}>
          <Icon name="plus" size={13} /> {add}
        </button>
      )}
    </fieldset>
  );
}
