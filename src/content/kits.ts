// Kit lines. Luminol is Curiocrate's real kit (details from curiocrate.org/kits/luminol).
// Circuits and Clean Water are placeholder kit lines (status "in_development") so the catalog
// demonstrates grades 4-10; see DECISIONS.md. Edit or remove them in this file and re-seed.

export type KitStatus = "available" | "in_development";
export type KitAccent = "lum" | "blue" | "gold";

export type KitSeed = {
  slug: string;
  name: string;
  shortName: string;
  code: string; // printed on box / used as redemption code prefix
  gradeBand: string;
  gradeMin: number;
  gradeMax: number;
  tagline: string;
  description: string;
  status: KitStatus;
  accent: KitAccent;
  version: string;
  versionNotes: string;
  inTheBox: string[];
  skills: string[];
  ngss: string[];
};

export const KITS: KitSeed[] = [
  {
    slug: "luminol",
    name: "Luminol Forensics Kit",
    shortName: "Luminol",
    code: "LMN",
    gradeBand: "Grades 6–8",
    gradeMin: 6,
    gradeMax: 8,
    tagline: "Real forensic chemistry. Zero prep for teachers.",
    description:
      "A museum break-in. A mopped floor. Six swabs, three suspects. Students screen for blood with real luminol and name who fits the evidence.",
    status: "available",
    accent: "lum",
    version: "2026.1",
    versionNotes: "Matches the Luminol Field Manual, Case LMN-2026.",
    inTheBox: [
      "Beakers C and T (250 mL)",
      "Luminol, carbonate, peroxide",
      "Copper sulfate dropper",
      "Sealed 6-well swab plate",
      "Pipettes A and B",
      "Gloves",
      "Fold-up dark box",
      "60-page field manual",
      "Teacher guide",
    ],
    skills: [
      "Redox reactions",
      "Catalysts and enzymes",
      "pH",
      "Controls",
      "Screening tests",
      "Evidence-based reasoning",
    ],
    ngss: ["MS-PS1-2", "PS1.B", "SEP-3", "SEP-4", "SEP-5", "SEP-6", "SEP-7", "CCC-1", "CCC-2", "CCC-3"],
  },
  {
    slug: "circuits",
    name: "Circuit Builders Kit",
    shortName: "Circuits",
    code: "CRC",
    gradeBand: "Grades 4–5",
    gradeMin: 4,
    gradeMax: 5,
    tagline: "Light a bulb, then figure out why it lights.",
    description:
      "Students build series and parallel circuits with batteries, bulbs and switches, then use what they find to explain how energy moves from place to place.",
    status: "in_development",
    accent: "gold",
    version: "2026.0-preview",
    versionNotes: "Preview materials while the physical kit is in development.",
    inTheBox: ["Battery packs", "Bulbs and holders", "Switches", "Snap wires", "Student journal", "Teacher guide"],
    skills: ["Closed circuits", "Series and parallel", "Conductors and insulators", "Energy transfer", "Fair tests"],
    ngss: ["4-PS3-2", "4-PS3-4", "SEP-3", "SEP-6", "CCC-2", "CCC-5"],
  },
  {
    slug: "clean-water",
    name: "Clean Water Engineering Kit",
    shortName: "Clean Water",
    code: "H2O",
    gradeBand: "Grades 9–10",
    gradeMin: 9,
    gradeMax: 10,
    tagline: "Design a filter. Test it. Defend your design.",
    description:
      "Teams design, build and test layered water filters against cost and clarity constraints, then argue for the design their community should use.",
    status: "in_development",
    accent: "blue",
    version: "2026.0-preview",
    versionNotes: "Preview materials while the physical kit is in development.",
    inTheBox: ["Filter columns", "Sand, gravel and charcoal", "Turbidity cards", "Sample water packets", "Engineering notebook", "Teacher guide"],
    skills: ["Engineering design", "Constraints and trade-offs", "Turbidity", "Iterative testing", "Argument from evidence"],
    ngss: ["HS-ETS1-2", "HS-ETS1-3", "HS-ESS3-4", "SEP-6", "SEP-7", "CCC-4"],
  },
  {
    // The online labs are finished (src/content/chem-labs.ts); the physical kits are still in development.
    slug: "chemistry-labs",
    name: "High School Chemistry Labs",
    shortName: "Chemistry",
    code: "CHM",
    gradeBand: "Grades 9–12",
    gradeMin: 9,
    gradeMax: 12,
    tagline: "Eighteen chemistry labs. See what the particles do.",
    description:
      "Students light things, mix things and measure what happens, then zoom in to watch the particles. Eighteen online labs, from fuel calorimetry to a galvanic cell, each matched to a hands-on lab.",
    status: "in_development",
    accent: "blue",
    version: "2026.0-preview",
    versionNotes: "Online labs are ready. Preview while the physical kits are in development.",
    inTheBox: [
      "Tea lights, foil sheet and foil cup",
      "Bicarbonate, citric acid and weigh boats",
      "Aluminum, zinc, iron and copper pieces",
      "Chromatography strips and dyes",
      "Dropper bottles and pH strips",
      "Pipettes",
    ],
    skills: ["Energy and calorimetry", "Conservation of mass", "Intermolecular forces", "Reaction rates", "Equilibrium", "Acids and bases", "Electrochemistry"],
    ngss: ["HS-PS1-1", "HS-PS1-2", "HS-PS1-3", "HS-PS1-4", "HS-PS1-5", "HS-PS1-6", "HS-PS1-7", "HS-PS3-1", "HS-PS3-4", "HS-ESS2-3", "HS-ESS2-6", "HS-ESS3-6", "SEP-2", "SEP-3", "SEP-4", "SEP-5", "SEP-6"],
  },
];

