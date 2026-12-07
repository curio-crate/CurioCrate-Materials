/*
 * iCalendar export (RFC 5545) for accepted year-plan weeks, so a teacher can import their Curie schedule into Google
 * Calendar. Pure. All-day events (DTSTART/DTEND as VALUE=DATE, DTEND exclusive), stable UIDs (re-importing updates
 * the same events instead of duplicating them), escaped text, lines folded at 75 octets, CRLF line endings.
 */

export type IcsEvent = {
  /** Stable across exports: the same week and slot always gets the same UID. */
  uid: string;
  /** First day, YYYY-MM-DD. */
  start: string;
  /** Day after the last day (exclusive), YYYY-MM-DD. */
  end: string;
  summary: string;
  description?: string;
  url?: string;
};

/** TEXT value escaping (RFC 5545 3.3.11): backslash, semicolon, comma and newlines. */
export function escapeIcsText(s: string) {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

const enc = new TextEncoder();

/** Folds a content line to at most 75 octets per physical line (RFC 5545 3.1), never splitting a UTF-8 character. */
export function foldIcsLine(line: string) {
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = out.length ? 74 : 75; // continuation lines start with one space
    if (bytes + n > limit) {
      out.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const icsDate = (iso: string) => iso.replace(/-/g, "");
const icsStamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** A complete VCALENDAR. `now` is the DTSTAMP (pass a fixed date in tests). */
export function buildIcs(events: readonly IcsEvent[], opts: { name: string; now?: Date }) {
  const stamp = icsStamp(opts.now ?? new Date());
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Curiocrate//Curie.AI year plan//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${escapeIcsText(opts.name)}`];
  for (const e of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icsDate(e.start)}`,
      `DTEND;VALUE=DATE:${icsDate(e.end)}`,
      `SUMMARY:${escapeIcsText(e.summary)}`,
      ...(e.description ? [`DESCRIPTION:${escapeIcsText(e.description)}`] : []),
      ...(e.url ? [`URL:${e.url}`] : []),
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}
