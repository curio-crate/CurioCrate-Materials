// NGSS high-school performance expectations: code, discipline and a short paraphrased title for search and tagging.
// The full statements (clarifications, assessment boundaries) are linked on nextgenscience.org, not copied here.

export type Standard = { code: string; domain: "PS" | "LS" | "ESS" | "ETS"; topic: string; title: string };

const T: [string, string, string][] = [
  ["HS-PS1-1", "Structure and properties of matter", "Predict properties of elements from patterns of electrons in the periodic table"],
  ["HS-PS1-2", "Chemical reactions", "Explain the outcome of a simple chemical reaction from atomic structure and periodic trends"],
  ["HS-PS1-3", "Structure and properties of matter", "Infer the strength of electrical forces between particles from bulk-scale properties"],
  ["HS-PS1-4", "Chemical reactions", "Model how the release or absorption of energy depends on changes in bond energy"],
  ["HS-PS1-5", "Chemical reactions", "Explain how temperature and concentration affect reaction rate"],
  ["HS-PS1-6", "Chemical reactions", "Refine a design to shift a chemical system at equilibrium toward more product"],
  ["HS-PS1-7", "Chemical reactions", "Use mathematics to show atoms and mass are conserved in a reaction"],
  ["HS-PS1-8", "Nuclear processes", "Model changes in the nucleus during fission, fusion and radioactive decay"],
  ["HS-PS2-1", "Forces and motion", "Analyze data supporting Newton's second law (F = ma)"],
  ["HS-PS2-2", "Forces and motion", "Show total momentum is conserved when no net force acts on a system"],
  ["HS-PS2-3", "Forces and motion", "Design a device that minimizes the force on an object in a collision"],
  ["HS-PS2-4", "Types of interactions", "Use Newton's law of gravitation and Coulomb's law to predict forces"],
  ["HS-PS2-5", "Types of interactions", "Show an electric current produces a magnetic field and a changing magnetic field produces a current"],
  ["HS-PS2-6", "Types of interactions", "Explain why molecular-level structure matters for the function of designed materials"],
  ["HS-PS3-1", "Energy", "Model the change in energy of one component of a system when others change"],
  ["HS-PS3-2", "Energy", "Model energy at the macroscopic scale as motion of particles and relative positions"],
  ["HS-PS3-3", "Energy", "Design a device that converts one form of energy into another"],
  ["HS-PS3-4", "Energy", "Show thermal energy transfer leads to a more uniform energy distribution"],
  ["HS-PS3-5", "Energy", "Model forces between objects interacting through electric or magnetic fields"],
  ["HS-PS4-1", "Waves", "Relate frequency, wavelength and speed of waves in different media"],
  ["HS-PS4-2", "Waves", "Evaluate advantages of digital transmission and storage of information"],
  ["HS-PS4-3", "Waves", "Evaluate wave and particle models of electromagnetic radiation"],
  ["HS-PS4-4", "Waves", "Evaluate claims about the effects of electromagnetic radiation absorbed by matter"],
  ["HS-PS4-5", "Waves", "Explain how devices use wave behavior to transmit and capture information and energy"],
  ["HS-LS1-1", "Structure and function", "Explain how DNA structure determines proteins that carry out cell functions"],
  ["HS-LS1-2", "Structure and function", "Model hierarchical organization of interacting systems in multicellular organisms"],
  ["HS-LS1-3", "Structure and function", "Investigate how feedback mechanisms maintain homeostasis"],
  ["HS-LS1-4", "Growth and development", "Model the role of mitosis and differentiation in complex organisms"],
  ["HS-LS1-5", "Matter and energy in organisms", "Model how photosynthesis turns light energy into stored chemical energy"],
  ["HS-LS1-6", "Matter and energy in organisms", "Explain how carbon, hydrogen and oxygen from sugar form other large molecules"],
  ["HS-LS1-7", "Matter and energy in organisms", "Model cellular respiration as a chemical process releasing energy"],
  ["HS-LS2-1", "Ecosystems", "Use math to explain factors that affect carrying capacity"],
  ["HS-LS2-2", "Ecosystems", "Use math to explain factors affecting biodiversity and populations"],
  ["HS-LS2-3", "Ecosystems", "Explain cycling of matter and flow of energy in aerobic and anaerobic conditions"],
  ["HS-LS2-4", "Ecosystems", "Use math to support claims about energy flow among trophic levels"],
  ["HS-LS2-5", "Ecosystems", "Model photosynthesis and respiration in the carbon cycle"],
  ["HS-LS2-6", "Ecosystems", "Evaluate claims that ecosystems keep stable conditions yet may change"],
  ["HS-LS2-7", "Ecosystems", "Design a solution to reduce human impacts on the environment and biodiversity"],
  ["HS-LS2-8", "Social interactions", "Evaluate the role of group behavior in survival and reproduction"],
  ["HS-LS3-1", "Heredity", "Ask questions about the role of DNA and chromosomes in coding traits"],
  ["HS-LS3-2", "Heredity", "Make claims that inheritable variation comes from meiosis, replication errors and mutation"],
  ["HS-LS3-3", "Heredity", "Use statistics to explain variation and distribution of traits in a population"],
  ["HS-LS4-1", "Evolution", "Communicate that common ancestry and evolution are supported by multiple lines of evidence"],
  ["HS-LS4-2", "Evolution", "Explain evolution from population potential, variation, competition and selection"],
  ["HS-LS4-3", "Evolution", "Use statistics to show organisms with advantageous traits increase in proportion"],
  ["HS-LS4-4", "Evolution", "Explain how natural selection leads to adaptation of populations"],
  ["HS-LS4-5", "Evolution", "Evaluate evidence that changing conditions can cause species changes or extinction"],
  ["HS-LS4-6", "Evolution", "Create or revise a simulation to test a solution to threats to biodiversity"],
  ["HS-ESS1-1", "Space systems", "Model the life span of the Sun and the role of nuclear fusion"],
  ["HS-ESS1-2", "Space systems", "Explain the Big Bang theory from astronomical evidence"],
  ["HS-ESS1-3", "Space systems", "Communicate how stars produce elements"],
  ["HS-ESS1-4", "Space systems", "Use math to predict the motion of orbiting objects in the solar system"],
  ["HS-ESS1-5", "History of Earth", "Evaluate evidence for plate tectonics from the ages of crustal rocks"],
  ["HS-ESS1-6", "History of Earth", "Use evidence from ancient Earth materials and meteorites to explain Earth's formation"],
  ["HS-ESS2-1", "Earth's systems", "Model how internal and surface processes shape continental and ocean-floor features"],
  ["HS-ESS2-2", "Earth's systems", "Analyze how changes to one Earth system feed back to cause changes in others"],
  ["HS-ESS2-3", "Earth's systems", "Model the cycling of matter by thermal convection in Earth's interior"],
  ["HS-ESS2-4", "Earth's systems", "Model how variations in energy flow into and out of Earth's systems change climate"],
  ["HS-ESS2-5", "Earth's systems", "Investigate the properties of water and its effects on Earth materials"],
  ["HS-ESS2-6", "Earth's systems", "Model the cycling of carbon among the hydrosphere, atmosphere, geosphere and biosphere"],
  ["HS-ESS2-7", "Earth's systems", "Argue for the coevolution of Earth's systems and life"],
  ["HS-ESS3-1", "Earth and human activity", "Explain how resources, hazards and climate change have influenced human activity"],
  ["HS-ESS3-2", "Earth and human activity", "Evaluate design solutions for developing, managing and using energy and mineral resources"],
  ["HS-ESS3-3", "Earth and human activity", "Simulate relationships among resource management, human populations and biodiversity"],
  ["HS-ESS3-4", "Earth and human activity", "Evaluate a solution for reducing human impacts on natural systems"],
  ["HS-ESS3-5", "Earth and human activity", "Analyze climate data and models to forecast rates of climate change"],
  ["HS-ESS3-6", "Earth and human activity", "Use a model to describe how human activity changes Earth's systems"],
  ["HS-ETS1-1", "Engineering design", "Analyze a major global challenge to specify criteria and constraints for solutions"],
  ["HS-ETS1-2", "Engineering design", "Design a solution by breaking a complex problem into smaller, solvable problems"],
  ["HS-ETS1-3", "Engineering design", "Evaluate a solution based on prioritized criteria and trade-offs"],
  ["HS-ETS1-4", "Engineering design", "Use a computer simulation to model the impact of proposed solutions"],
];

export const NGSS_HS: Standard[] = T.map(([code, topic, title]) => ({ code, topic, title, domain: code.split("-")[1].replace(/\d+$/, "") as Standard["domain"] }));
export const NGSS_DOMAIN_LABEL: Record<Standard["domain"], string> = { PS: "Physical science", LS: "Life science", ESS: "Earth and space science", ETS: "Engineering" };
const BY_CODE = new Map(NGSS_HS.map((s) => [s.code, s]));
export const standardOf = (code: string) => BY_CODE.get(code.toUpperCase()) ?? null;
export const standardUrl = (code: string) => `https://www.nextgenscience.org/search-standards?keys=${encodeURIComponent(code)}`;

/** Standards matching a search (code, topic or title) and an optional domain. */
export function searchStandards(q: string, domain?: string | null) {
  const n = q.trim().toLowerCase();
  return NGSS_HS.filter((s) => (!domain || s.domain === domain) && (!n || s.code.toLowerCase().includes(n) || s.title.toLowerCase().includes(n) || s.topic.toLowerCase().includes(n)));
}
