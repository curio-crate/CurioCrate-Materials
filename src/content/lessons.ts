// Online content for every kit: lessons (instructions), PDFs, videos, labs and training.
// Seeded into the database by src/db/seed.ts; PDFs and stand-in videos are rendered from these
// definitions by scripts/generate-media.ts. Luminol content follows the real manual sections
// (A.0-A.5) published at curiocrate.org/kits/luminol.
import type { Block } from "@/db/schema";
import { brand } from "../config/brand";
import { CHEM_KIT, CHEM_LABS, chemContentSlug } from "./chem-labs";

export type Tier = "free" | "kit_owner" | "subscription";
export type ContentKind = "lab" | "instructions" | "video" | "pdf" | "training";

export type PdfSpec = {
  heading: string;
  subtitle: string;
  sections: { heading: string; lines: string[]; writeLines?: number }[];
};

export type ContentSeed = {
  slug: string;
  kit: string | null;
  type: ContentKind;
  title: string;
  summary: string;
  tier: Tier;
  sample?: boolean;
  minutes?: number;
  ngss?: string[];
  section?: string;
  parent?: string;
  body?: Block[];
  pdf?: PdfSpec;
  narration?: string[]; // video script; one caption cue per line
  labSlug?: string;
};

/** Seconds a caption cue stays on screen: deterministic so the DB, VTT and rendered video agree. */
export function cueSeconds(text: string) {
  const words = text.trim().split(/\s+/).length;
  return Math.max(3, Math.round((words / 2.6 + 0.8) * 10) / 10);
}

export function cuesFor(narration: string[]) {
  let t = 0;
  return narration.map((text) => {
    const start = Math.round(t * 10) / 10;
    t += cueSeconds(text);
    return { start, end: Math.round(t * 10) / 10, text };
  });
}

const LUM_SAFETY: Block = {
  type: "callout",
  tone: "safety",
  title: "Goggles and gloves",
  text: "Goggles on first, then gloves, before any vial opens. Used solutions go down the sink with the cold tap running. Skin: rinse 1 minute. Eye: rinse 15 minutes and tell the teacher.",
};

