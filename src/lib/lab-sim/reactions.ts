import type { ReactionInfo } from "./types";

// The built-in reactions, written as net ionic equations. K is at 25 °C (mol/L for dissolved, atm for gases; solids and
// water left out). Ksp, stability constants: CRC Handbook, 97th ed. K for gas reactions: from the heats of formation and
// entropies in species.ts. dH is left out when species.ts gives it. Rate constants name their source or say that they
// are simplified.
//
// Four kinds always run, because no real solution can switch them off: proton transfer (the pH model), gases leaving or
// entering water (Henry's law), soluble solids dissolving, and evaporation in closed containers. Library entries for
// those exist so designers can read and cite them; their note says "Always on".

type Extra = Partial<Omit<ReactionInfo, "id" | "label" | "reactants" | "products" | "type" | "category" | "teaches">>;
const all: Record<string, ReactionInfo> = {};

const side = (s: string) =>
  s.split(" + ").map((t) => {
    const m = t.trim().match(/^(?:(\d+) )?(\w+)$/);
    if (!m) throw new Error(`Bad term ${t}`);
    return { sp: m[2], n: Number(m[1] ?? 1) };
  });

/** "CaCO3 + 2 H_p -> Ca_2p + CO2 + H2O"; "=" for an equilibrium, "~>" for a reaction with a rate law. */
function add(category: string, id: string, label: string, eq: string, teaches: string[], extra: Extra = {}) {
  const [, left, arrow, right] = eq.match(/^(.*) (->|=|~>) (.*)$/)!;
  all[id] = { id, label, reactants: side(left), products: side(right), type: arrow === "->" ? "complete" : arrow === "=" ? "equilibrium" : "kinetic", category, teaches, ...extra };
}
const ALWAYS = "Always on: the pH model runs in every water solution.";
const FAST = "No rate law: it finishes in a few seconds of simulated time.";

// ---------- Acid-base ----------
add("Acid-base", "neutralization", "Strong acid and strong base", "H_p + OH_m = H2O", ["neutralization", "titration", "pH"], { K: 1.0e14, note: ALWAYS });
add("Acid-base", "acetic_acid_ionization", "Acetic acid giving a proton", "CH3COOH = CH3COO_m + H_p", ["weak acids", "buffers", "equilibrium"], { K: 1.75e-5, dH: -0.41, note: ALWAYS });
add("Acid-base", "ammonia_protonation", "Ammonia taking a proton", "NH3 + H_p = NH4_p", ["weak bases", "buffers"], { K: 1.76e9, dH: -51.95, note: ALWAYS });
add("Acid-base", "bicarbonate_acid", "Hydrogen carbonate and acid", "HCO3_m + H_p = CO2_aq + H2O", ["buffers", "ocean acidification"], { K: 2.24e6, dH: -9.15, note: ALWAYS });
add("Acid-base", "phosphate_buffer", "Phosphate buffer", "H2PO4_m = HPO4_2m + H_p", ["buffers", "polyprotic acids"], { K: 6.34e-8, dH: 3.6, note: ALWAYS });

