/*
 * Strips personal details from any text before it goes to a model (plan: "Student data rules"). Pure, so it is unit
 * tested directly. The gateway runs it on every outgoing text part; callers pass the names they know about (class
 * rosters, the teacher's own name, the school's name) so those are replaced too.
 */

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const PHONE = /(\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
const ADDRESS = /\b\d{1,5}\s+(\w+\s){1,3}(street|st|avenue|ave|road|rd|lane|ln|drive|dr|blvd|boulevard|court|ct|way)\b\.?/gi;
const SELF_NAME = /\b(my (full |last |first )?name is|i am called|i'm called)\s+[A-Z][\w'-]*(\s+[A-Z][\w'-]*)?/gi;
// Student or district identifier-looking numbers: 6+ digits, or letters+digits like S1234567.
const LONG_ID = /\b(?:[A-Z]{1,3}-?)?\d{6,}\b/g;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type ScrubResult = { text: string; removed: number };
/** People's names (each word is also matched: "Maria Lopez" removes "Maria" alone) and places (matched whole). */
export type Known = { people?: readonly string[]; places?: readonly string[] };

/** Ordinary words that can appear in a name but must never be scrubbed on their own. */
const COMMON = new Set(["the", "and", "high", "middle", "school", "elementary", "academy", "district", "unified", "county", "city", "charter", "prep", "science", "center", "mrs", "mr", "ms", "dr", "teacher", "student", "class", "period", "room", "group", "team", "lab"]);

/**
 * Replace emails, phone numbers, street addresses, "my name is X", long ID numbers, UUIDs and every known name.
 * Names shorter than 3 characters are ignored (initials would wreck ordinary words).
 */
export function scrub(text: string, known: Known = {}): ScrubResult {
  let removed = 0;
  const sub = (re: RegExp, by: string) => {
    text = text.replace(re, () => {
      removed++;
      return by;
    });
  };
  sub(EMAIL, "[email]");
  sub(UUID, "[id]");
  sub(PHONE, "[phone]");
  sub(ADDRESS, "[address]");
  sub(SELF_NAME, "my name is [name]");
  sub(LONG_ID, "[id]");
  const words = (known.people ?? []).flatMap((n) => [n, ...n.split(/[\s.,]+/)]);
  // Trailing dots are trimmed ("Maya R." → "Maya R"). Unicode-aware look-arounds instead of \b, which treats "é" as a word boundary (so "José" never matched).
  const names = [...new Set([...words, ...(known.places ?? [])].map((n) => n.trim().replace(/[.,]+$/, "")).filter((n) => n.length >= 3 && !COMMON.has(n.toLowerCase()) && !/^\d+$/.test(n)))].sort((a, b) => b.length - a.length);
  if (names.length) sub(new RegExp(`(?<![\\p{L}\\p{N}_])(${names.map(escape).join("|")})(?![\\p{L}\\p{N}_])`, "giu"), "[name]");
  return { text, removed };
}

/** True when the text mentions any known person or place (e.g. a pupil's name in an uploaded plan). */
export function mentionsAny(text: string, known: Known) {
  return scrub(text, known).removed > scrub(text).removed;
}
