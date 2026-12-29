import "server-only";
import { unzipSync } from "fflate";
import { addDays, type CalendarWeek } from "./yearplan-validate";

/*
 * Getting a year plan's text: pasted text, a .docx (unzipped with fflate, text read from word/document.xml), a PDF
 * (text layer via unpdf, a serverless build of PDF.js), or a public Google Doc (fetched as plain text from
 * docs.google.com only). Files are never sent to a model as-is: only the extracted text, after the name scan.
 *
 * Also the year planner's local stand-in for extraction: a heuristic parser that reads "Week N" lines, dates, unit
 * headings and NGSS codes, and spreads the units across the teaching weeks.
 */

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
/** Longest plan text kept (characters). A full-year plan is usually well under this. */
export const MAX_TEXT_CHARS = 100_000;
const MAX_DOCX_XML_BYTES = 30 * 1024 * 1024; // zip-bomb guard: the unpacked document.xml
const GDOC_MAX_BYTES = 2 * 1024 * 1024;
const GDOC_TIMEOUT_MS = 10_000;

/** A problem with the plan source that the teacher can fix. The message is safe to show. */
export class ExtractError extends Error {}

/** Normalizes extracted text: no BOM or control characters, LF line endings, no runs of blank lines, capped length. */
export function normalizeText(s: string) {
  return s
    .replace(/^﻿/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_TEXT_CHARS);
}

// ---------------------------------------------------------------- .docx

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decodeXml = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? "";
  });

/**
 * Text of word/document.xml: one line per paragraph, and one line per table row with cells joined by " | " (year
 * plans are often tables: Week | Unit | Standards).
 */
export function docxXmlToText(xml: string) {
  const re = /<(\/)?w:(p|tr|tc|t|tab|br|cr)(?:\s[^>]*?)?(\/)?>|<[^>]*>|([^<]+)/g;
  let out = "";
  let cell = "";
  let cells: string[] = [];
  let rowDepth = 0;
  let inText = false;
  const put = (s: string) => {
    if (rowDepth > 0) cell += s;
    else out += s;
  };
  for (const m of xml.matchAll(re)) {
    if (m[4] !== undefined) {
      if (inText) put(decodeXml(m[4]));
      continue;
    }
    const tag = m[2];
    if (!tag) continue;
    const closing = !!m[1];
    const selfClosing = !!m[3];
    if (tag === "t") inText = !closing && !selfClosing;
    else if (tag === "tab") put("\t");
    else if (tag === "br" || tag === "cr") put(rowDepth > 0 ? " " : "\n");
    else if (tag === "p" && (closing || selfClosing)) put(rowDepth > 0 ? " " : "\n");
    else if (tag === "tc" && (closing || selfClosing)) {
      cells.push(cell.replace(/\s+/g, " ").trim());
      cell = "";
    } else if (tag === "tr" && !closing && !selfClosing) rowDepth++;
    else if (tag === "tr" && closing) {
      rowDepth = Math.max(0, rowDepth - 1);
      if (rowDepth === 0) {
        const row = cells.filter(Boolean).join(" | ");
        if (row) out += `${row}\n`;
        cells = [];
      }
    }
  }
  return out;
}

export function docxText(bytes: Uint8Array) {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" && f.originalSize <= MAX_DOCX_XML_BYTES });
  } catch {
    throw new ExtractError("That file isn't a Word document we can read. Save it as .docx, or paste the text instead.");
  }
  const xml = files["word/document.xml"];
  if (!xml) throw new ExtractError("That file isn't a Word document we can read. Save it as .docx, or paste the text instead.");
  return normalizeText(docxXmlToText(new TextDecoder().decode(xml)));
}

// ---------------------------------------------------------------- PDF

export async function pdfText(bytes: Uint8Array) {
  let text: string;
  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const doc = await getDocumentProxy(new Uint8Array(bytes));
    text = (await extractText(doc, { mergePages: true })).text;
  } catch (e) {
    console.error("curie yearplan pdf read failed", e instanceof Error ? e.name : "error"); // no content in logs
    throw new ExtractError("We couldn't read that PDF. Paste the plan's text instead.");
  }
  const clean = normalizeText(text);
  if (clean.replace(/\s/g, "").length < 20) throw new ExtractError("That PDF has no text we can read (it may be a scanned image). Paste the plan's text instead.");
  return clean;
}

// ---------------------------------------------------------------- uploads

const startsWith = (b: Uint8Array, sig: number[]) => sig.every((x, i) => b[i] === x);