export const CONTENT: ContentSeed[] = [
  // =====================================================================================
  // LUMINOL FORENSICS KIT (grades 6-8)
  // =====================================================================================
  {
    slug: "luminol-a0-predict",
    kit: "luminol",
    type: "instructions",
    section: "A.0",
    title: "A.0 Predict: which swabs will glow?",
    summary: "Meet the museum break-in and circle the three wells you think will glow.",
    tier: "free",
    sample: true,
    minutes: 35,
    ngss: ["MS-PS1-2", "SEP-5"],
    body: [
      { type: "p", text: "Someone broke into Gallery 3 of the City Museum of Natural History, smashed a display case, took a meteorite and mopped the floor. Six swabs were taken from the scene. Three still carry something biological." },
      { type: "materials", items: ["Field Manual pp. 1-20", "Pencil", "Predict worksheet (below)"] },
      { type: "steps", items: ["Read the scene and the three suspects (manual pp. 6-10).", "Look at the six swab spots on the map (p. 19).", "Circle the three wells you think will glow (p. 20).", "Answer: will every group get the same answer?", "Gut call: who is lying?"] },
      { type: "callout", tone: "teacher", title: "Teacher note", text: "No liquids in A.0. Check predictions before handing out materials." },
    ],
  },
  {
    slug: "luminol-a0-worksheet",
    kit: "luminol",
    type: "pdf",
    parent: "luminol-a0-predict",
    title: "Predict worksheet (A.0)",
    summary: "Circle three wells, and make two gut calls.",
    tier: "free",
    sample: true,
    pdf: {
      heading: "A.0 Predict",
      subtitle: "Luminol Forensics Kit · Case LMN-2026",
      sections: [
        { heading: "The six swabs", lines: ["1 Inside the display case", "2 Water in the mop bucket", "3 Staff door frame", "4 Main entrance handle", "5 Gallery 2 floor", "6 Front desk"] },
        { heading: "Circle the three wells you think will glow", lines: ["1    2    3    4    5    6", "because:"], writeLines: 2 },
        { heading: "Will every group get the same answer?", lines: ["YES, ALL THE SAME   ·   NO, WE'LL DIFFER   ·   NO IDEA"] },
        { heading: "Gut call: who is lying?", lines: ["DANA   ·   THEO   ·   PRIYA"] },
      ],
    },
  },
  {
    slug: "luminol-case-intro-video",
    kit: "luminol",
    type: "video",
    parent: "luminol-a0-predict",
    title: "Meet the case: the museum break-in",
    summary: "A short introduction to Case LMN-2026 for the whole class.",
    tier: "free",
    sample: true,
    narration: [
      "Case L M N twenty twenty-six. Gallery 3.",
      "A display case smashed. A meteorite gone.",
      "And the floor, mopped wall to wall.",
      "Three people had keys that night.",
      "Six swabs from the scene. Three still carry something.",
      "Your job: find which three. Then find who fits.",
    ],
  },
  {
    slug: "luminol-a1-why-it-glows",
    kit: "luminol",
    type: "instructions",
    section: "A.1",
    title: "A.1 Why luminol glows",
    summary: "Luminol, alkaline, oxidiser, catalyst: no catalyst, no light.",
    tier: "kit_owner",
    minutes: 45,
    ngss: ["PS1.B", "SEP-6", "CCC-2", "CCC-3"],
    body: [
      { type: "p", text: "Luminol glows when it is oxidised. It needs four things: luminol, an alkaline solution (sodium carbonate), an oxidiser (hydrogen peroxide) and a catalyst. Copper is a catalyst you add. Peroxidase, from living things, is the one you are hunting." },
      { type: "steps", items: ["Watch 'Why luminol glows'.", "Read Ideas 1-5 (manual pp. 21-24).", "Cover the page and answer the four check questions (p. 25).", "Fill in the explain box (p. 26)."] },
      { type: "table", head: ["Piece", "What it does"], rows: [["Luminol", "Makes the light"], ["Sodium carbonate", "Raises the pH to 10-12"], ["Hydrogen peroxide", "Takes electrons (oxidiser)"], ["Catalyst", "Makes it fast enough to see; never used up"]] },
    ],
  },
  {
    slug: "luminol-why-it-glows-video",
    kit: "luminol",
    type: "video",
    parent: "luminol-a1-why-it-glows",
    title: "Why luminol glows",
    summary: "The chemistry behind the glow, with captions and a transcript.",
    tier: "kit_owner",
    narration: [
      "Why does luminol glow?",
      "In an alkaline solution, luminol is ready to react.",
      "Peroxide pulls electrons off it.",
      "Without a catalyst, that is far too slow to see.",
      "A catalyst speeds it up, and is never used up.",
      "The molecule is left with extra energy. It leaves as blue-green light.",
      "Copper always works. Blood brings its own catalyst.",
    ],
  },
  {
    slug: "luminol-a1-notes",
    kit: "luminol",
    type: "pdf",
    parent: "luminol-a1-why-it-glows",
    title: "Why it glows: check page (A.1)",
    summary: "The four check questions and the explain box.",
    tier: "kit_owner",
    pdf: {
      heading: "A.1 Why luminol glows",
      subtitle: "Luminol Forensics Kit · Case LMN-2026",
      sections: [
        { heading: "Check", lines: ["What does the sodium carbonate do?", "What does the hydrogen peroxide do?", "What is the catalyst, and where does it come from?", "Why does a catalyst keep working?"], writeLines: 4 },
        { heading: "Explain", lines: ["Why does the solution have to be alkaline before it will glow?"], writeLines: 4 },
      ],
    },
  },
  {
    slug: "luminol-a2-yes-or-no",
    kit: "luminol",
    type: "instructions",
    section: "A.2",
    title: "A.2 Run the copper control",
    summary: "Beaker C: see what yes looks like before testing any swab.",
    tier: "kit_owner",
    minutes: 40,
    ngss: ["MS-PS1-2", "SEP-3", "SEP-6", "CCC-2"],
    body: [
      { type: "p", text: "Copper always glows, so it shows you what yes looks like. Beaker C only. One copper run, then down the sink." },
      LUM_SAFETY,
      { type: "steps", items: ["Beaker C: water to 100 mL.", "Pipette A: 3 mL luminol. Rinse.", "3 mL sodium carbonate. Rinse.", "2 mL hydrogen peroxide. Nothing glows yet.", "Lights off. Wait 60 seconds.", "5 drops of copper sulfate. Watch and rate the glow 0-5.", "Cap the copper. Beaker C and Pipette A down the sink, rinse 3 times."] },
      { type: "callout", tone: "safety", title: "The two-beaker rule", text: "Copper never goes in Beaker T. No sample ever touches Beaker C." },
    ],
  },
  {
    slug: "luminol-evidence-log",
    kit: "luminol",
    type: "pdf",
    parent: "luminol-a2-yes-or-no",
    title: "Evidence log",
    summary: "Control results and all six wells, used in A.2 and A.3.",
    tier: "kit_owner",
    pdf: {
      heading: "Evidence log",
      subtitle: "Luminol Forensics Kit · Case LMN-2026",
      sections: [
        { heading: "Control (Beaker C, copper)", lines: ["Seconds to first light: ____   Brightness 0-5: ____", "Glowed?  YES / NO     Copper capped?  YES / NO"] },
        { heading: "Wells 1-6 (Beaker T)", lines: ["Well __: saw light YES / NO / NOT SURE · how sure SURE / FAIRLY / GUESSING · seconds ____ · brightness 0-5 ____"], writeLines: 6 },
        { heading: "Our findings", lines: ["Wells that glowed: ________   Wells that stayed dark: ________"] },
      ],
    },
  },
  {
    slug: "luminol-a3-find-your-limit",
    kit: "luminol",
    type: "instructions",
    section: "A.3",
    title: "A.3 Screen the six wells",
    summary: "A fresh Beaker T for every well, 60 seconds in the dark, no copper.",
    tier: "kit_owner",
    minutes: 50,
    ngss: ["MS-PS1-2", "SEP-3", "SEP-4", "SEP-5", "SEP-6", "CCC-1", "CCC-3"],
    body: [
      { type: "p", text: "Same steps, every well, wells 1 to 6 in order. Any glow has to come from the swab itself." },
      LUM_SAFETY,
      { type: "steps", items: ["Fresh Beaker T: 100 mL water, then 3 + 3 + 1 mL with Pipette A, rinsing between.", "Lights off, wait 60 seconds.", "Pipette B: the whole well into Beaker T.", "Watch 60 seconds. Record saw light, how sure, seconds and brightness.", "Down the sink, rinse Beaker T and Pipette B 3 times.", "Repeat for the next well."] },
      { type: "callout", tone: "tip", title: "Try it online", text: "The online lab runs the same screen in the browser, so absent students can still collect data." },
    ],
  },
  {
    slug: "luminol-limit-lab",
    kit: "luminol",
    type: "lab",
    title: "Case LMN-2026: the luminol screen",
    summary: "Run the copper control and screen all six swabs in the browser.",
    tier: "free",
    sample: true,
    minutes: 20,
    ngss: ["MS-PS1-2", "SEP-4", "SEP-5", "CCC-3"],
    labSlug: "luminol-limit",
  },
  {
    slug: "luminol-a4-whole-room",
    kit: "luminol",
    type: "instructions",
    section: "A.4",
    title: "A.4 Pool the class data",
    summary: "Every group's wells on one board. Same wells, different answers: why?",
    tier: "kit_owner",
    minutes: 40,
    ngss: ["SEP-4", "SEP-6", "SEP-7", "CCC-1"],
    body: [
      { type: "steps", items: ["Copy your group's wells before you see anyone else's (p. 42).", "Fill one row per group on the class board (p. 43).", "Plot an X above every well a group called glowing (p. 44).", "Find a group that differs. Ask what they did.", "Agree the list the lab will use: what most groups saw."] },
    ],
  },
  {
    slug: "luminol-a5-who-fits",
    kit: "luminol",
    type: "instructions",
    section: "A.5",
    title: "A.5 Who fits the evidence",
    summary: "The unit's screen, the timeline grid and Evidence Locker 3.",
    tier: "kit_owner",
    minutes: 50,
    ngss: ["SEP-6", "SEP-7"],
    body: [
      { type: "steps", items: ["Compare your class list with the unit's screen (p. 47).", "Start with the times on the board (p. 48).", "Fill the grid for Dana, Theo and Priya (p. 49).", "Crack Evidence Locker 3 (p. 50).", "Clean up, then sign off the case (pp. 53-54)."] },
    ],
  },
  {
    slug: "luminol-unit-screen",
    kit: "luminol",
    type: "instructions",
    section: "A.5",
    title: "A.5 The unit's screen (answer key)",
    summary: "What the forensic unit found. Switch this on for a class when they reach page 47: it also unlocks the reveal in the online lab.",
    tier: "kit_owner",
    minutes: 10,
    body: [
      { type: "table", head: ["Well", "Swabbed from", "The unit's screen"], rows: [["1", "Inside the display case", "Glowed"], ["2", "Water in the mop bucket", "Glowed"], ["3", "Staff door frame", "Glowed"], ["4", "Main entrance handle", "Nothing"], ["5", "Gallery 2 floor", "Nothing"], ["6", "Front desk", "Nothing"]] },
      { type: "callout", tone: "teacher", title: "Teacher note", text: "Keep this off until your class has pooled its own data (A.4). Students who missed well 3 should go back and ask why." },
    ],
  },
  {
    slug: "luminol-teacher-guide",
    kit: "luminol",
    type: "pdf",
    title: "Teacher guide: Luminol Forensics Kit",
    summary: "Pacing, setup, safety and clean-up.",
    tier: "kit_owner",
    minutes: 15,
    pdf: {
      heading: "Teacher guide",
      subtitle: "Luminol Forensics Kit · Grades 6-8",
      sections: [
        { heading: "Pacing", lines: ["A.0 Predict: 35 min", "A.1 Why luminol glows: 45 min", "A.2 Copper control: 40 min", "A.3 Six-well screen: 50 min", "A.4 Class data: 40 min", "A.5 Who fits the evidence: 50 min"] },
        { heading: "School provides", lines: ["Safety goggles, tap water, a sink."] },
        { heading: "Safety and clean-up", lines: ["Goggles, then gloves, before any vial opens.", "Used solutions down the sink, cold tap running, 30 seconds after the last pour.", "Rinse beakers and pipettes 3 times. Box back to the teacher."] },
        { heading: "Answer key", lines: ["Kept separate: switch on 'The unit's screen' for a class when you are ready."] },
      ],
    },
  },
  {
    slug: "luminol-training-walkthrough",
    kit: "luminol",
    type: "training",
    title: "Running the Luminol case: a teacher walkthrough",
    summary: "Pacing, the two-beaker rule, and running the A.4 discussion.",
    tier: "subscription",
    minutes: 30,
    body: [
      { type: "h", text: "The hook" },
      { type: "p", text: "Keep A.0 short. The prediction carries the case." },
      { type: "h", text: "Where runs go wrong" },
      { type: "list", items: ["Copper in Beaker T: every well glows. Watch for it.", "A room that isn't dark: check blinds, screens and the door.", "Looking for 5 seconds: faint wells take up to a minute."] },
      { type: "h", text: "Running A.4" },
      { type: "p", text: "Ask the group that differs what they did, before anyone says who is right." },
    ],
  },
  {
    slug: "luminol-training-video",
    kit: "luminol",
    type: "video",
    parent: "luminol-training-walkthrough",
    title: "Walkthrough: the first day of the case",
    summary: "The first day of the Luminol case from the teacher's side.",
    tier: "subscription",
    narration: [
      "Welcome to the Luminol case walkthrough.",
      "Day one needs only the Field Manual and a pencil.",
      "Keep the hook short. The prediction carries the lesson.",
      "Write every prediction on the board. You will come back to it.",
      "In A.3 students screen six wells, the same way every time.",
      "In A.5 they find out who fits.",
    ],
  },

  // =====================================================================================
  // CIRCUIT BUILDERS KIT (grades 4-5), in development
  // =====================================================================================
  {
    slug: "circuits-what-lights",
    kit: "circuits",
    type: "instructions",
    section: "1",
    title: "What makes a bulb light?",
    summary: "Students try to light a bulb with one battery and one wire, then draw the path that works.",
    tier: "free",
    sample: true,
    minutes: 40,
    ngss: ["4-PS3-2", "SEP-3", "CCC-2"],
    body: [
      { type: "p", text: "Give a student one battery, one bulb and one wire, and ask them to light it. Most will try three or four ways before it works. Every try that fails is evidence." },
      { type: "materials", items: ["1 battery pack", "1 bulb in holder", "2 snap wires", "Student journal page 2"] },
      { type: "steps", items: ["Try to light the bulb. Draw every way you try, including the ones that fail.", "Circle the drawings where the bulb lit.", "Trace the path from the battery, through the bulb, and back. What do the working drawings share?", "Write a rule: a bulb lights when ..."] },
      { type: "explain", prompt: "Why did some of your tries not light the bulb? Use the word 'path' in your answer." },
    ],
  },
  {
    slug: "circuits-intro-video",
    kit: "circuits",
    type: "video",
    parent: "circuits-what-lights",
    title: "One battery, one bulb, one wire",
    summary: "A short challenge video to start the unit.",
    tier: "free",
    sample: true,
    narration: [
      "Here is a challenge.",
      "One battery. One bulb. One wire.",
      "Can you make the bulb light?",
      "Draw every try, even the ones that fail.",
      "The failures are clues about the path electricity needs.",
    ],
  },
  {
    slug: "circuits-series-parallel",
    kit: "circuits",
    type: "instructions",
    section: "3",
    title: "Series or parallel?",
    summary: "Add a second bulb two different ways and compare brightness.",
    tier: "kit_owner",
    minutes: 45,
    ngss: ["4-PS3-2", "4-PS3-4", "SEP-3", "SEP-6", "CCC-5"],
    body: [
      { type: "p", text: "There are two ways to add a second bulb. In series, there is one path. In parallel, there are two." },
      { type: "steps", items: ["Build a circuit with two bulbs in a single loop (series). Rate brightness 0-3.", "Unscrew one bulb. What happens to the other?", "Build the parallel circuit on journal page 6. Rate brightness again.", "Unscrew one bulb. What happens now?"] },
      { type: "explain", prompt: "Which way would you wire the lights in a house? Use your evidence." },
    ],
  },
  {
    slug: "circuits-journal",
    kit: "circuits",
    type: "pdf",
    parent: "circuits-series-parallel",
    title: "Series and parallel journal pages",
    summary: "Brightness tables and drawing space.",
    tier: "kit_owner",
    pdf: {
      heading: "Series or parallel?",
      subtitle: "Circuit Builders Kit · Grades 4-5",
      sections: [
        { heading: "Series circuit", lines: ["Brightness with 2 bulbs (0-3): ____", "When I unscrew one bulb, the other: ____________"] },
        { heading: "Parallel circuit", lines: ["Brightness with 2 bulbs (0-3): ____", "When I unscrew one bulb, the other: ____________"] },
        { heading: "Draw both circuits", lines: [""], writeLines: 6 },
      ],
    },
  },
  {
    slug: "circuits-sandbox-lab",
    kit: "circuits",
    type: "lab",
    title: "Circuit Sandbox",
    summary: "Close switches, add bulbs and batteries, and see how energy moves through series and parallel circuits.",
    tier: "free",
    sample: true,
    minutes: 20,
    ngss: ["4-PS3-2", "SEP-3", "CCC-5"],
    labSlug: "circuit-sandbox",
  },
  {
    slug: "circuits-teacher-guide",
    kit: "circuits",
    type: "pdf",
    title: "Teacher guide: Circuit Builders Kit",
    summary: "Unit overview, pacing and answer key.",
    tier: "kit_owner",
    pdf: {
      heading: "Teacher guide",
      subtitle: "Circuit Builders Kit · Grades 4-5",
      sections: [
        { heading: "Unit at a glance", lines: ["1. What makes a bulb light?", "2. Conductors and insulators", "3. Series or parallel?", "4. Design a night light"] },
        { heading: "Big idea", lines: ["Energy can be moved from place to place by electric currents (4-PS3-2)."] },
      ],
    },
  },
  {
    slug: "circuits-training",
    kit: "circuits",
    type: "training",
    title: "Teaching energy transfer in grade 4",
    summary: "How to keep 'electricity' concrete for nine-year-olds, with discussion moves that work.",
    tier: "subscription",
    minutes: 25,
    body: [
      { type: "p", text: "Fourth graders reason best from things they can see change. Keep every claim tied to a bulb that got brighter, dimmer or went out." },
      { type: "list", items: ["Ask 'what's your evidence?' before 'why?'", "Let failed circuits stay on the table as data.", "Use 'path' before 'current'."] },
    ],
  },

  // =====================================================================================
  // CLEAN WATER ENGINEERING KIT (grades 9-10), in development
  // =====================================================================================
  {
    slug: "water-where-it-goes",
    kit: "clean-water",
    type: "instructions",
    section: "1",
    title: "Where does dirty water go?",
    summary: "Map a local watershed and define the problem a filter has to solve.",
    tier: "free",
    sample: true,
    minutes: 45,
    ngss: ["HS-ESS3-4", "SEP-6", "CCC-4"],
    body: [
      { type: "p", text: "Before teams design anything, they need a precise problem. Today students trace where runoff from their own school goes, and what it carries with it." },
      { type: "steps", items: ["Find your school on the watershed map.", "Trace the path of runoff to the nearest creek or channel.", "List what the water could pick up on the way.", "Write a problem statement with at least two criteria and one constraint."] },
      { type: "explain", prompt: "Write your problem statement. Which criterion matters most to your community?" },
    ],
  },
  {
    slug: "water-design-a-filter",
    kit: "clean-water",
    type: "instructions",
    section: "2",
    title: "Design a filter",
    summary: "Choose layers, predict clarity and cost, then build and test.",
    tier: "kit_owner",
    minutes: 90,
    ngss: ["HS-ETS1-2", "HS-ETS1-3", "SEP-6", "SEP-7"],
    body: [
      { type: "p", text: "Each material removes something different. Gravel stops large particles, sand stops fine ones, charcoal grabs dissolved color and smell, and cotton holds it all in place." },
      { type: "steps", items: ["Sketch two designs with different layer orders.", "Predict clarity (NTU) and cost for each.", "Build your better design and pour one sample packet through.", "Measure turbidity with the turbidity card.", "Revise once and test again."] },
      { type: "explain", prompt: "Which trade-off did your team make, and would your community accept it?" },
    ],
  },
  {
    slug: "water-design-brief",
    kit: "clean-water",
    type: "pdf",
    parent: "water-design-a-filter",
    title: "Design brief and test log",
    summary: "Criteria, constraints, and the two-round test log.",
    tier: "kit_owner",
    pdf: {
      heading: "Design brief",
      subtitle: "Clean Water Engineering Kit · Grades 9-10",
      sections: [
        { heading: "Criteria", lines: ["Turbidity below 10 NTU", "Flow of at least 50 mL per minute"] },
        { heading: "Constraint", lines: ["Materials budget: $2.00 per filter"] },
        { heading: "Test log", lines: ["Round 1: NTU ____  Flow ____  Cost ____", "Round 2: NTU ____  Flow ____  Cost ____"], writeLines: 3 },
      ],
    },
  },
  {
    slug: "water-filter-video",
    kit: "clean-water",
    type: "video",
    parent: "water-design-a-filter",
    title: "How a layered filter works",
    summary: "What each layer removes, and why order matters.",
    tier: "kit_owner",
    narration: [
      "A layered filter works like a series of nets.",
      "Gravel stops the largest particles first.",
      "Sand catches the fine particles gravel lets through.",
      "Charcoal grabs dissolved color and smell.",
      "Change the order, and the filter clogs or leaks.",
      "Your job is to find the design that works for the lowest cost.",
    ],
  },
  {
    slug: "water-filter-lab",
    kit: "clean-water",
    type: "lab",
    title: "Filter Designer",
    summary: "Stack layers, run a sample, and trade off clarity, flow and cost.",
    tier: "free",
    sample: true,
    minutes: 25,
    ngss: ["HS-ETS1-2", "HS-ETS1-3", "CCC-4"],
    labSlug: "filter-designer",
  },
  {
    slug: "water-teacher-guide",
    kit: "clean-water",
    type: "pdf",
    title: "Teacher guide: Clean Water Engineering Kit",
    summary: "Unit overview, rubric and safety.",
    tier: "kit_owner",
    pdf: {
      heading: "Teacher guide",
      subtitle: "Clean Water Engineering Kit · Grades 9-10",
      sections: [
        { heading: "Unit at a glance", lines: ["1. Where does dirty water go?", "2. Design a filter", "3. Test and revise", "4. Defend your design"] },
        { heading: "Safety", lines: ["Sample water packets are clay and food coloring only. Nobody drinks filtered water."] },
      ],
    },
  },
  {
    slug: "water-training",
    kit: "clean-water",
    type: "training",
    title: "Coaching engineering design teams",
    summary: "Keep teams iterating instead of polishing their first idea.",
    tier: "subscription",
    minutes: 25,
    body: [
      { type: "p", text: "The most common failure in design units is a team that falls in love with its first sketch. Build revision into the schedule so it is not optional." },
      { type: "list", items: ["Require two sketches before any build.", "Make round 2 mandatory, even for teams that 'passed' round 1.", "Grade the reasoning about trade-offs, not the NTU number."] },
    ],
  },

  // =====================================================================================
  // HIGH SCHOOL CHEMISTRY LABS (grades 9-12): online labs ready, physical kits in development
  // =====================================================================================
  {
    // Everything here is taken from the lab's own guide (its goals, bench notes and safety line).
    slug: "chem-fuel-calorimetry",
    kit: CHEM_KIT,
    type: "instructions",
    title: "How much energy is in a candle?",
    summary: "Get ready for the fuel calorimetry lab: heat water with a tea light and work out the energy stored in wax.",
    tier: "free",
    sample: true,
    ngss: ["HS-PS1-4", "HS-PS3-1", "SEP-3", "SEP-5"],
    body: [
      { type: "p", text: "Burning wax releases energy. Catch some of it in water, and the temperature rise tells you how much." },
      { type: "list", items: ["Calculate the heat absorbed by water with q = mcΔT.", "Find the energy released per gram of a fuel from your own data.", "Use an energy model to explain why your value is lower than the accepted one."] },
      { type: "materials", items: ["2 tea lights", "Foil sheet", "50 mL foil cup", "2 pipettes", "Balance, lighter and fire-safe tile (from your school)"] },
      { type: "callout", tone: "safety", title: "Open flame", text: "This lab uses an open flame. Tie back hair, wear goggles, keep the tile clear and let the foil cool before touching it." },
      { type: "callout", tone: "teacher", title: "What to expect", text: "Expect about 10 to 20 kJ/g. Open-air calorimeters lose most of the heat." },
      { type: "explain", prompt: "Where did the rest of the energy go? Use your own numbers in your answer." },
    ],
  },
  // One free lab per kit, the rest for owners and plans (DECISIONS D14, D21).
  ...CHEM_LABS.map(
    (l): ContentSeed => ({
      slug: chemContentSlug(l.slug),
      kit: CHEM_KIT,
      type: "lab",
      title: l.title,
      summary: l.blurb,
      tier: l.number === 1 ? "free" : "kit_owner",
      sample: l.number === 1,
      ngss: l.ngss,
      labSlug: l.slug,
    }),
  ),

  // =====================================================================================
  // GENERAL TEACHER TRAINING (subscription)
  // =====================================================================================
  {
    slug: "training-curie-ai",
    kit: null,
    type: "training",
    title: "Teaching with Curie.AI",
    summary: "Turn Curie on for a class, set limits, and read conversations to find misconceptions.",
    tier: "subscription",
    minutes: 20,
    body: [
      { type: "p", text: "Curie is off until you turn it on for a class. When it is on, students reach it from the class page with no personal information." },
      { type: "list", items: ["Curie gives hints and questions, not answers.", "It stays on the lesson the class is working on.", "You can read every conversation from the class page.", "Set a daily message limit for the class."] },
      { type: "callout", tone: "teacher", title: "Use the transcripts", text: "Read five conversations after a lab. The questions students ask Curie are the fastest map of what the class still finds confusing." },
    ],
  },
  {
    slug: "training-accessible-labs",
    kit: null,
    type: "training",
    title: "Accessible science labs for every learner",
    summary: "Captions, keyboard-only labs, and hands-on roles that include every student.",
    tier: "subscription",
    minutes: 25,
    body: [
      { type: "p", text: `Every ${brand.shortName} online lab works by keyboard alone and with a screen reader, and every video has captions and a transcript. This course shows how to use those features on purpose.` },
      { type: "list", items: ["Assign rotating lab roles: reader, measurer, recorder, skeptic.", "Turn captions on by default when projecting videos.", "Offer the transcript as a reading scaffold before the video."] },
    ],
  },
];

export function contentBySlug(slug: string) {
  return CONTENT.find((c) => c.slug === slug);
}