export const NGSS_LABELS: Record<string, string> = {
  "MS-PS1-2": "Is it a chemical reaction?",
  "PS1.B": "Chemical reactions",
  "4-PS3-2": "Energy can be transferred by electric currents",
  "4-PS3-4": "Design a device that converts energy",
  "HS-ETS1-2": "Design a solution by breaking down a complex problem",
  "HS-ETS1-3": "Evaluate a solution against criteria and trade-offs",
  "HS-ESS3-4": "Reduce human impacts on natural systems",
  "HS-PS1-1": "Predict properties of elements from the periodic table",
  "HS-PS1-2": "Explain the outcome of a simple chemical reaction",
  "HS-PS1-3": "Infer forces between particles from bulk properties",
  "HS-PS1-4": "Model energy changes in reactions with bond energy",
  "HS-PS1-5": "Explain how temperature and concentration affect reaction rate",
  "HS-PS1-6": "Shift a chemical system at equilibrium",
  "HS-PS1-7": "Show that atoms and mass are conserved in a reaction",
  "HS-PS3-1": "Model how energy changes in one part of a system",
  "HS-PS3-4": "Show that thermal energy spreads out evenly",
  "HS-ESS2-3": "Model how convection cycles matter inside Earth",
  "HS-ESS2-6": "Model how carbon cycles through Earth's systems",
  "HS-ESS3-6": "Describe how human activity changes Earth's systems",
  "SEP-2": "Developing and using models",
  "SEP-3": "Planning and carrying out investigations",
  "SEP-4": "Analyzing and interpreting data",
  "SEP-5": "Using mathematics and computational thinking",
  "SEP-6": "Constructing explanations and designing solutions",
  "SEP-7": "Engaging in argument from evidence",
  "CCC-1": "Patterns",
  "CCC-2": "Cause and effect",
  "CCC-3": "Scale, proportion and quantity",
  "CCC-4": "Systems and system models",
  "CCC-5": "Energy and matter",
};

export function kitBySlug(slug: string) {
  return KITS.find((k) => k.slug === slug);
}