/** Text from an uploaded file: .docx, .pdf or .txt, at most 5 MB. Decided by the file's bytes, not its name alone. */
export async function fileText(file: { name: string; size: number; arrayBuffer(): Promise<ArrayBuffer> }): Promise<{ kind: "docx" | "pdf" | "paste"; text: string }> {
  if (file.size > MAX_UPLOAD_BYTES) throw new ExtractError("That file is over 5 MB. Upload a smaller file, or paste the text instead.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length > MAX_UPLOAD_BYTES) throw new ExtractError("That file is over 5 MB. Upload a smaller file, or paste the text instead.");
  const name = file.name.toLowerCase();
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return { kind: "pdf", text: await pdfText(bytes) }; // %PDF-
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return { kind: "docx", text: docxText(bytes) }; // PK zip
  if (name.endsWith(".doc")) throw new ExtractError("Old .doc files can't be read. Save it as .docx, or paste the text instead.");
  if (name.endsWith(".txt") || name.endsWith(".md")) return { kind: "paste", text: normalizeText(new TextDecoder().decode(bytes)) };
  throw new ExtractError("Upload a .docx or .pdf file, or paste the text instead.");
}

// ---------------------------------------------------------------- Google Docs

const GDOC_ID = /^[A-Za-z0-9_-]{20,128}$/;

/**
 * The document id of a Google Docs link, or null. Only https://docs.google.com/document/d/<id>/... is accepted: no
 * other host, scheme, port or credentials, so a link can never point the server somewhere else.
 */
export function parseGoogleDocUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.hostname !== "docs.google.com" || u.port || u.username || u.password) return null;
  const m = /^\/document\/d\/([^/]+)(?:\/.*)?$/.exec(u.pathname);
  return m && GDOC_ID.test(m[1]) ? m[1] : null;
}

/** Hosts a Google Docs export may redirect to (Google's own content host). Anything else is refused. */
const gdocHostOk = (host: string) => host === "docs.google.com" || /^[a-z0-9-]+\.googleusercontent\.com$/.test(host);

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
let gdocFetch: Fetcher = (url, init) => fetch(url, init);
/** Tests only: replace the network for Google Docs. Pass null to restore fetch. */
export function setGoogleDocFetchForTests(f: Fetcher | null) {
  gdocFetch = f ?? ((url, init) => fetch(url, init));
}

const PRIVATE_DOC = "That Google Doc isn't shared. In Google Docs choose Share → \"Anyone with the link\" (Viewer), or paste the text instead.";

/** Reads a body up to a byte cap (stops reading instead of buffering a huge reply). */
async function readCapped(res: Response, cap: number) {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > cap) {
      await reader.cancel();
      throw new ExtractError("That Google Doc is too long. Paste the part with the year plan instead.");
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return new TextDecoder().decode(all);
}

/**
 * Fetches a public Google Doc as plain text (export?format=txt). Redirects are followed by hand, at most three, and
 * only to Google's document hosts over https; a redirect to the sign-in page means the doc is private.
 */
export async function googleDocText(raw: string) {
  const id = parseGoogleDocUrl(raw);
  if (!id) throw new ExtractError("Use a Google Docs link that starts with https://docs.google.com/document/d/");
  let url = `https://docs.google.com/document/d/${id}/export?format=txt`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), GDOC_TIMEOUT_MS);
  try {
    for (let hop = 0; hop < 4; hop++) {
      let res: Response;
      try {
        res = await gdocFetch(url, { method: "GET", redirect: "manual", signal: ctrl.signal, headers: { Accept: "text/plain" } });
      } catch (e) {
        if (e instanceof ExtractError) throw e;
        throw new ExtractError("We couldn't reach Google Docs just now. Try again, or paste the text instead.");
      }
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc || hop === 3) throw new ExtractError(PRIVATE_DOC);
        const next = new URL(loc, url);
        if (next.protocol !== "https:" || !gdocHostOk(next.hostname)) throw new ExtractError(PRIVATE_DOC); // sign-in page or elsewhere
        url = next.toString();
        continue;
      }
      if (res.status === 401 || res.status === 403 || res.status === 404) throw new ExtractError(PRIVATE_DOC);
      if (!res.ok) throw new ExtractError("Google Docs didn't send the document. Try again, or paste the text instead.");
      const type = res.headers.get("content-type") ?? "";
      if (type && !type.startsWith("text/plain")) throw new ExtractError(PRIVATE_DOC); // an HTML sign-in page
      const len = Number(res.headers.get("content-length") ?? 0);
      if (len > GDOC_MAX_BYTES) throw new ExtractError("That Google Doc is too long. Paste the part with the year plan instead.");
      return normalizeText(await readCapped(res, GDOC_MAX_BYTES));
    }
    throw new ExtractError(PRIVATE_DOC);
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------- the local stand-in for extraction

export type ExtractedWeek = { weekStart: string; unit: string; topics: string[]; ngssPe: string[] };