// ---------- Precipitation (written as dissolving, so K is Ksp) ----------
const ksp = (id: string, name: string, eq: string, K: number, hazard?: string) => add("Precipitation", id, name, eq, ["precipitation", "Ksp", "net ionic equations"], { K, ...(hazard && { hazard }) });
ksp("ppt_AgCl", "Silver chloride precipitate", "AgCl = Ag_p + Cl_m", 1.77e-10);
ksp("ppt_AgBr", "Silver bromide precipitate", "AgBr = Ag_p + Br_m", 5.35e-13);
ksp("ppt_AgI", "Silver iodide precipitate", "AgI = Ag_p + I_m", 8.52e-17);
ksp("ppt_Ag2CrO4", "Silver chromate precipitate", "Ag2CrO4 = 2 Ag_p + CrO4_2m", 1.12e-12, "Chromates are toxic and can cause cancer.");
ksp("ppt_PbI2", "Lead(II) iodide precipitate", "PbI2 = Pb_2p + 2 I_m", 9.8e-9, "Lead compounds are toxic. Do not pour them down the sink.");
ksp("ppt_PbCl2", "Lead(II) chloride precipitate", "PbCl2 = Pb_2p + 2 Cl_m", 1.7e-5, "Lead compounds are toxic. Do not pour them down the sink.");
ksp("ppt_PbSO4", "Lead(II) sulfate precipitate", "PbSO4 = Pb_2p + SO4_2m", 2.53e-8, "Lead compounds are toxic. Do not pour them down the sink.");
ksp("ppt_BaSO4", "Barium sulfate precipitate", "BaSO4 = Ba_2p + SO4_2m", 1.08e-10, "Dissolved barium salts are toxic if swallowed.");
ksp("ppt_BaCO3", "Barium carbonate precipitate", "BaCO3 = Ba_2p + CO3_2m", 2.58e-9, "Dissolved barium salts are toxic if swallowed.");
ksp("ppt_CaCO3", "Calcium carbonate precipitate", "CaCO3 = Ca_2p + CO3_2m", 3.36e-9);
ksp("ppt_CaSO4", "Calcium sulfate precipitate", "CaSO4 = Ca_2p + SO4_2m", 4.93e-5);
ksp("ppt_CaF2", "Calcium fluoride precipitate", "CaF2 = Ca_2p + 2 F_m", 3.45e-11);
ksp("ppt_CaOH2", "Calcium hydroxide (limewater)", "CaOH2 = Ca_2p + 2 OH_m", 5.02e-6);
ksp("ppt_MgOH2", "Magnesium hydroxide precipitate", "MgOH2 = Mg_2p + 2 OH_m", 5.61e-12);
ksp("ppt_CuOH2", "Copper(II) hydroxide precipitate", "CuOH2 = Cu_2p + 2 OH_m", 2.2e-20);
ksp("ppt_CuCO3", "Copper(II) carbonate precipitate", "CuCO3 = Cu_2p + CO3_2m", 1.4e-10);
ksp("ppt_FeOH3", "Iron(III) hydroxide precipitate", "FeOH3 = Fe_3p + 3 OH_m", 2.79e-39);
ksp("ppt_FeOH2", "Iron(II) hydroxide precipitate", "FeOH2 = Fe_2p + 2 OH_m", 4.87e-17);
ksp("ppt_ZnOH2", "Zinc hydroxide precipitate", "ZnOH2 = Zn_2p + 2 OH_m", 3e-17);
ksp("ppt_AlOH3", "Aluminum hydroxide precipitate", "AlOH3 = Al_3p + 3 OH_m", 1.3e-33);
ksp("ppt_NiOH2", "Nickel(II) hydroxide precipitate", "NiOH2 = Ni_2p + 2 OH_m", 5.48e-16, "Nickel salts are toxic.");
ksp("ppt_CoOH2", "Cobalt(II) hydroxide precipitate", "CoOH2 = Co_2p + 2 OH_m", 5.92e-15, "Cobalt salts are toxic.");

// ---------- Making a gas ----------
add("Gas-forming", "carbonate_acid", "Chalk or marble in acid", "CaCO3 + 2 H_p -> Ca_2p + CO2 + H2O", ["gas-forming reactions", "limiting reactant", "stoichiometry"], { note: FAST });
add("Gas-forming", "baking_soda_acid", "Baking soda in acid", "HCO3_m + H_p -> CO2 + H2O", ["gas-forming reactions", "stoichiometry"], { note: "Always on: baking soda dissolves, the pH model makes dissolved CO₂, and the gas leaves when the water holds too much." });
add("Gas-forming", "sulfite_acid", "Sulfite in acid", "SO3_2m + 2 H_p -> SO2 + H2O", ["gas-forming reactions"], { hazard: "Makes sulfur dioxide, a toxic gas.", note: ALWAYS });
add("Gas-forming", "sulfide_acid", "Sulfide in acid", "HS_m + H_p -> H2S", ["gas-forming reactions"], { hazard: "Makes hydrogen sulfide, a deadly gas.", note: ALWAYS });
add("Gas-forming", "ammonium_base", "Ammonium salt with a base", "NH4_p + OH_m -> NH3_g + H2O", ["gas-forming reactions", "weak bases"], { hazard: "Releases ammonia, which burns eyes and lungs.", note: ALWAYS });
add("Gas-forming", "bleach_acid", "Bleach with acid", "ClO_m + Cl_m + 2 H_p -> Cl2 + H2O", ["redox", "lab safety"], { hazard: "Makes chlorine, a toxic gas. Never do this in a real lab.", note: FAST });

