// The 18 high school chemistry labs. Each one is a finished, self-contained HTML file in labs/chemistry/ with its own
// look, shown as it is (DECISIONS D21). Titles, blurbs and standards come from the labs themselves.
// They are served by src/app/api/labs/[slug]/app, which checks access; never put them in public/.

export const CHEM_KIT = "chemistry-labs";

export type ChemLab = { number: number; slug: string; file: string; title: string; blurb: string; ngss: string[] };

export const CHEM_LABS: ChemLab[] = [
  { number: 1, slug: "fuel-calorimetry", file: "lab01-fuel-calorimetry.html", title: "Fuel calorimetry", blurb: "Heat water with a tea light and find how much energy is stored in wax.", ngss: ["HS-PS1-4", "HS-PS3-1", "SEP-3", "SEP-5"] },
  { number: 2, slug: "conservation-of-mass", file: "lab02-conservation-of-mass.html", title: "Conservation of mass", blurb: "Mix a fizzing reaction in a sealed bottle and a zip bag. Does the mass really change?", ngss: ["HS-PS1-7", "SEP-5"] },
  { number: 3, slug: "evaporation-imf", file: "lab03-evaporation-imf.html", title: "Evaporation and intermolecular forces", blurb: "Wet three wicks and watch which liquid cools the fastest, and why.", ngss: ["HS-PS1-3", "SEP-3"] },
  { number: 4, slug: "heat-flow-convection", file: "lab04-heat-flow-convection.html", title: "Heat flow, mixing and convection", blurb: "Mix hot and cold water, then follow a drop of dye as it rides the currents.", ngss: ["HS-PS3-4", "HS-ESS2-3", "SEP-3"] },
  { number: 5, slug: "metal-reactivity", file: "lab05-metal-reactivity.html", title: "Metal reactivity with dilute acid", blurb: "Drop four metals in acid and rank them by how hard they fizz.", ngss: ["HS-PS1-1", "HS-PS1-2", "SEP-6"] },
  { number: 6, slug: "chemical-change-well-plate", file: "lab06-chemical-change-well-plate.html", title: "Evidence of chemical change", blurb: "Mix drops in a well plate and decide which mixtures made something new.", ngss: ["HS-PS1-2", "HS-PS1-7", "SEP-4"] },
  { number: 7, slug: "mole-ratio-gas-volume", file: "lab07-mole-ratio-gas-volume.html", title: "Mole ratio by gas volume", blurb: "Collect gas in a syringe and discover which reactant runs out first.", ngss: ["HS-PS1-7", "SEP-5"] },
  { number: 8, slug: "bonding-bulk-properties", file: "lab08-bonding-bulk-properties.html", title: "Bonding and bulk properties", blurb: "Test salt, sugar, wax and sand to work out how their particles are held together.", ngss: ["HS-PS1-3", "SEP-3"] },
  { number: 9, slug: "paper-chromatography", file: "lab09-paper-chromatography.html", title: "Paper chromatography", blurb: "Pull an ink apart into its hidden colors and identify each dye.", ngss: ["HS-PS1-3", "SEP-4"] },
  { number: 10, slug: "hot-and-cold-bond-energy", file: "lab10-hot-and-cold-bond-energy.html", title: "Hot and cold: bond energy", blurb: "Some mixtures heat up and some cool down. Track the energy through the bonds.", ngss: ["HS-PS1-4", "SEP-2"] },
  { number: 11, slug: "phone-colorimetry", file: "lab11-phone-colorimetry.html", title: "Phone colorimetry", blurb: "Turn a phone camera into an instrument that measures concentration.", ngss: ["HS-PS1-5", "SEP-4", "SEP-5"] },
  { number: 12, slug: "reaction-rate", file: "lab12-reaction-rate.html", title: "Reaction rate", blurb: "Race fizzing tablets by changing temperature and acid concentration.", ngss: ["HS-PS1-5", "SEP-3"] },
  { number: 13, slug: "co2-capture", file: "lab13-co2-capture.html", title: "CO₂ capture design challenge", blurb: "Design a scrubber that catches carbon dioxide before it escapes.", ngss: ["HS-ESS2-6", "HS-ESS3-6", "SEP-6"] },
  { number: 14, slug: "le-chatelier-co2", file: "lab14-le-chatelier-co2.html", title: "Le Chatelier with CO₂", blurb: "Push and pull a syringe to shift an equilibrium back and forth.", ngss: ["HS-PS1-6", "SEP-6"] },
  { number: 15, slug: "ocean-acidification", file: "lab15-ocean-acidification.html", title: "Ocean acidification and buffering", blurb: "Raise the CO₂ in the air and see what happens to seawater and shells.", ngss: ["HS-PS1-6", "HS-ESS2-6", "SEP-3"] },
  { number: 16, slug: "drop-count-titration", file: "lab16-drop-count-titration.html", title: "Drop-count titration", blurb: "Count drops until the color flips, then calculate how strong vinegar is.", ngss: ["HS-PS1-7", "SEP-5"] },
  { number: 17, slug: "water-quality-treatment", file: "lab17-water-quality-treatment.html", title: "Water quality and treatment", blurb: "Test dirty water, build a filter in layers, and test what comes out.", ngss: [] },
  { number: 18, slug: "galvanic-cell", file: "lab18-galvanic-cell.html", title: "Zinc and copper galvanic cell", blurb: "Build a battery from two metals and light an LED.", ngss: ["HS-PS1-2"] },
];

export const chemLabBySlug = (slug: string) => CHEM_LABS.find((l) => l.slug === slug) ?? null;

/** The lesson-list entry (content_items.slug) for a chemistry lab. */
export const chemContentSlug = (slug: string) => `chem-${slug}-lab`;