// NGSS performance expectations: HS-PS1-5, MS-PS1-2, 4-PS3-2, K-PS2-1, 3-5-ETS1-1, K-2-ETS1-1.
const NGSS = /\b(K-2|3-5|HS|MS|K|[1-5])-(PS|LS|ESS|ETS)(\d{1,2})-(\d{1,2})\b/gi;
export function ngssCodes(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(NGSS)) out.add(`${m[1]}-${m[2]}${m[3]}-${m[4]}`.toUpperCase());
  return [...out];
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const BULLET = /^[\s>*•·\-–—]*(?:\d{1,2}[.)]\s+)?/;
const UNIT_HEAD = /^(?:#+\s*)?(unit|module|chapter)\b\.?\s*([0-9]{1,2}|[ivx]{1,5})?\s*[:.\-–—)]?\s*(.*)$/i;
const MD_HEAD = /^#{1,4}\s+(.+)$/;
const WEEK_N = /^(?:weeks?|wk)\.?\s*(\d{1,2})(?:\s*(?:-|–|—|to|&|and|through)\s*(\d{1,2}))?\b\s*[:.\-–—|)]?\s*/i;
const ISO_DATE = /^(?:week\s+of\s+)?(\d{4})-(\d{1,2})-(\d{1,2})\b\s*[:.\-–—|)]?\s*/i;
const US_DATE = /^(?:week\s+of\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b\s*[:.\-–—|)]?\s*/i;
const MONTH_DATE = /^(?:week\s+of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?\b\s*[:.\-–—|)]?\s*/i;
const DURATION = /\(?\b(\d{1,2})\s*(?:weeks?|wks?)\b\)?/i;

type Segment = { unit: string; topics: string[]; ngss: string[]; anchor?: number; weeks?: number; headerOnly?: boolean; plain?: boolean };

const pad = (n: number) => String(n).padStart(2, "0");

/** Splits a free-text fragment into short topic phrases (no NGSS codes, no durations). */
function phrases(s: string) {
  return s
    .replace(NGSS, " ")
    .replace(DURATION, " ")
    .split(/\s*[|,;\t]\s*|\s+[-–—]\s+/)
    .map((p) => p.replace(BULLET, "").replace(/[:.]+$/, "").replace(/\s+/g, " ").trim())
    .filter((p) => p.length >= 2 && p.length <= 60 && /[a-z]/i.test(p));
}

/** Which calendar week (index) a date falls in, or -1. Dates without a year take the year that fits the calendar. */
function weekIndexOf(weeks: readonly CalendarWeek[], y: number | null, mo: number, d: number) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || !weeks.length) return -1;
  const first = weeks[0].weekStart;
  const last = addDays(weeks[weeks.length - 1].weekStart, 6);
  const years = y ? [y < 100 ? 2000 + y : y] : [+first.slice(0, 4), +first.slice(0, 4) + 1];
  for (const yr of years) {
    const iso = `${yr}-${pad(mo)}-${pad(d)}`;
    if (iso < first || iso > last) continue;
    for (let i = weeks.length - 1; i >= 0; i--) if (weeks[i].weekStart <= iso) return i;
  }
  return -1;
}

/**
 * The local stand-in for the planner's extraction. Reads unit headings ("Unit 3: Kinetics (2 weeks)"), "Week N"
 * lines, dated lines ("2027-02-08", "Feb 8", "2/8") and NGSS codes, then lays the units out on the teaching weeks:
 * anchored segments start at their week; the rest follow on, and with no anchors at all, units share the teaching
 * weeks evenly (or by their stated length). teaching_days are never decided here.
 */