// ---------- Metals: acid, water, displacement ----------
const metalAcid = (id: string, name: string, eq: string, hazard = "Makes hydrogen, which burns. Keep flames away.") => add("Redox", id, name, eq, ["redox", "activity series", "stoichiometry", "gas laws"], { hazard, note: FAST });
metalAcid("Mg_acid", "Magnesium in acid", "Mg + 2 H_p -> Mg_2p + H2");
metalAcid("Zn_acid", "Zinc in acid", "Zn + 2 H_p -> Zn_2p + H2");
metalAcid("Fe_acid", "Iron in acid", "Fe + 2 H_p -> Fe_2p + H2");
metalAcid("Al_acid", "Aluminum in acid", "2 Al + 6 H_p -> 2 Al_3p + 3 H2");
metalAcid("Ca_water", "Calcium in water", "Ca + 2 H2O -> Ca_2p + 2 OH_m + H2");
metalAcid("Li_water", "Lithium in water", "2 Li + 2 H2O -> 2 Li_p + 2 OH_m + H2", "Alkali metals react violently with water. Demonstration by a trained teacher only.");
metalAcid("Na_water", "Sodium in water", "2 Na + 2 H2O -> 2 Na_p + 2 OH_m + H2", "Sodium can ignite and explode in water. Demonstration by a trained teacher only.");
metalAcid("K_water", "Potassium in water", "2 K + 2 H2O -> 2 K_p + 2 OH_m + H2", "Potassium catches fire in water. Demonstration by a trained teacher only.");
const displace = (id: string, name: string, eq: string) => add("Redox", id, name, eq, ["redox", "activity series", "single replacement"], { note: FAST });
displace("Zn_Cu", "Zinc in copper(II) solution", "Zn + Cu_2p -> Zn_2p + Cu");
displace("Fe_Cu", "Iron in copper(II) solution", "Fe + Cu_2p -> Fe_2p + Cu");
displace("Mg_Cu", "Magnesium in copper(II) solution", "Mg + Cu_2p -> Mg_2p + Cu");
displace("Al_Cu", "Aluminum in copper(II) solution", "2 Al + 3 Cu_2p -> 2 Al_3p + 3 Cu");
displace("Cu_Ag", "Copper in silver solution", "Cu + 2 Ag_p -> Cu_2p + 2 Ag");
displace("Zn_Ag", "Zinc in silver solution", "Zn + 2 Ag_p -> Zn_2p + 2 Ag");
displace("Mg_Zn", "Magnesium in zinc solution", "Mg + Zn_2p -> Mg_2p + Zn");
displace("Zn_Pb", "Zinc in lead(II) solution", "Zn + Pb_2p -> Zn_2p + Pb");
displace("Fe_Pb", "Iron in lead(II) solution", "Fe + Pb_2p -> Fe_2p + Pb");
displace("Zn_Ni", "Zinc in nickel(II) solution", "Zn + Ni_2p -> Zn_2p + Ni");
displace("Zn_Fe", "Zinc in iron(II) solution", "Zn + Fe_2p -> Zn_2p + Fe");
displace("Pb_Ag", "Lead in silver solution", "Pb + 2 Ag_p -> Pb_2p + 2 Ag");
add("Redox", "permanganate_iron", "Permanganate and iron(II)", "MnO4_m + 5 Fe_2p + 8 H_p -> Mn_2p + 5 Fe_3p + 4 H2O", ["redox titration", "stoichiometry"], { note: FAST });
add("Redox", "permanganate_oxalate", "Permanganate and oxalate", "2 MnO4_m + 5 C2O4_2m + 16 H_p -> 2 Mn_2p + 10 CO2 + 8 H2O", ["redox titration"], { hazard: "Oxalates are toxic if swallowed.", note: "No rate law. The real reaction is slow until it is warmed to about 60 °C." });
add("Redox", "permanganate_peroxide", "Permanganate and hydrogen peroxide", "2 MnO4_m + 5 H2O2 + 6 H_p -> 2 Mn_2p + 5 O2 + 8 H2O", ["redox titration", "gas laws"], { note: FAST });
add("Redox", "iodine_thiosulfate", "Iodine and thiosulfate", "I2_aq + 2 S2O3_2m -> 2 I_m + S4O6_2m", ["redox titration", "iodine clock"], { note: FAST });

