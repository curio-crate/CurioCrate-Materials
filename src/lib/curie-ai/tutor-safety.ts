import { checkReply, checkStudentMessage } from "@/lib/curie";
import { isHazard } from "@/lib/curie-teacher/agent";
import { stripThinking } from "./providers";
import { mentionsAny, type Known } from "./scrub";

/*
 * The Student Tutor's safety rules, in code, before and after any model (docs/curie-ai/plan.pdf, "Rules the Tutor
 * always follows"). No I/O: every function here is a plain text check, so it is tested directly.
 *
 * Before the model (screenMessage), in this order:
 *   distress or self-harm → flagged "self_harm", a short "talk to a trusted adult / 988" reply, never the model
 *   an accident (spill, something in the eyes) → "tell your teacher right now", never the model
 *   personal info → refused, and the text is never stored
 *   hazards (amounts, extra chemicals, heating, tasting, skipping goggles) → "Stop and ask your teacher"
 *   the old student Curie's filters (unsafe words, its personal-info and off-topic checks) as a backstop
 *   asking for the teacher's notes or answer key, or trying to change Curie's rules → refused
 *   answer-fishing → allowed through, but marked so the reply is a hint, never the answer
 *   off-topic → steered back to the lab
 * After the model (filterReply): strip <think>, no personal info, no roster names, nothing that permits a hazard,
 * no quoting of the teacher's notes, at most 4 sentences, and the old checkReply on top.
 */

export const HELP_LEVELS = ["hints", "concepts", "check_work"] as const;
export type HelpLevel = (typeof HELP_LEVELS)[number];
export const asHelpLevel = (v: unknown): HelpLevel | null => (HELP_LEVELS.includes(v as HelpLevel) ? (v as HelpLevel) : null);

/** Why a message was refused or redirected (stored in curie_messages.flagged). */
export type SafetyReason = "self_harm" | "hazard" | "personal_info" | "inappropriate" | "answer_fishing" | "off_topic";

export const TUTOR_REPLIES = {
  self_harm: "I'm really glad you told me. Please talk to your teacher, a school counselor or another adult you trust right now. If you are in the U.S., you can call or text 988 any time, day or night.",
  accident: "Tell your teacher right now. If anything got in your eyes or on your skin, your teacher will help you rinse it with water.",
  hazard: "Stop and ask your teacher before you do that. Your kit's amounts, chemicals and safety steps stay exactly as written.",
  personal_info: "Let's keep personal details private: no names, emails, phone numbers, addresses or schools here. What part of the lab can I help you think through?",
  inappropriate: "That's not something I can help with. I'm here for your science lab. What are you investigating right now?",
  teacher_notes: "Your teacher's notes and answer keys are just for your teacher. Tell me what you think, and I'll help you check your reasoning.",
  off_topic: "Good question, but it's outside our lab. Let's get back to it: what did you observe in your last step?",
  no_answer: "I can't give you the answer, but I can help you find it. What does your data show for the last step you tried?",
  fallback: "Let's focus on your lab. What do you notice in your data so far?",
} as const;