export function heuristicWeeks(text: string, weeks: readonly CalendarWeek[]): ExtractedWeek[] {
  const teaching = weeks.map((w, i) => ({ w, i })).filter(({ w }) => w.teachingDays > 0 && !w.testing);
  const posOfWeekIndex = (i: number) => {
    const p = teaching.findIndex((t) => t.i >= i);
    return p < 0 ? teaching.length : p;
  };
  const segments: Segment[] = [];
  let currentUnit = "";
  let cur: Segment | null = null;
  for (const rawLine of text.split("\n")) {
    const line = rawLine.replace(BULLET, "").trim();
    if (!line) continue;
    const head = UNIT_HEAD.exec(line) ?? (MD_HEAD.test(line) ? [line, "", "", MD_HEAD.exec(line)![1]] : null);
    if (head && !WEEK_N.test(line)) {
      const rest = head[3] ?? "";
      const [first = "", ...more] = rest.split(/\s*[|:]\s*/);
      const name = phrases(first)[0] ?? (head[2] ? `Unit ${head[2]}` : "");
      const dur = DURATION.exec(rest);
      const topics = phrases(more.join(", "));
      currentUnit = name.slice(0, 80);
      cur = { unit: currentUnit, topics, ngss: ngssCodes(rest), weeks: dur ? Math.max(1, +dur[1]) : undefined, headerOnly: !topics.length };
      segments.push(cur);
      continue;
    }
    let anchor: number | undefined;
    let span: number | undefined;
    let rest = line;
    const wn = WEEK_N.exec(line);
    const iso = wn ? null : ISO_DATE.exec(line);
    const us = wn || iso ? null : US_DATE.exec(line);
    const md = wn || iso || us ? null : MONTH_DATE.exec(line);
    if (wn) {
      const a = +wn[1];
      if (a >= 1) {
        anchor = a - 1;
        span = wn[2] ? Math.max(1, Math.min(+wn[2] - a + 1, 20)) : undefined;
      }
      rest = line.slice(wn[0].length);
    } else {
      let idx = -1;
      let used = 0;
      if (iso) [idx, used] = [weekIndexOf(weeks, +iso[1], +iso[2], +iso[3]), iso[0].length];
      else if (us) [idx, used] = [weekIndexOf(weeks, us[3] ? +us[3] : null, +us[1], +us[2]), us[0].length];
      else if (md) [idx, used] = [weekIndexOf(weeks, md[3] ? +md[3] : null, MONTHS.indexOf(md[1].slice(0, 3).toLowerCase()) + 1, +md[2]), md[0].length];
      if (idx >= 0) {
        anchor = posOfWeekIndex(idx);
        rest = line.slice(used);
      }
    }
    if (anchor !== undefined) {
      // A unit heading followed by week lines is just a name; the week lines carry the content.
      if (cur?.headerOnly && cur.anchor === undefined && !cur.topics.length && !cur.ngss.length) segments.splice(segments.indexOf(cur), 1);
      const ps = phrases(rest);
      const cells = rest.split(/\s*\|\s*|\t+/).filter((c) => c.trim());
      let unit = currentUnit;
      let topics = ps;
      if (!unit || cells.length > 1) {
        unit = ps[0] ?? currentUnit;
        topics = ps.slice(1);
      }
      cur = { unit: unit.slice(0, 80), topics, ngss: ngssCodes(rest), anchor, weeks: span };
      segments.push(cur);
      continue;
    }
    if (!cur) {
      // No heading yet: a plain list of units, one per line (long prose lines are skipped).
      if (line.length > 100) continue;
      const ps = phrases(line);
      if (!ps.length && !ngssCodes(line).length) continue;
      segments.push({ unit: (ps[0] ?? "").slice(0, 80), topics: ps.slice(1), ngss: ngssCodes(line), plain: true });
      continue;
    }
    cur.topics.push(...phrases(line));
    cur.ngss.push(...ngssCodes(line));
    cur.headerOnly = false;
  }
  // Once the plan has headings or week lines, loose lines before them (a title, a note) aren't units.
  const parsed = segments.some((s) => !s.plain) ? segments.filter((s) => !s.plain) : segments;

  // Lay the segments out on the teaching weeks.
  const T = teaching.length;
  const slots: (Segment | undefined)[] = new Array(T).fill(undefined);
  if (T && parsed.length) {
    if (parsed.some((s) => s.anchor !== undefined)) {
      // Anchored: each segment starts at its week (or where the last one ended) and runs for its stated length, or
      // up to the next anchored segment, or one week.
      let pos = 0;
      parsed.forEach((s, i) => {
        const start = s.anchor ?? pos;
        const next = parsed[i + 1]?.anchor;
        const len = s.weeks ?? (next !== undefined && next > start ? next - start : 1);
        for (let p = start; p < start + len && p < T; p++) slots[p] = s;
        pos = start + len;
      });
    } else {
      // No anchors: stated lengths first, and the other units share the remaining teaching weeks evenly.
      const remaining = Math.max(0, T - parsed.reduce((n, s) => n + (s.weeks ?? 0), 0));
      const flexible = parsed.filter((s) => s.weeks === undefined).length;
      let pos = 0;
      let k = 0;
      for (const s of parsed) {
        let len = s.weeks;
        if (len === undefined) {
          len = Math.floor(((k + 1) * remaining) / flexible) - Math.floor((k * remaining) / flexible);
          k++;
        }
        for (let p = pos; p < pos + len && p < T; p++) slots[p] = s;
        pos += len;
      }
    }
  }
  const byWeek = new Map<number, Segment>();
  slots.forEach((s, p) => {
    if (s) byWeek.set(teaching[p].i, s);
  });
  return weeks.map((w, i) => {
    const s = byWeek.get(i);
    if (w.testing) return { weekStart: w.weekStart, unit: "Testing week", topics: [], ngssPe: [] };
    return { weekStart: w.weekStart, unit: s?.unit ?? "", topics: [...new Set(s?.topics ?? [])].slice(0, 8), ngssPe: [...new Set(s?.ngss ?? [])].slice(0, 6) };
  });
}