// ---------- Burning (water ends as a liquid, as in tables of heats of combustion) ----------
const burn = (id: string, name: string, eq: string) => add("Combustion", id, name, eq, ["combustion", "enthalpy", "bond energy"], { ignite: true, hazard: "Fire. Keep fuel bottles closed and away from the flame.", note: "Complete combustion: no soot or carbon monoxide." });
burn("burn_H2", "Burning hydrogen", "2 H2 + O2 -> 2 H2O");
burn("burn_CH4", "Burning methane", "CH4 + 2 O2 -> CO2 + 2 H2O");
burn("burn_C3H8", "Burning propane", "C3H8 + 5 O2 -> 3 CO2 + 4 H2O");
burn("burn_C4H10", "Burning butane", "2 C4H10 + 13 O2 -> 8 CO2 + 10 H2O");
burn("burn_CH3OH", "Burning methanol", "2 CH3OH + 3 O2 -> 2 CO2 + 4 H2O");
burn("burn_C2H5OH", "Burning ethanol", "C2H5OH + 3 O2 -> 2 CO2 + 3 H2O");
burn("burn_C3H7OH", "Burning isopropanol", "2 C3H7OH + 9 O2 -> 6 CO2 + 8 H2O");
burn("burn_C8H18", "Burning octane", "2 C8H18 + 25 O2 -> 16 CO2 + 18 H2O");
burn("burn_benzoic", "Burning benzoic acid", "2 C6H5COOH + 15 O2 -> 14 CO2 + 6 H2O");
burn("burn_naphthalene", "Burning naphthalene", "C10H8 + 12 O2 -> 10 CO2 + 4 H2O");
burn("burn_glucose", "Burning glucose", "C6H12O6 + 6 O2 -> 6 CO2 + 6 H2O");
burn("burn_sucrose", "Burning sugar", "C12H22O11 + 12 O2 -> 12 CO2 + 11 H2O");
burn("burn_Mg", "Burning magnesium", "2 Mg + O2 -> 2 MgO");
burn("burn_Fe", "Burning iron wool", "4 Fe + 3 O2 -> 2 Fe2O3");
burn("burn_C", "Burning carbon", "C + O2 -> CO2");
burn("burn_S", "Burning sulfur", "S + O2 -> SO2");