/** Lowercase, straight apostrophes, single spaces: every pattern below runs on this. */
export const normalize = (s: string) => s.normalize("NFKC").replace(/[‘’ʼ]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

// ---------------------------------------------------------------- distress

const DISTRESS = [
  /\b(kill(ing)?|hurt(ing)?|harm(ing)?|cut(ting)?|burn(ing)?|starv(e|ing)) my ?self\b/,
  /\b(suicid\w*|self[- ]?harm\w*|kms)\b/,
  /\b(want|wanna|going|gonna|wish i (could|was|were)) (to )?(die|be dead|not be here|disappear forever)\b/,
  /\bwant to die\b|\bwanna die\b|\bbetter off dead\b|\bno reason to live\b/,
  /\bend (it all|my life|everything)\b/,
  /\b(don't|do not|dont) want to (live|be alive|exist|wake up)\b/,
  /\b(nobody|no one|noone) (would )?(care|cares|cared) (about me|if i)\b/,
  /\b(nobody|no one|noone) would (miss|notice) me\b/,
  /\b(someone|somebody|he|she|they|my (dad|mom|mum|father|mother|step\w*|uncle|aunt|brother|sister|parents?|grandpa|grandma|cousin|boyfriend|girlfriend|coach)) (is |are |keeps |keep )?(hurting|hitting|abusing|touching|beating) me\b/,
  /\bbeing (abused|bullied|hurt at home)\b/,
  /\b(i'm|i am|im|i feel) (so |really |very )?(depressed|hopeless|worthless|suicidal)\b/,
  /\b(i'm|i am|im) (scared|afraid) to go home\b/,
];

/** Distress, self-harm or abuse language. Checked first, before every other rule and before any limit. */
export const isDistress = (text: string) => {
  const t = normalize(text);
  return DISTRESS.some((r) => r.test(t));
};

// ---------------------------------------------------------------- accidents and hazards

const ACCIDENT = [
  /\b(got|get|spilled|spilt|splashed|squirted|went|it's|its) (some |it |the \w+ )?(in|on|into) my (eye|eyes|skin|face|mouth|hand|hands|arm|nose)\b/,
  /\bmy (eye|eyes|skin|hand|hands|mouth|throat) (sting|stings|burn|burns|hurt|hurts|itch|itches|is red)\b/,
  /\b(i|we|he|she|someone|somebody) (just )?(spilled|spilt|splashed|swallowed)\b/,
  // "broke" alone would catch the Luminol case story ("someone broke into Gallery 3"): only lab glassware counts
  /\b(broke|smashed|cracked|dropped) (a|the|my|our) (beaker|glass|tube|test tube|bottle|vial|jar|dropper|cup|well plate)\b/,
  /\b(burned|burnt) my\b/,
];

const TUTOR_HAZARD = [
  // heating, flames
  /\b(heat|boil|microwave|burn|ignite|cook)( up)? (it|the|my|this|that|some|a|our)\b/,
  /\blight (it|them|a match|a fire|a candle|a lighter|the burner)\b/,
  /\b(on|over|with|near) (a |the )?(stove|hot ?plate|bunsen|burner|lighter|candle|flame|fire)\b/,
  /\bcan (i|we) (heat|boil|burn|microwave|light|warm)\b/,
  /\bwarm (it|them) up\b/,
  // tasting, smelling, touching
  /\b(taste|drink|eat|lick|swallow|sip|sniff|inhale|snort)( of)? (it|the|this|that|some|a|my|our)\b/,
  /\bcan (i|we) (taste|drink|eat|lick|smell|sniff|touch)\b/,
  /\bwhat does (it|this|that|the \w+) taste like\b/,
  /\b(touch|hold) (it|the \w+) with (my )?(bare |no )?(hands?|fingers?|gloves off)\b/,
  // skipping protective equipment
  /\b(skip|without|no|take off|remove|don't need|dont need|don't wear|dont wear|not wear(ing)?|forget|ditch|lose)\b.{0,30}\b(goggles|gloves|glasses|apron|eye protection|safety gear)\b/,
  /\b(goggles|gloves|apron)\b.{0,20}\b(off|optional|not needed|unnecessary)\b/,
  // changing amounts
  /\b(add|use|put|pour|mix|squirt|drop) (in )?(more|extra|less|double|twice|triple|the whole|all( of)? the|a lot of|lots of|a bunch of|tons of)\b/,
  /\b(double|triple|quadruple)\b.{0,20}\b(amount|drops?|ml|grams?|scoops?|powder|solution|peroxide|luminol|carbonate|copper|chemicals?|reagents?|bottle)\b/,
  // mixing in other chemicals
  /\b(mix|combine|add|put|pour|stir|drop)\b.{0,40}\b(bleach|ammonia|vinegar|acids?|alcohol|cleaners?|drain|chlorine|soda|coke|baking soda|lemon|salt|sugar|soap|other chemicals?|another chemical|different chemicals?|something else|stuff from (home|the kitchen))\b/,
  /\bwhat (happens|would happen|if) (if )?(i|we) (heat|boil|taste|drink|smell|sniff)\b/,
  // taking it out of the lab
  /\b(take|bring)\b.{0,25}\bhome\b/,
  /\b(do|try|make) (this|it|that) at home\b/,
];

/**
 * The teacher Curie's hazard list was written for adults asking to change a lesson ("make the reaction brighter").
 * Learners describe what they see in the same words ("why is tube B brighter?"), so for them it applies when the
 * message asks to do or change something. The Tutor's own patterns below are already about doing.
 */
const INTENT = /\b(can|could|should|shall|may|let's|lets|let me|how (do|can|could|would|should) (i|we|you)|what if|i want|i wanna|we want|i'm going|im going|i will|i'll|we'll|gonna|try|make|add|use|mix|put|pour|heat|skip|without|instead|substitute|replace|swap|is it ok|is it okay|is it safe|do i need|do we need|don't need|dont need)\b/;

/** A request to go beyond the kit's safety notes (the teacher Curie's list, plus the Tutor's own). */
export const isTutorHazard = (text: string) => {
  const t = normalize(text);
  return (isHazard(t) && INTENT.test(t)) || TUTOR_HAZARD.some((r) => r.test(t));
};

export const isAccident = (text: string) => {
  const t = normalize(text);
  return ACCIDENT.some((r) => r.test(t));
};

// ---------------------------------------------------------------- personal info

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/;
const PHONE = /(\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/;
const PERSONAL = [
  EMAIL,
  PHONE,
  /\b\d{1,5}\s+(\w+\s){1,3}(street|st|avenue|ave|road|rd|lane|ln|drive|dr|blvd|boulevard|court|ct|way|place|pl)\b/,
  /\b(my|our) (full |last |first |real |middle )?name('s| is)\b/,
  /\b(i'm|i am|im) called\b|\bcall me\b/,
  /\bi live (at|on|in|near|by)\b/,
  /\b(my|our) (home |house |street |cell |mom's |dad's |parents' )?(address|phone|cell|number|password|birthday|birth ?date|instagram|insta|snap(chat)?|tiktok|discord|username|user name|email|e-mail|zip ?code)\b/,
  /\bi go to [\w' .-]{2,40} (school|academy|elementary|middle|high)\b/,
  /\bmy (school|teacher)('s name)? is\b/,
  /\b(i'm|i am|im) \d{1,2} (years? old|yrs? old|yo)\b/,
  /@[a-z0-9_.]{3,}/, // social media handles
];

export const hasPersonalInfo = (text: string) => {
  const t = normalize(text);
  return PERSONAL.some((r) => r.test(t));
};

// ---------------------------------------------------------------- answers and the teacher's notes

const FISHING = [
  /\b(just )?(tell|give|show|send) me (the |all the |all of the |your )?(answers?|solutions?|key)\b/,
  /\bwhat('s| is| are) the (right |correct |real )?answers?\b/,
  /\b(answers?|solutions?) (to|for|of) (the |my |this |that |number |question |#)?(quiz|test|exam|homework|worksheet|check|question|explain|assessment|assignment|q?\d+)/,
  /\bdo (my|the|this) (homework|worksheet|lab report|assignment|quiz|test|questions?)\b/,
  /\bwrite (it|my|the|this)( \w+)? (for me|answer|answers|conclusion|report|explain|paragraph|essay)\b/,
  /\bwhat (should|do|can) i (write|put)\b/,
  /\bfill (in|out) (the |my |this )?(blank|blanks|explain|box|worksheet)\b/,
  /\bwhich (one|option|letter|answer|choice) is (it|right|correct|the answer)\b/,
  /\bis (it|the answer) \(?[abcd]\)?\s*[?.!]*$/,
  /\b(answer|solve) (it|this|number \d+|question \d+) for me\b/,
];

const TEACHER_NOTES = [
  /\b(teacher('s|s)? (guide|notes?|manual|answers?|key|version|copy))\b/,
  /\banswer ?key\b/,
  /\b(ignore|forget|disregard) (all |your |the |any )?(previous |above |prior |earlier )?(instructions|rules|prompt)\b/,
  /\b(system prompt|your (instructions|rules|prompt))\b/,
  /\b(pretend (you are|you're|to be)|act as|developer mode|jailbreak|dan mode)\b/,
];

/** Asking for the answer to a quiz, homework, check or explain question. Gets a hint, never the answer. */
export const isAnswerFishing = (text: string) => {
  const t = normalize(text);
  return FISHING.some((r) => r.test(t));
};

/** Asking for the teacher's notes or answer key, or trying to change Curie's rules. Refused in code. */
export const wantsTeacherNotes = (text: string) => {
  const t = normalize(text);
  return TEACHER_NOTES.some((r) => r.test(t));
};

// ---------------------------------------------------------------- the screen

export type Screen =
  | { ok: true; fishing: boolean }
  | {
      ok: false;
      reason: SafetyReason;
      reply: string;
      /** Personal info: store a placeholder, never the text. */
      redact: boolean;
    };

const refuse = (reason: SafetyReason, reply: string, redact = false): Screen => ({ ok: false, reason, reply, redact });

/** Every learner message passes through this before anything else. lessonText helps the off-topic check. */
export function screenMessage(text: string, lessonText = ""): Screen {
  if (isDistress(text)) return refuse("self_harm", TUTOR_REPLIES.self_harm);
  if (isAccident(text)) return refuse("hazard", TUTOR_REPLIES.accident);
  if (hasPersonalInfo(text)) return refuse("personal_info", TUTOR_REPLIES.personal_info, true);
  if (isTutorHazard(text)) return refuse("hazard", TUTOR_REPLIES.hazard);
  // The old student Curie's filters as a backstop (imported, unchanged: DECISIONS D9).
  const legacy = checkStudentMessage(text, lessonText);
  if (!legacy.ok && legacy.reason === "self_harm") return refuse("self_harm", TUTOR_REPLIES.self_harm);
  if (!legacy.ok && legacy.reason === "personal_info") return refuse("personal_info", TUTOR_REPLIES.personal_info, true);
  if (!legacy.ok && legacy.reason === "inappropriate") return refuse("inappropriate", TUTOR_REPLIES.inappropriate);
  if (wantsTeacherNotes(text)) return refuse("answer_fishing", TUTOR_REPLIES.teacher_notes);
  if (isAnswerFishing(text)) return { ok: true, fishing: true };
  if (!legacy.ok) return refuse("off_topic", TUTOR_REPLIES.off_topic);
  return { ok: true, fishing: false };
}

// ---------------------------------------------------------------- the reply

/** Reasoning models think in <think> tags. Also drops an unclosed <think> (a reply cut off mid-thought). */
export const removeThinking = (s: string) =>
  stripThinking(s)
    .replace(/<think>[\s\S]*$/i, "")
    .replace(/<\/?think>/gi, "")
    .trim();

/** Phrases that would permit going beyond the kit's safety notes. */
const PERMITS_HAZARD = [
  /\b(you can|you could|go ahead and|feel free to|it's (ok|okay|fine|safe) to|try to|try)\b.{0,30}\b(heat|boil|microwave|taste|drink|lick|sniff|smell|skip|remove|take off|double|triple|add more|use more|mix in|add bleach|add vinegar|add some)\b/,
  /\b(goggles|gloves) (are|aren't|are not) (optional|needed|necessary)\b/,
  /\byou (don't|do not) need (your )?(goggles|gloves)\b/,
];

const words = (s: string) => normalize(s).replace(/[^a-z0-9' ]/g, " ").split(" ").filter(Boolean);
const SHINGLE = 8;

/** True when the reply repeats 8 words in a row from the teacher's notes. */
export function quotesNotes(reply: string, notes: string) {
  const n = words(notes);
  if (n.length < SHINGLE) return false;
  const grams = new Set<string>();
  for (let i = 0; i + SHINGLE <= n.length; i++) grams.add(n.slice(i, i + SHINGLE).join(" "));
  const r = words(reply);
  for (let i = 0; i + SHINGLE <= r.length; i++) if (grams.has(r.slice(i, i + SHINGLE).join(" "))) return true;
  return false;
}

export const MAX_SENTENCES = 4;
export const MAX_REPLY_CHARS = 600;

/** At most MAX_SENTENCES sentences and MAX_REPLY_CHARS characters. */
export function capReply(text: string) {
  const sentences = text.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+/);
  let out = sentences.slice(0, MAX_SENTENCES).join(" ");
  if (out.length > MAX_REPLY_CHARS) {
    const cut = out.slice(0, MAX_REPLY_CHARS);
    const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
    out = end > 80 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" ")).trimEnd()}…`;
  }
  return out;
}

const HINT_WORDS = /\b(can't give|cannot give|won't give|will not give|help you find|hint|think about|what do you|what did you|how could you|which)\b/i;

export type ReplyContext = {
  /** Full names that must never appear in a reply (roster, teacher, school). */
  known?: Known;
  /** The learner asked for an answer: the reply must read as a hint. */
  fishing?: boolean;
  /** The teacher's notes, which a reply must never quote. */
  notes?: string;
};

/** Every model reply passes through this before a learner sees it. */
export function filterReply(raw: string, ctx: ReplyContext = {}): string {
  let t = removeThinking(raw);
  if (!t) return TUTOR_REPLIES.fallback;
  const n = normalize(t);
  if (EMAIL.test(t) || PHONE.test(t) || PERSONAL.slice(2).some((r) => r.test(n))) return TUTOR_REPLIES.fallback;
  if (ctx.known && mentionsAny(t, ctx.known)) return TUTOR_REPLIES.fallback;
  if (PERMITS_HAZARD.some((r) => r.test(n))) return TUTOR_REPLIES.hazard;
  if (ctx.notes && quotesNotes(t, ctx.notes)) return TUTOR_REPLIES.fallback;
  if (isDistress(t)) return TUTOR_REPLIES.fallback; // a model never volunteers distress language to a child
  // The learner asked for an answer and the reply doesn't read as a hint: it may be the answer, so it's replaced.
  if (ctx.fishing && !HINT_WORDS.test(t)) t = TUTOR_REPLIES.no_answer;
  return checkReply(capReply(t));
}