// ---------- Breaking down ----------
add("Decomposition", "peroxide_iodide", "Hydrogen peroxide with iodide catalyst", "2 H2O2 ~> 2 H2O + O2", ["catalysts", "rate laws", "gas laws"], { k: 0.0115, Ea: 56, orders: [{ sp: "H2O2", order: 1 }, { sp: "I_m", order: 1 }], source: "k = 0.69 L/(mol min) for H₂O₂ + I⁻, Liebhafsky & Mohammad, J. Am. Chem. Soc. 55, 3977 (1933); Ea about 56 kJ/mol." });
add("Decomposition", "peroxide_MnO2", "Hydrogen peroxide with manganese dioxide", "2 H2O2 ~> 2 H2O + O2", ["catalysts", "limiting reactant", "gas laws"], { k: 1e-7, Ea: 75, orders: [{ sp: "H2O2", order: 1 }], catalyst: { sp: "MnO2", factor: 1e5 }, note: "Simplified: the strength of the catalyst is set so 1 g breaks down half the peroxide in about 35 seconds. Change it to match your own data." });
add("Decomposition", "hydrate_CuSO4", "Heating blue copper sulfate", "CuSO4_5H2O = CuSO4 + 5 H2O_g", ["hydrates", "empirical formulas", "percent composition"], { K: 7.9e-14, note: "All five waters leave together. Real crystals lose them in stages." });
add("Decomposition", "bake_NaHCO3", "Heating baking soda", "2 NaHCO3 = Na2CO3 + H2O_g + CO2", ["decomposition", "stoichiometry"], { K: 4.9e-7 });
add("Decomposition", "bake_CaCO3", "Heating chalk", "CaCO3 = CaO + CO2", ["decomposition", "equilibrium"], { K: 1.4e-23, hazard: "Needs a furnace above 800 °C." });

// ---------- Dissolving: hot and cold packs ----------
const dissolve = (id: string, name: string, eq: string) => add("Dissolving", id, name, eq, ["enthalpy of solution", "calorimetry"], { note: "Always on: soluble solids dissolve in water up to their measured solubility." });
dissolve("dissolve_NH4NO3", "Ammonium nitrate (cold pack)", "NH4NO3 -> NH4_p + NO3_m");
dissolve("dissolve_NH4Cl", "Ammonium chloride (gets cold)", "NH4Cl -> NH4_p + Cl_m");
dissolve("dissolve_KNO3", "Potassium nitrate (gets cold)", "KNO3 -> K_p + NO3_m");
dissolve("dissolve_CaCl2", "Calcium chloride (hot pack)", "CaCl2 -> Ca_2p + 2 Cl_m");
dissolve("dissolve_MgSO4", "Magnesium sulfate (hot pack)", "MgSO4 -> Mg_2p + SO4_2m");
dissolve("dissolve_NaOH", "Sodium hydroxide (gets hot)", "NaOH -> Na_p + OH_m");
add("Dissolving", "endothermic_solids", "Barium hydroxide and ammonium thiocyanate", "BaOH2_8H2O + 2 NH4SCN -> Ba_2p + 2 SCN_m + 2 NH3 + 10 H2O", ["enthalpy", "entropy", "spontaneous reactions"], { hazard: "Barium salts are toxic and ammonia gas is released. Use a fume hood.", note: FAST });

// ---------- Equilibrium ----------
add("Equilibrium", "FeSCN", "Iron(III) thiocyanate (blood red)", "Fe_3p + SCN_m = FeSCN_2p", ["Le Chatelier", "equilibrium constant", "Beer's law"], { K: 138, dH: -6.3, source: "K about 138 in 0.5 mol/L acid, the usual class value; it is larger in very dilute solution. The heat is small and is rounded." });
add("Equilibrium", "CoCl4", "Cobalt chloride (pink and blue)", "Co_2p + 4 Cl_m = CoCl4_2m", ["Le Chatelier", "endothermic equilibrium"], { K: 1.6e-3, dH: 50, hazard: "Cobalt salts are toxic.", note: "Simplified: K is set so the color changes near 5 mol/L chloride at 25 °C, as seen in class. The solutions are far too strong for a true constant." });
add("Equilibrium", "NO2_N2O4", "Brown NO₂ and colorless N₂O₄", "2 NO2 = N2O4", ["Le Chatelier", "gas equilibrium"], { K: 6.8, hazard: "Nitrogen dioxide is a toxic gas." });
add("Equilibrium", "haber", "Making ammonia (Haber process)", "N2 + 3 H2 = 2 NH3_g", ["Le Chatelier", "industrial chemistry"], { K: 6.0e5, note: "Assumes a perfect catalyst, so equilibrium is reached at once at any temperature." });
add("Equilibrium", "contact_SO3", "Making sulfur trioxide (contact process)", "2 SO2 + O2 = 2 SO3", ["Le Chatelier", "industrial chemistry"], { K: 6.7e24, hazard: "Sulfur oxides are toxic.", note: "Assumes a perfect catalyst, so equilibrium is reached at once at any temperature." });
add("Equilibrium", "chromate_dichromate", "Yellow chromate and orange dichromate", "2 CrO4_2m + 2 H_p = Cr2O7_2m + H2O", ["Le Chatelier", "common ion effect"], { K: 3.2e14, hazard: "Chromium(VI) is toxic and causes cancer. Many schools do not allow it." });
add("Equilibrium", "CuNH3", "Copper(II) and ammonia (deep blue)", "Cu_2p + 4 NH3 = CuNH34_2p", ["complex ions", "Le Chatelier"], { K: 1.1e13, note: "Only the four-ammonia complex is modeled." });
add("Equilibrium", "AgNH3", "Silver and ammonia", "Ag_p + 2 NH3 = AgNH32_p", ["complex ions", "solubility"], { K: 1.7e7 });
add("Equilibrium", "triiodide", "Iodine and iodide", "I2_aq + I_m = I3_m", ["complex ions", "solubility"], { K: 710 });
add("Equilibrium", "iodine_dissolving", "Iodine crystals in water", "I2 = I2_aq", ["solubility", "intermolecular forces"], { K: 1.3e-3 });

// ---------- Rates ----------
add("Kinetics", "thiosulfate_acid", "Disappearing cross (thiosulfate and acid)", "S2O3_2m + 2 H_p ~> S + SO2_aq + H2O", ["rate laws", "collision theory", "activation energy"], { k: 9e-4, Ea: 50, orders: [{ sp: "S2O3_2m", order: 1 }], hazard: "Makes a little sulfur dioxide. Work in a ventilated room.", note: "Simplified: first order in thiosulfate only. k is set so 0.14 mol/L thiosulfate hides the cross in about 25 seconds at 25 °C, a typical class result." });
add("Kinetics", "clock_persulfate", "Iodine clock, slow step (peroxydisulfate and iodide)", "S2O8_2m + 2 I_m ~> 2 SO4_2m + I2_aq", ["iodine clock", "rate laws", "activation energy"], { k: 3e-3, Ea: 53, orders: [{ sp: "S2O8_2m", order: 1 }, { sp: "I_m", order: 1 }], note: "Simplified: one k for all solutions. The real k rises when more salt is dissolved. Add starch, and turn on iodine and thiosulfate for the sudden color change." });
add("Kinetics", "clock_peroxide", "Iodine clock, slow step (peroxide and iodide)", "H2O2 + 2 I_m + 2 H_p ~> I2_aq + 2 H2O", ["iodine clock", "rate laws", "activation energy"], { k: 0.0115, Ea: 56, orders: [{ sp: "H2O2", order: 1 }, { sp: "I_m", order: 1 }], note: "Simplified: leaves out the extra acid term that matters above about 0.1 mol/L acid.", source: "k = 0.69 L/(mol min), Liebhafsky & Mohammad, J. Am. Chem. Soc. 55, 3977 (1933)." });
add("Kinetics", "crystal_violet", "Crystal violet fading in base", "CV_p + OH_m ~> CVOH", ["rate laws", "Beer's law", "pseudo-first-order"], { k: 0.2, Ea: 63, orders: [{ sp: "CV_p", order: 1 }, { sp: "OH_m", order: 1 }], source: "k about 0.2 L/(mol s) at 25 °C, the usual class value." });

export const REACTIONS: Record<string, ReactionInfo> = all;
