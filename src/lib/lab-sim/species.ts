import { parseFormula } from "./formula";
import type { Hazard, SpeciesInfo } from "./types";

// The built-in chemicals. Sources, unless a row names another:
// - dHf, S, molar heat capacity (here "Cp"), density, melting and boiling points: CRC Handbook of Chemistry and Physics
//   (97th ed.) and the NBS Tables of Chemical Thermodynamic Properties (Wagman et al., 1982). 25 °C, 1 atm.
// - lambda (limiting conductivity) and E0: CRC Handbook. Henry constants: R. Sander, Atmos. Chem. Phys. 15, 4399 (2015).
// - sol: g per 100 g of water, CRC Handbook. eps: values named in the row.
// A field that is not here is a value we were not sure of. Leave it out rather than guess.

type Row = Omit<Partial<SpeciesInfo>, "id" | "name" | "formula" | "phase" | "category" | "hazards" | "molarMass" | "charge" | "cp"> & { Cp?: number };
const all: Record<string, SpeciesInfo> = {};

function add(category: string, phase: SpeciesInfo["phase"], id: string, name: string, formula: string, hazards: Hazard[], row: Row = {}) {
  const f = parseFormula(formula);
  if (!f) throw new Error(`Bad formula ${formula}`);
  const { Cp, ...rest } = row;
  all[id] = { id, name, formula, phase, molarMass: f.molarMass, charge: f.charge, hazards, category, ...rest, ...(Cp !== undefined && { cp: Cp / f.molarMass }) };
}
const W = "#8FC1EE";
const ion = (id: string, name: string, formula: string, dHf: number | undefined, S: number | undefined, lambda?: number, row: Row = {}, hazards: Hazard[] = []) => add("Ions", "aq", id, name, formula, hazards, { dHf, S, lambda, ...row });
const salt = (id: string, name: string, formula: string, ions: [string, number][], hazards: Hazard[], row: Row = {}) => add("Salts", "s", id, name, formula, hazards, { ions: ions.map(([sp, n]) => ({ sp, n })), color: "#F4F6FA", ...row });
const insoluble = (id: string, name: string, formula: string, color: string, hazards: Hazard[], row: Row = {}) => add("Insoluble solids", "s", id, name, formula, hazards, { color, ...row });
const gas = (id: string, name: string, formula: string, hazards: Hazard[], row: Row = {}) => add("Gases", "g", id, name, formula, hazards, row);

// ---------- Water ----------
add("Water", "l", "H2O", "Water", "H2O", [], { dHf: -285.83, S: 69.91, Cp: 75.29, density: 0.997, mp: 0, bp: 100, dHvap: 40.65, dHfus: 6.01, color: W, as: { s: "H2O_s", g: "H2O_g", aq: "H2O" } });
add("Water", "s", "H2O_s", "Ice", "H2O", [], { dHf: -291.84, Cp: 37.7, density: 0.917, mp: 0, dHfus: 6.01, color: "#E3F1FF", as: { l: "H2O", g: "H2O_g" }, source: "dHf from water minus the heat of fusion" });
add("Water", "g", "H2O_g", "Water vapor", "H2O", [], { dHf: -241.82, S: 188.83, Cp: 33.58, bp: 100, as: { l: "H2O", s: "H2O_s" } });

// ---------- Ions ----------
ion("H_p", "Hydrogen ion", "H^+", 0, 0, 349.6);
ion("OH_m", "Hydroxide ion", "OH^-", -229.99, -10.75, 198);
ion("Li_p", "Lithium ion", "Li^+", -278.49, 13.4, 38.7);
ion("Na_p", "Sodium ion", "Na^+", -240.12, 59.0, 50.1);
ion("K_p", "Potassium ion", "K^+", -252.38, 102.5, 73.5);
ion("NH4_p", "Ammonium ion", "NH4^+", -132.51, 113.4, 73.5, { pKa: [9.245] });
ion("Mg_2p", "Magnesium ion", "Mg^2+", -466.85, -138.1, 106);
ion("Ca_2p", "Calcium ion", "Ca^2+", -542.83, -53.1, 119);
ion("Sr_2p", "Strontium ion", "Sr^2+", -545.8, -32.6, 118.8);
ion("Ba_2p", "Barium ion", "Ba^2+", -537.64, 9.6, 127.2, {}, ["toxic"]);
ion("Al_3p", "Aluminum ion", "Al^3+", -531, -321.7, 183);
ion("Mn_2p", "Manganese(II) ion", "Mn^2+", -220.75, -73.6, 107, { color: "#F9E9EC", tint: 3 });
ion("Fe_2p", "Iron(II) ion", "Fe^2+", -89.1, -137.7, 108, { color: "#B9D6B0", tint: 0.6 });
ion("Fe_3p", "Iron(III) ion", "Fe^3+", -48.5, -315.9, 204, { color: "#E9A23B", tint: 0.25, eps: [[447, 0]], source: "At 447 nm the absorptivity in dilute nitric acid is below 1 and is taken as 0." });
ion("Co_2p", "Cobalt(II) ion", "Co^2+", -58.2, -113, 110, { color: "#E8788E", tint: 0.25, eps: [[510, 4.8]] }, ["toxic"]);
ion("Ni_2p", "Nickel(II) ion", "Ni^2+", -54, -128.9, 99.2, { color: "#63C08A", tint: 0.4, eps: [[395, 5.1]] }, ["toxic"]);
ion("Cu_2p", "Copper(II) ion", "Cu^2+", 64.77, -99.6, 107.2, { color: "#3D9BE0", tint: 0.35, eps: [[810, 12]] }, ["environment"]);
ion("Zn_2p", "Zinc ion", "Zn^2+", -153.89, -112.1, 105.6, {}, ["environment"]);
ion("Ag_p", "Silver ion", "Ag^+", 105.58, 72.68, 61.9, {}, ["environment"]);
ion("Cd_2p", "Cadmium ion", "Cd^2+", -75.9, -73.2, 108, {}, ["toxic"]);
ion("Sn_2p", "Tin(II) ion", "Sn^2+", -8.8, -17, undefined);
ion("Pb_2p", "Lead(II) ion", "Pb^2+", -1.7, 10.5, 142, {}, ["toxic", "environment"]);
ion("F_m", "Fluoride ion", "F^-", -332.63, -13.8, 55.4, {}, ["toxic"]);
ion("Cl_m", "Chloride ion", "Cl^-", -167.16, 56.5, 76.35);
ion("Br_m", "Bromide ion", "Br^-", -121.55, 82.4, 78.1);
ion("I_m", "Iodide ion", "I^-", -55.19, 111.3, 76.8);
ion("I3_m", "Triiodide ion", "I3^-", -51.5, 239.3, undefined, { color: "#A4480F", tint: 0.001, eps: [[353, 25500]] });
ion("NO3_m", "Nitrate ion", "NO3^-", -207.36, 146.4, 71.46);
ion("NO2_m", "Nitrite ion", "NO2^-", -104.6, 123, 71.8, {}, ["toxic"]);
ion("SO4_2m", "Sulfate ion", "SO4^2-", -909.27, 20.1, 160);
ion("HSO4_m", "Hydrogen sulfate ion", "HSO4^-", -887.34, 131.8, 52, { pKa: [1.987] });
ion("SO3_2m", "Sulfite ion", "SO3^2-", -635.5, -29, 144);
ion("HSO3_m", "Hydrogen sulfite ion", "HSO3^-", -626.22, 139.7, 58, { pKa: [7.17] });
ion("S2O3_2m", "Thiosulfate ion", "S2O3^2-", -648.5, 67, 174.8);
ion("S2O8_2m", "Peroxydisulfate ion", "S2O8^2-", -1344.7, 244.3, 172, {}, ["oxidizer"]);
ion("S4O6_2m", "Tetrathionate ion", "S4O6^2-", -1224.2, 257.3);
ion("CO3_2m", "Carbonate ion", "CO3^2-", -677.14, -56.9, 138.6);
ion("HCO3_m", "Hydrogen carbonate ion", "HCO3^-", -691.99, 91.2, 44.5, { pKa: [10.329] });
ion("PO4_3m", "Phosphate ion", "PO4^3-", -1277.4, -220.5, 278);
ion("HPO4_2m", "Hydrogen phosphate ion", "HPO4^2-", -1292.14, -33.5, 114, { pKa: [12.35] });
ion("H2PO4_m", "Dihydrogen phosphate ion", "H2PO4^-", -1296.29, 90.4, 36, { pKa: [7.198] });
ion("CH3COO_m", "Acetate ion", "CH3COO^-", -486.01, 86.6, 40.9);
ion("HCOO_m", "Formate ion", "HCOO^-", -425.55, 92, 54.6);
ion("C6H5COO_m", "Benzoate ion", "C6H5COO^-", undefined, undefined, 32.4);
ion("C2O4_2m", "Oxalate ion", "C2O4^2-", -825.1, 45.6, 148.2, {}, ["toxic"]);
ion("HC2O4_m", "Hydrogen oxalate ion", "HC2O4^-", -818.4, 149.4, 40.2, { pKa: [4.27] });
ion("H2Cit_m", "Dihydrogen citrate ion", "C6H7O7^-", undefined, undefined, 30, { pKa: [4.761] });
ion("HCit_2m", "Hydrogen citrate ion", "C6H6O7^2-", undefined, undefined, undefined, { pKa: [6.396] });
ion("Cit_3m", "Citrate ion", "C6H5O7^3-", undefined, undefined, 210.6);
ion("HS_m", "Hydrogen sulfide ion", "HS^-", -17.6, 62.8, 65, {}, ["toxic"]);
ion("CN_m", "Cyanide ion", "CN^-", 150.6, 94.1, 78, {}, ["toxic"]);
ion("SCN_m", "Thiocyanate ion", "SCN^-", 76.44, 144.3, 66, { eps: [[447, 0]] });
ion("ClO_m", "Hypochlorite ion", "ClO^-", -107.1, 42, undefined, {}, ["oxidizer", "corrosive"]);
ion("ClO3_m", "Chlorate ion", "ClO3^-", -103.97, 162.3, 64.6, {}, ["oxidizer"]);
ion("ClO4_m", "Perchlorate ion", "ClO4^-", -129.33, 182, 67.3, {}, ["oxidizer"]);
ion("MnO4_m", "Permanganate ion", "MnO4^-", -541.4, 191.2, 61.3, { color: "#8E1A8E", tint: 0.0008, eps: [[525, 2350]] }, ["oxidizer", "environment"]);
ion("CrO4_2m", "Chromate ion", "CrO4^2-", -881.15, 50.21, 170, { color: "#F5D221", tint: 0.01, eps: [[372, 4830]] }, ["toxic", "health"]);
ion("Cr2O7_2m", "Dichromate ion", "Cr2O7^2-", -1490.3, 261.9, undefined, { color: "#F0801F", tint: 0.01 }, ["toxic", "health", "oxidizer"]);
ion("FeSCN_2p", "Iron(III) thiocyanate ion", "FeSCN^2+", undefined, undefined, undefined, { color: "#B3200F", tint: 0.0006, eps: [[447, 4700]] });
ion("CoCl4_2m", "Tetrachlorocobaltate(II) ion", "CoCl4^2-", undefined, undefined, undefined, { color: "#1F5FC8", tint: 0.004 }, ["toxic"]);
ion("CuNH34_2p", "Tetraamminecopper(II) ion", "Cu(NH3)4^2+", -348.5, 273.6, undefined, { color: "#2238B0", tint: 0.02 });
ion("AgNH32_p", "Diamminesilver(I) ion", "Ag(NH3)2^+", -111.29, 245.2);

// First step of metal-ion hydrolysis: why salts of these metals make acidic solutions
for (const [id, name, f] of [["FeOH_2p", "Iron(III) hydroxide ion", "FeOH^2+"], ["AlOH_2p", "Aluminum hydroxide ion", "AlOH^2+"], ["CuOH_p", "Copper(II) hydroxide ion", "CuOH^+"], ["ZnOH_p", "Zinc hydroxide ion", "ZnOH^+"], ["PbOH_p", "Lead(II) hydroxide ion", "PbOH^+"], ["FeOH_p", "Iron(II) hydroxide ion", "FeOH^+"], ["NiOH_p", "Nickel hydroxide ion", "NiOH^+"], ["CoOH_p", "Cobalt hydroxide ion", "CoOH^+"]])
  ion(id, name, f, undefined, undefined, undefined, id === "FeOH_2p" ? { color: "#E0851F", tint: 0.02, eps: [[447, 0]] } : {});

// ---------- Acids ----------
const strong = (a: [string, number][]) => a.map(([sp, n]) => ({ sp, n }));
add("Acids", "aq", "HCl", "Hydrochloric acid", "HCl", ["corrosive"], { ions: strong([["H_p", 1], ["Cl_m", 1]]), dHf: -167.16, as: { g: "HCl_g" } });
add("Acids", "aq", "HBr", "Hydrobromic acid", "HBr", ["corrosive"], { ions: strong([["H_p", 1], ["Br_m", 1]]), dHf: -121.55 });
add("Acids", "aq", "HI", "Hydroiodic acid", "HI", ["corrosive"], { ions: strong([["H_p", 1], ["I_m", 1]]), dHf: -55.19 });
add("Acids", "aq", "HNO3", "Nitric acid", "HNO3", ["corrosive", "oxidizer"], { ions: strong([["H_p", 1], ["NO3_m", 1]]), dHf: -207.36 });
add("Acids", "aq", "HClO4", "Perchloric acid", "HClO4", ["corrosive", "oxidizer"], { ions: strong([["H_p", 1], ["ClO4_m", 1]]), dHf: -129.33 });
add("Acids", "aq", "H2SO4", "Sulfuric acid", "H2SO4", ["corrosive"], { ions: strong([["H_p", 1], ["HSO4_m", 1]]), dHf: -887.34, pKa: [-3, 1.987] });
add("Acids", "aq", "CH3COOH", "Acetic acid", "CH3COOH", ["irritant"], { dHf: -485.76, S: 178.7, pKa: [4.756] });
add("Acids", "aq", "HCOOH", "Formic acid", "HCOOH", ["corrosive"], { dHf: -425.43, S: 163, pKa: [3.751] });
add("Acids", "aq", "HF", "Hydrofluoric acid", "HF", ["toxic", "corrosive"], { dHf: -320.08, S: 88.7, pKa: [3.17] });
add("Acids", "aq", "HNO2", "Nitrous acid", "HNO2", ["toxic", "oxidizer"], { dHf: -119.2, S: 135.6, pKa: [3.25] });
add("Acids", "aq", "HClO", "Hypochlorous acid", "HClO", ["oxidizer", "irritant"], { dHf: -120.9, S: 142, pKa: [7.54] });
add("Acids", "aq", "HCN", "Hydrocyanic acid", "HCN", ["toxic"], { dHf: 107.1, S: 124.7, pKa: [9.21] });
add("Acids", "aq", "H3PO4", "Phosphoric acid", "H3PO4", ["corrosive"], { dHf: -1288.34, S: 158.2, pKa: [2.148, 7.198, 12.35] });
add("Acids", "s", "H3Cit", "Citric acid", "C6H8O7", ["irritant"], { dHf: -1543.8, sol: 163, pKa: [3.128, 4.761, 6.396], as: { aq: "H3Cit_aq" }, color: "#FBFCFE", density: 1.665 });
add("Acids", "aq", "H3Cit_aq", "Citric acid (dissolved)", "C6H8O7", ["irritant"], { pKa: [3.128, 4.761, 6.396], as: { s: "H3Cit" } });
add("Acids", "s", "H2C2O4", "Oxalic acid", "H2C2O4", ["toxic"], { dHf: -829.9, sol: [[20, 9.5]], pKa: [1.25, 4.27], as: { aq: "H2C2O4_aq" }, color: "#FBFCFE" });
add("Acids", "aq", "H2C2O4_aq", "Oxalic acid (dissolved)", "H2C2O4", ["toxic"], { pKa: [1.25, 4.27], as: { s: "H2C2O4" } });
add("Acids", "s", "C6H5COOH", "Benzoic acid", "C6H5COOH", ["irritant"], { dHf: -385.2, S: 167.6, Cp: 146.8, density: 1.27, sol: 0.34, pKa: [4.204], as: { aq: "C6H5COOH_aq" }, color: "#FAFAFA", mp: 122.4 });
add("Acids", "aq", "C6H5COOH_aq", "Benzoic acid (dissolved)", "C6H5COOH", ["irritant"], { pKa: [4.204], as: { s: "C6H5COOH" } });
add("Acids", "aq", "H3BO3", "Boric acid", "H3BO3", ["health"], { pKa: [9.237] });
add("Ions", "aq", "BOH4_m", "Borate ion", "B(OH)4^-", []);
add("Acids", "aq", "CO2_aq", "Carbon dioxide (dissolved)", "CO2", [], { dHf: -413.8, S: 117.6, pKa: [6.351, 10.329], as: { g: "CO2" } });
add("Acids", "aq", "SO2_aq", "Sulfur dioxide (dissolved)", "SO2", ["toxic"], { dHf: -322.98, S: 161.9, pKa: [1.857, 7.172], as: { g: "SO2" } });
add("Acids", "aq", "H2S_aq", "Hydrogen sulfide (dissolved)", "H2S", ["toxic"], { dHf: -39.7, S: 121, pKa: [7.05], as: { g: "H2S" } });

// ---------- Bases ----------
const base = (id: string, name: string, formula: string, ions: [string, number][], hazards: Hazard[], row: Row = {}) => add("Bases", "s", id, name, formula, hazards, { ions: strong(ions), color: "#F7F8FB", ...row });
base("NaOH", "Sodium hydroxide", "NaOH", [["Na_p", 1], ["OH_m", 1]], ["corrosive"], { dHf: -425.61, S: 64.46, Cp: 59.54, density: 2.13, sol: 100, mp: 323 });
base("KOH", "Potassium hydroxide", "KOH", [["K_p", 1], ["OH_m", 1]], ["corrosive"], { dHf: -424.76, S: 78.9, Cp: 64.9, density: 2.044, sol: 121, mp: 406 });
base("LiOH", "Lithium hydroxide", "LiOH", [["Li_p", 1], ["OH_m", 1]], ["corrosive"], { dHf: -484.93, S: 42.8, Cp: 49.66, sol: 12.5 });
base("BaOH2", "Barium hydroxide", "Ba(OH)2", [["Ba_2p", 1], ["OH_m", 2]], ["toxic", "corrosive"], { dHf: -944.7, sol: 4.91 });
base("BaOH2_8H2O", "Barium hydroxide octahydrate", "Ba(OH)2·8H2O", [["Ba_2p", 1], ["OH_m", 2], ["H2O", 8]], ["toxic", "corrosive"], { dHf: -3342.2, S: 427 });
base("CaOH2", "Calcium hydroxide", "Ca(OH)2", [["Ca_2p", 1], ["OH_m", 2]], ["corrosive"], { dHf: -986.09, S: 83.39, Cp: 87.49, density: 2.2 });
base("MgOH2", "Magnesium hydroxide", "Mg(OH)2", [["Mg_2p", 1], ["OH_m", 2]], [], { dHf: -924.54, S: 63.18, Cp: 77.03, density: 2.37 });
add("Bases", "aq", "NH3", "Ammonia (in water)", "NH3", ["corrosive", "irritant", "environment"], { dHf: -80.29, S: 111.3, as: { g: "NH3_g" } });
salt("NaHCO3", "Sodium hydrogen carbonate (baking soda)", "NaHCO3", [["Na_p", 1], ["HCO3_m", 1]], [], { dHf: -950.81, S: 101.7, Cp: 87.61, density: 2.2, sol: 10.3 });
salt("Na2CO3", "Sodium carbonate", "Na2CO3", [["Na_p", 2], ["CO3_2m", 1]], ["irritant"], { dHf: -1130.68, S: 134.98, Cp: 112.3, density: 2.54, sol: 30.7 });
salt("K2CO3", "Potassium carbonate", "K2CO3", [["K_p", 2], ["CO3_2m", 1]], ["irritant"], { dHf: -1151.02, S: 155.5, Cp: 114.4, density: 2.29, sol: 111 });

// ---------- Soluble salts ----------
salt("NaCl", "Sodium chloride", "NaCl", [["Na_p", 1], ["Cl_m", 1]], [], { dHf: -411.15, S: 72.13, Cp: 50.5, density: 2.165, mp: 801, sol: [[0, 35.65], [20, 35.89], [40, 36.37], [60, 37.04], [80, 37.93], [100, 38.99]] });
salt("KCl", "Potassium chloride", "KCl", [["K_p", 1], ["Cl_m", 1]], [], { dHf: -436.75, S: 82.59, Cp: 51.3, density: 1.984, mp: 771, sol: [[0, 28], [20, 34.2], [40, 40.1], [60, 45.8], [80, 51.3], [100, 56.3]] });
salt("LiCl", "Lithium chloride", "LiCl", [["Li_p", 1], ["Cl_m", 1]], ["irritant"], { dHf: -408.61, S: 59.33, Cp: 47.99, density: 2.07, sol: 84.5 });
salt("CaCl2", "Calcium chloride", "CaCl2", [["Ca_2p", 1], ["Cl_m", 2]], ["irritant"], { dHf: -795.8, S: 104.6, Cp: 72.59, density: 2.15, sol: [[0, 59.5], [10, 64.7], [20, 74.5], [30, 100], [40, 128], [60, 137], [80, 147], [100, 159]] });
salt("MgCl2", "Magnesium chloride", "MgCl2", [["Mg_2p", 1], ["Cl_m", 2]], [], { dHf: -641.32, S: 89.62, Cp: 71.38, density: 2.325, sol: 56 });
salt("BaCl2", "Barium chloride", "BaCl2", [["Ba_2p", 1], ["Cl_m", 2]], ["toxic"], { dHf: -858.6, S: 123.68, Cp: 75.14, density: 3.9, sol: 37 });
salt("SrCl2", "Strontium chloride", "SrCl2", [["Sr_2p", 1], ["Cl_m", 2]], ["irritant"], { dHf: -828.9, S: 114.85, Cp: 75.6, density: 3.05, sol: 54.7 });
salt("AlCl3", "Aluminum chloride", "AlCl3", [["Al_3p", 1], ["Cl_m", 3]], ["corrosive"], { dHf: -704.2, S: 110.67, Cp: 91.84, density: 2.48, sol: 45.1 });
salt("FeCl3", "Iron(III) chloride", "FeCl3", [["Fe_3p", 1], ["Cl_m", 3]], ["corrosive"], { dHf: -399.49, S: 142.3, Cp: 96.65, density: 2.9, sol: 91.2, color: "#4C5B2E" });
salt("FeCl2", "Iron(II) chloride", "FeCl2", [["Fe_2p", 1], ["Cl_m", 2]], ["corrosive"], { dHf: -341.79, S: 117.95, Cp: 76.65, density: 3.16, sol: 65, color: "#CFE0C4" });
salt("CuCl2", "Copper(II) chloride", "CuCl2", [["Cu_2p", 1], ["Cl_m", 2]], ["toxic", "environment"], { dHf: -220.1, S: 108.07, Cp: 71.88, density: 3.4, sol: 75.7, color: "#7A5A2B" });
salt("ZnCl2", "Zinc chloride", "ZnCl2", [["Zn_2p", 1], ["Cl_m", 2]], ["corrosive", "environment"], { dHf: -415.05, S: 111.46, Cp: 71.34, density: 2.907, sol: 408 });
salt("CoCl2", "Cobalt(II) chloride", "CoCl2", [["Co_2p", 1], ["Cl_m", 2]], ["toxic", "health", "environment"], { dHf: -312.5, S: 109.16, Cp: 78.49, density: 3.36, sol: 56.2, color: "#7FA9E0" });
salt("CoCl2_6H2O", "Cobalt(II) chloride hexahydrate", "CoCl2·6H2O", [["Co_2p", 1], ["Cl_m", 2], ["H2O", 6]], ["toxic", "health", "environment"], { dHf: -2115.4, S: 343, density: 1.924, color: "#C22F62" });
salt("NH4Cl", "Ammonium chloride", "NH4Cl", [["NH4_p", 1], ["Cl_m", 1]], ["irritant"], { dHf: -314.43, S: 94.6, Cp: 84.1, density: 1.519, sol: [[0, 29.4], [20, 37.2], [40, 45.8], [60, 55.2], [80, 65.6], [100, 77.3]] });
salt("NaBr", "Sodium bromide", "NaBr", [["Na_p", 1], ["Br_m", 1]], [], { dHf: -361.06, S: 86.82, Cp: 51.38, density: 3.2, sol: 94.6 });
salt("KBr", "Potassium bromide", "KBr", [["K_p", 1], ["Br_m", 1]], ["irritant"], { dHf: -393.8, S: 95.9, Cp: 52.3, density: 2.74, sol: 67.8 });
salt("NaI", "Sodium iodide", "NaI", [["Na_p", 1], ["I_m", 1]], ["irritant", "environment"], { dHf: -287.78, S: 98.53, Cp: 52.09, density: 3.67, sol: 184 });
salt("KI", "Potassium iodide", "KI", [["K_p", 1], ["I_m", 1]], ["irritant"], { dHf: -327.9, S: 106.32, Cp: 52.93, density: 3.12, sol: 148 });
salt("NaF", "Sodium fluoride", "NaF", [["Na_p", 1], ["F_m", 1]], ["toxic"], { dHf: -573.65, S: 51.46, Cp: 46.86, density: 2.78, sol: 4.13 });
salt("NaNO3", "Sodium nitrate", "NaNO3", [["Na_p", 1], ["NO3_m", 1]], ["oxidizer", "irritant"], { dHf: -467.85, S: 116.52, Cp: 92.88, density: 2.26, mp: 306.5, sol: [[0, 73], [20, 87.6], [40, 102], [60, 122], [80, 148], [100, 180]] });
salt("KNO3", "Potassium nitrate", "KNO3", [["K_p", 1], ["NO3_m", 1]], ["oxidizer"], { dHf: -494.63, S: 133.05, Cp: 96.4, density: 2.105, mp: 334, sol: [[0, 13.3], [10, 20.9], [20, 31.6], [30, 45.8], [40, 63.9], [50, 85.5], [60, 110], [70, 138], [80, 169], [90, 202], [100, 246]] });
salt("NH4NO3", "Ammonium nitrate", "NH4NO3", [["NH4_p", 1], ["NO3_m", 1]], ["oxidizer", "explosive"], { dHf: -365.56, S: 151.08, Cp: 139.3, density: 1.72, mp: 169.7, sol: [[0, 118], [10, 150], [20, 192], [30, 242], [40, 297], [60, 421]] });
salt("AgNO3", "Silver nitrate", "AgNO3", [["Ag_p", 1], ["NO3_m", 1]], ["corrosive", "oxidizer", "environment"], { dHf: -124.39, S: 140.92, Cp: 93.05, density: 4.35, sol: 234 });
salt("CaNO32", "Calcium nitrate", "Ca(NO3)2", [["Ca_2p", 1], ["NO3_m", 2]], ["oxidizer", "irritant"], { dHf: -938.39, S: 193.3, Cp: 149.37, density: 2.5, sol: 144 });
salt("BaNO32", "Barium nitrate", "Ba(NO3)2", [["Ba_2p", 1], ["NO3_m", 2]], ["toxic", "oxidizer"], { dHf: -992.07, S: 213.8, Cp: 151.38, density: 3.24, sol: 10.3 });
salt("PbNO32", "Lead(II) nitrate", "Pb(NO3)2", [["Pb_2p", 1], ["NO3_m", 2]], ["toxic", "health", "environment", "oxidizer"], { dHf: -451.9, density: 4.53, sol: 59.7 });
salt("CuNO32", "Copper(II) nitrate", "Cu(NO3)2", [["Cu_2p", 1], ["NO3_m", 2]], ["oxidizer", "irritant", "environment"], { dHf: -302.9, sol: 145, color: "#3E8FD8" });
salt("ZnNO32", "Zinc nitrate", "Zn(NO3)2", [["Zn_2p", 1], ["NO3_m", 2]], ["oxidizer", "irritant", "environment"], { dHf: -483.7, sol: 120 });
salt("MgNO32", "Magnesium nitrate", "Mg(NO3)2", [["Mg_2p", 1], ["NO3_m", 2]], ["oxidizer"], { dHf: -790.65, S: 164, Cp: 141.92, sol: 71.2 });
salt("FeNO33", "Iron(III) nitrate", "Fe(NO3)3", [["Fe_3p", 1], ["NO3_m", 3]], ["oxidizer", "irritant"], { sol: 82.5, color: "#D9CBE8" });
salt("Na2SO4", "Sodium sulfate", "Na2SO4", [["Na_p", 2], ["SO4_2m", 1]], [], { dHf: -1387.08, S: 149.58, Cp: 128.2, density: 2.7, sol: 28.1 });
salt("K2SO4", "Potassium sulfate", "K2SO4", [["K_p", 2], ["SO4_2m", 1]], [], { dHf: -1437.79, S: 175.56, Cp: 131.46, density: 2.66, sol: 12 });
salt("MgSO4", "Magnesium sulfate", "MgSO4", [["Mg_2p", 1], ["SO4_2m", 1]], [], { dHf: -1284.9, S: 91.6, Cp: 96.48, density: 2.66, sol: 35.7 });
salt("MgSO4_7H2O", "Magnesium sulfate heptahydrate (Epsom salt)", "MgSO4·7H2O", [["Mg_2p", 1], ["SO4_2m", 1], ["H2O", 7]], [], { dHf: -3388.71, S: 372, density: 1.67 });
salt("CuSO4", "Copper(II) sulfate (anhydrous)", "CuSO4", [["Cu_2p", 1], ["SO4_2m", 1]], ["irritant", "environment"], { dHf: -771.36, S: 109, Cp: 100, density: 3.6, sol: 22, color: "#E8EDF0" });
salt("CuSO4_5H2O", "Copper(II) sulfate pentahydrate", "CuSO4·5H2O", [["Cu_2p", 1], ["SO4_2m", 1], ["H2O", 5]], ["irritant", "environment"], { dHf: -2279.65, S: 300.4, Cp: 280, density: 2.286, color: "#1F78D0" });
salt("ZnSO4", "Zinc sulfate", "ZnSO4", [["Zn_2p", 1], ["SO4_2m", 1]], ["irritant", "environment"], { dHf: -982.8, S: 110.5, density: 3.8, sol: 57.7 });
salt("FeSO4", "Iron(II) sulfate", "FeSO4", [["Fe_2p", 1], ["SO4_2m", 1]], ["irritant"], { dHf: -928.4, S: 107.5, Cp: 100.58, density: 3.65, sol: 29.5, color: "#CFE3CF" });
salt("NiSO4", "Nickel(II) sulfate", "NiSO4", [["Ni_2p", 1], ["SO4_2m", 1]], ["toxic", "health", "environment"], { dHf: -872.91, S: 92, density: 4.01, sol: 40.4, color: "#CFE08A" });
salt("AlSO43", "Aluminum sulfate", "Al2(SO4)3", [["Al_3p", 2], ["SO4_2m", 3]], ["irritant"], { dHf: -3440.84, S: 239.3, Cp: 259.41, sol: 38.5 });
salt("NaHSO4", "Sodium hydrogen sulfate", "NaHSO4", [["Na_p", 1], ["HSO4_m", 1]], ["corrosive"], { dHf: -1125.5, S: 113, density: 2.43, sol: 28.5 });
salt("CH3COONa", "Sodium acetate", "CH3COONa", [["Na_p", 1], ["CH3COO_m", 1]], [], { dHf: -708.81, S: 123, Cp: 79.9, density: 1.528, sol: 50.4 });
salt("CH3COOK", "Potassium acetate", "CH3COOK", [["K_p", 1], ["CH3COO_m", 1]], [], { dHf: -723, sol: 269 });
salt("Na2S2O3", "Sodium thiosulfate", "Na2S2O3", [["Na_p", 2], ["S2O3_2m", 1]], [], { dHf: -1123, S: 155, density: 1.69, sol: 76.4 });
salt("K2S2O8", "Potassium peroxydisulfate", "K2S2O8", [["K_p", 2], ["S2O8_2m", 1]], ["oxidizer", "irritant"], { sol: 4.7 });
salt("NaNO2", "Sodium nitrite", "NaNO2", [["Na_p", 1], ["NO2_m", 1]], ["toxic", "oxidizer"], { dHf: -358.65, S: 103.8, density: 2.17, sol: 84.8 });
salt("Na2SO3", "Sodium sulfite", "Na2SO3", [["Na_p", 2], ["SO3_2m", 1]], ["irritant"], { dHf: -1100.8, S: 145.94, Cp: 120.25, sol: 30.7 });
salt("Na3PO4", "Sodium phosphate", "Na3PO4", [["Na_p", 3], ["PO4_3m", 1]], ["corrosive"], { dHf: -1917.4, S: 173.8, Cp: 153.47, density: 2.54, sol: 14.4 });
salt("Na2HPO4", "Disodium hydrogen phosphate", "Na2HPO4", [["Na_p", 2], ["HPO4_2m", 1]], [], { dHf: -1748.1, S: 150.5, Cp: 135.3, sol: 11.8 });
salt("NaH2PO4", "Sodium dihydrogen phosphate", "NaH2PO4", [["Na_p", 1], ["H2PO4_m", 1]], [], { dHf: -1536.8, S: 127.49, Cp: 116.86, sol: 94.9 });
salt("KH2PO4", "Potassium dihydrogen phosphate", "KH2PO4", [["K_p", 1], ["H2PO4_m", 1]], [], { dHf: -1568.33, S: 134.85, Cp: 116.57, density: 2.34, sol: 25 });
salt("Na2C2O4", "Sodium oxalate", "Na2C2O4", [["Na_p", 2], ["C2O4_2m", 1]], ["toxic"], { dHf: -1318, density: 2.34, sol: 3.61 });
salt("Na3Cit", "Sodium citrate", "Na3C6H5O7", [["Na_p", 3], ["Cit_3m", 1]], [], { sol: 42.5 });
salt("KSCN", "Potassium thiocyanate", "KSCN", [["K_p", 1], ["SCN_m", 1]], ["irritant"], { dHf: -200.16, S: 124.26, Cp: 88.53, density: 1.88, sol: 238 });
salt("NH4SCN", "Ammonium thiocyanate", "NH4SCN", [["NH4_p", 1], ["SCN_m", 1]], ["irritant"], { dHf: -78.7, density: 1.3, sol: 181 });
salt("KMnO4", "Potassium permanganate", "KMnO4", [["K_p", 1], ["MnO4_m", 1]], ["oxidizer", "irritant", "environment"], { dHf: -837.2, S: 171.71, Cp: 117.57, density: 2.7, sol: 7.6, color: "#4B1048" });
salt("K2CrO4", "Potassium chromate", "K2CrO4", [["K_p", 2], ["CrO4_2m", 1]], ["toxic", "health", "environment"], { dHf: -1403.7, S: 200.12, Cp: 145.98, density: 2.73, sol: 65, color: "#F2C81E" });
salt("K2Cr2O7", "Potassium dichromate", "K2Cr2O7", [["K_p", 2], ["Cr2O7_2m", 1]], ["toxic", "health", "oxidizer", "environment"], { dHf: -2061.5, S: 291.2, Cp: 219.24, density: 2.68, sol: [[0, 4.7], [20, 12.3], [40, 26.3], [60, 45.6], [80, 73]], color: "#E0591B" });
salt("KClO3", "Potassium chlorate", "KClO3", [["K_p", 1], ["ClO3_m", 1]], ["oxidizer", "toxic", "explosive"], { dHf: -397.73, S: 143.1, Cp: 100.25, density: 2.34, mp: 357, sol: [[0, 3.3], [20, 7.3], [40, 13.9], [60, 23.8], [80, 37.5], [100, 56.3]] });
salt("NaClO", "Sodium hypochlorite (bleach)", "NaClO", [["Na_p", 1], ["ClO_m", 1]], ["oxidizer", "corrosive", "environment"], { dHf: -347.3, sol: 79.9 });
salt("NaCN", "Sodium cyanide", "NaCN", [["Na_p", 1], ["CN_m", 1]], ["toxic", "environment"], { dHf: -87.49, S: 115.6, Cp: 70.37, density: 1.6, sol: 58.2 });
salt("Na2S", "Sodium sulfide", "Na2S", [["Na_p", 2], ["HS_m", 1], ["OH_m", 1], ["H2O", -1]], ["toxic", "corrosive"], { dHf: -364.8, S: 83.7, density: 1.856, sol: 20.6, source: "In water S²⁻ takes a proton from water almost completely, so it is entered as HS⁻ and OH⁻." });

// ---------- Solids that barely dissolve ----------
insoluble("AgCl", "Silver chloride", "AgCl", "#F1F2F4", ["environment"], { dHf: -127.07, S: 96.2, Cp: 50.79, density: 5.56 });
insoluble("AgBr", "Silver bromide", "AgBr", "#F2EBC2", ["environment"], { dHf: -100.37, S: 107.1, Cp: 52.38, density: 6.47 });
insoluble("AgI", "Silver iodide", "AgI", "#F0E07A", ["environment"], { dHf: -61.84, S: 115.5, Cp: 56.82, density: 5.68 });
insoluble("Ag2CrO4", "Silver chromate", "Ag2CrO4", "#8C2A1B", ["toxic", "health"], { dHf: -731.74, S: 217.6, Cp: 142.26, density: 5.63 });
insoluble("PbI2", "Lead(II) iodide", "PbI2", "#F2C200", ["toxic", "health", "environment"], { dHf: -175.48, S: 174.85, Cp: 77.36, density: 6.16 });
insoluble("PbCl2", "Lead(II) chloride", "PbCl2", "#F4F5F7", ["toxic", "health", "environment"], { dHf: -359.41, S: 136, Cp: 76.99, density: 5.98 });
insoluble("PbSO4", "Lead(II) sulfate", "PbSO4", "#F4F5F7", ["toxic", "health", "environment"], { dHf: -919.94, S: 148.57, Cp: 103.21, density: 6.29 });
insoluble("PbCrO4", "Lead(II) chromate", "PbCrO4", "#F0B010", ["toxic", "health"], { density: 6.12 });
insoluble("BaSO4", "Barium sulfate", "BaSO4", "#F6F7F9", [], { dHf: -1473.2, S: 132.2, Cp: 101.75, density: 4.49 });
insoluble("BaCO3", "Barium carbonate", "BaCO3", "#F6F7F9", ["toxic"], { dHf: -1216.3, S: 112.1, Cp: 85.35, density: 4.43 });
insoluble("CaCO3", "Calcium carbonate (chalk, marble)", "CaCO3", "#F2F0EA", [], { dHf: -1206.92, S: 92.9, Cp: 81.88, density: 2.71 });
insoluble("CaSO4", "Calcium sulfate", "CaSO4", "#F4F4F2", [], { dHf: -1434.11, S: 106.69, Cp: 99.66, density: 2.96 });
insoluble("CaF2", "Calcium fluoride", "CaF2", "#F4F6F8", [], { dHf: -1219.6, S: 68.87, Cp: 67.03, density: 3.18 });
insoluble("CaO", "Calcium oxide (quicklime)", "CaO", "#F3F2EE", ["corrosive"], { dHf: -635.09, S: 39.75, Cp: 42.8, density: 3.34 });
insoluble("MgO", "Magnesium oxide", "MgO", "#F6F6F6", [], { dHf: -601.7, S: 26.94, Cp: 37.15, density: 3.6 });
insoluble("CuOH2", "Copper(II) hydroxide", "Cu(OH)2", "#58A8D8", ["irritant", "environment"], { dHf: -449.8, density: 3.37 });
insoluble("CuO", "Copper(II) oxide", "CuO", "#26262A", ["irritant", "environment"], { dHf: -157.3, S: 42.63, Cp: 42.3, density: 6.31 });
insoluble("CuCO3", "Copper(II) carbonate", "CuCO3", "#5FB59A", ["irritant", "environment"], { dHf: -595, S: 88 });
insoluble("FeOH3", "Iron(III) hydroxide", "Fe(OH)3", "#A6521B", [], { dHf: -823, S: 106.7, Cp: 101.67, density: 3.12 });
insoluble("FeOH2", "Iron(II) hydroxide", "Fe(OH)2", "#7FA58A", [], { dHf: -569, S: 88, density: 3.4 });
insoluble("Fe2O3", "Iron(III) oxide (rust)", "Fe2O3", "#8E3A1E", [], { dHf: -824.2, S: 87.4, Cp: 103.85, density: 5.25 });
insoluble("ZnOH2", "Zinc hydroxide", "Zn(OH)2", "#F4F5F7", ["irritant", "environment"], { dHf: -641.91, S: 81.2, density: 3.05 });
insoluble("ZnO", "Zinc oxide", "ZnO", "#F6F6F4", ["environment"], { dHf: -348.28, S: 43.64, Cp: 40.25, density: 5.6 });
insoluble("AlOH3", "Aluminum hydroxide", "Al(OH)3", "#F2F4F6", [], { dHf: -1277, density: 2.42 });
insoluble("Al2O3", "Aluminum oxide", "Al2O3", "#F4F4F4", [], { dHf: -1675.7, S: 50.92, Cp: 79.04, density: 3.99 });
insoluble("NiOH2", "Nickel(II) hydroxide", "Ni(OH)2", "#8FCB9B", ["toxic", "health"], { dHf: -529.7, S: 88, density: 4.1 });
insoluble("CoOH2", "Cobalt(II) hydroxide", "Co(OH)2", "#D98BA6", ["toxic", "health"], { dHf: -539.7, S: 79, density: 3.6 });
insoluble("MnO2", "Manganese dioxide", "MnO2", "#2B2A2C", ["oxidizer", "irritant"], { dHf: -520.03, S: 53.05, Cp: 54.14, density: 5.08 });
insoluble("SiO2", "Sand (silicon dioxide)", "SiO2", "#D9C7A0", [], { dHf: -910.94, S: 41.84, Cp: 44.43, density: 2.65 });
insoluble("S", "Sulfur", "S", "#F1D83A", ["flammable", "irritant"], { dHf: 0, S: 31.8, Cp: 22.64, density: 2.07, mp: 115.2 });
insoluble("C", "Carbon (graphite)", "C", "#34363B", [], { dHf: 0, S: 5.74, Cp: 8.53, density: 2.2 });
add("Halogens", "s", "I2", "Iodine", "I2", ["irritant", "environment"], { dHf: 0, S: 116.13, Cp: 54.44, density: 4.93, mp: 113.7, color: "#3E2A4A", sol: 0.033, as: { aq: "I2_aq" } });
add("Halogens", "aq", "I2_aq", "Iodine (dissolved)", "I2", ["irritant"], { dHf: 22.6, S: 137.2, color: "#B06A1C", tint: 0.002, as: { s: "I2" } });
add("Halogens", "l", "Br2", "Bromine", "Br2", ["toxic", "corrosive", "environment"], { dHf: 0, S: 152.23, Cp: 75.69, density: 3.1, bp: 58.8, dHvap: 29.96, color: "#7A1F0E" });

// ---------- Metals ----------
const metal = (id: string, name: string, color: string, S: number | undefined, Cp: number, density: number, mp: number, el?: [string, number, number], hazards: Hazard[] = []) =>
  add("Metals", "s", id, name, id, hazards, { dHf: 0, S, Cp, density, mp, color, ...(el && { electrode: { ion: el[0], n: el[1], E0: el[2] } }) });
metal("Li", "Lithium", "#C9CDD6", 29.12, 24.77, 0.534, 180.5, ["Li_p", 1, -3.0401], ["flammable", "corrosive"]);
metal("Na", "Sodium", "#D6D9DF", 51.21, 28.24, 0.968, 97.8, ["Na_p", 1, -2.71], ["flammable", "corrosive"]);
metal("K", "Potassium", "#CFD3DB", 64.18, 29.58, 0.89, 63.5, ["K_p", 1, -2.931], ["flammable", "corrosive"]);
metal("Ca", "Calcium", "#C7CBD2", 41.42, 25.31, 1.54, 842, ["Ca_2p", 2, -2.868], ["flammable"]);
metal("Mg", "Magnesium", "#C3C9D2", 32.68, 24.89, 1.74, 650, ["Mg_2p", 2, -2.372], ["flammable"]);
metal("Al", "Aluminum", "#CDD3DC", 28.33, 24.35, 2.7, 660.3, ["Al_3p", 3, -1.662]);
metal("Zn", "Zinc", "#A9B3C2", 41.63, 25.4, 7.14, 419.5, ["Zn_2p", 2, -0.7618]);
metal("Fe", "Iron", "#8D929B", 27.28, 25.1, 7.87, 1538, ["Fe_2p", 2, -0.447]);
metal("Cd", "Cadmium", "#B7BEC9", 51.76, 25.98, 8.69, 321.1, ["Cd_2p", 2, -0.403], ["toxic", "health"]);
metal("Co", "Cobalt", "#9BA2AE", 30.04, 24.81, 8.86, 1495, ["Co_2p", 2, -0.28], ["health"]);
metal("Ni", "Nickel", "#B5B8B0", 29.87, 26.07, 8.9, 1455, ["Ni_2p", 2, -0.257], ["health"]);
metal("Sn", "Tin", "#CBD0D8", 51.55, 26.99, 7.265, 231.9, ["Sn_2p", 2, -0.1375]);
metal("Pb", "Lead", "#6E7684", 64.81, 26.44, 11.3, 327.5, ["Pb_2p", 2, -0.1262], ["toxic", "health", "environment"]);
metal("Cu", "Copper", "#C6703A", 33.15, 24.44, 8.96, 1084.6, ["Cu_2p", 2, 0.3419]);
metal("Ag", "Silver", "#D5DAE1", 42.55, 25.35, 10.5, 961.8, ["Ag_p", 1, 0.7996]);
metal("Au", "Gold", "#E2B33C", 47.4, 25.42, 19.3, 1064.2);

// ---------- Gases ----------
gas("H2", "Hydrogen", "H2", ["flammable", "gas-pressure"], { dHf: 0, S: 130.68, Cp: 28.82, bp: -252.9 });
gas("O2", "Oxygen", "O2", ["oxidizer", "gas-pressure"], { dHf: 0, S: 205.14, Cp: 29.36, bp: -183 });
gas("N2", "Nitrogen", "N2", ["gas-pressure"], { dHf: 0, S: 191.61, Cp: 29.12, bp: -195.8 });
gas("He", "Helium", "He", ["gas-pressure"], { dHf: 0, S: 126.15, Cp: 20.79, bp: -268.9 });
gas("Ar", "Argon", "Ar", ["gas-pressure"], { dHf: 0, S: 154.84, Cp: 20.79, bp: -185.8 });
gas("CO2", "Carbon dioxide", "CO2", ["gas-pressure"], { dHf: -393.51, S: 213.74, Cp: 37.11, bp: -78.5, as: { aq: "CO2_aq" }, henry: { aq: "CO2_aq", kH: 0.034, tK: 2400 } });
gas("CO", "Carbon monoxide", "CO", ["toxic", "flammable"], { dHf: -110.53, S: 197.67, Cp: 29.14, bp: -191.5 });
gas("Cl2", "Chlorine", "Cl2", ["toxic", "oxidizer", "corrosive", "environment"], { dHf: 0, S: 223.07, Cp: 33.91, bp: -34, color: "#C6D96A" });
gas("HCl_g", "Hydrogen chloride", "HCl", ["toxic", "corrosive"], { dHf: -92.31, S: 186.91, Cp: 29.12, bp: -85, as: { aq: "HCl" } });
gas("NH3_g", "Ammonia (gas)", "NH3", ["toxic", "corrosive", "environment"], { dHf: -46.11, S: 192.45, Cp: 35.06, bp: -33.3, as: { aq: "NH3" }, henry: { aq: "NH3", kH: 59, tK: 4200 } });
gas("SO2", "Sulfur dioxide", "SO2", ["toxic", "corrosive"], { dHf: -296.83, S: 248.22, Cp: 39.87, bp: -10, as: { aq: "SO2_aq" }, henry: { aq: "SO2_aq", kH: 1.3, tK: 2900 } });
gas("SO3", "Sulfur trioxide", "SO3", ["toxic", "corrosive"], { dHf: -395.72, S: 256.76, Cp: 50.67, bp: 45 });
gas("H2S", "Hydrogen sulfide", "H2S", ["toxic", "flammable"], { dHf: -20.63, S: 205.79, Cp: 34.23, bp: -60, as: { aq: "H2S_aq" }, henry: { aq: "H2S_aq", kH: 0.1, tK: 2100 } });
gas("NO", "Nitrogen monoxide", "NO", ["toxic", "oxidizer"], { dHf: 90.25, S: 210.76, Cp: 29.84, bp: -152 });
gas("NO2", "Nitrogen dioxide", "NO2", ["toxic", "oxidizer", "corrosive"], { dHf: 33.18, S: 240.06, Cp: 37.2, color: "#A5421A", source: "bp is left out because it condenses as N2O4." });
gas("N2O4", "Dinitrogen tetroxide", "N2O4", ["toxic", "oxidizer"], { dHf: 9.16, S: 304.29, Cp: 77.28, bp: 21.2 });
gas("N2O", "Dinitrogen monoxide", "N2O", ["oxidizer"], { dHf: 82.05, S: 219.85, Cp: 38.45, bp: -88.5 });
gas("CH4", "Methane", "CH4", ["flammable", "gas-pressure"], { dHf: -74.81, S: 186.26, Cp: 35.31, bp: -161.5 });
gas("C2H6", "Ethane", "C2H6", ["flammable", "gas-pressure"], { dHf: -84.68, S: 229.6, Cp: 52.63, bp: -88.6 });
gas("C3H8", "Propane", "C3H8", ["flammable", "gas-pressure"], { dHf: -103.85, S: 270.02, Cp: 73.5, bp: -42.1 });
gas("C4H10", "Butane", "C4H10", ["flammable", "gas-pressure"], { dHf: -126.15, S: 310.1, Cp: 97.45, bp: -0.5 });
gas("C2H4", "Ethene", "C2H4", ["flammable", "gas-pressure"], { dHf: 52.26, S: 219.56, Cp: 43.56, bp: -103.7 });
gas("C2H2", "Ethyne (acetylene)", "C2H2", ["flammable", "explosive", "gas-pressure"], { dHf: 226.73, S: 200.94, Cp: 43.93 });

// ---------- Organic liquids and solids ----------
const org = (id: string, name: string, formula: string, hazards: Hazard[], row: Row) => add("Organic liquids", "l", id, name, formula, hazards, { color: "#DCE9F2", ...row });
org("CH3OH", "Methanol", "CH3OH", ["flammable", "toxic"], { dHf: -238.66, S: 126.8, Cp: 81.6, density: 0.791, mp: -97.6, bp: 64.7, dHvap: 35.21 });
org("C2H5OH", "Ethanol", "C2H5OH", ["flammable", "irritant"], { dHf: -277.69, S: 160.7, Cp: 111.46, density: 0.789, mp: -114.1, bp: 78.3, dHvap: 38.56 });
org("C3H7OH", "Isopropanol (2-propanol)", "C3H8O", ["flammable", "irritant"], { dHf: -318.1, S: 181.1, Cp: 156.5, density: 0.785, mp: -87.9, bp: 82.3, dHvap: 39.85 });
org("CH3COCH3", "Acetone", "C3H6O", ["flammable", "irritant"], { dHf: -248.4, S: 199.8, Cp: 126.3, density: 0.784, mp: -94.7, bp: 56.1, dHvap: 29.1 });
org("C6H14", "Hexane", "C6H14", ["flammable", "health", "environment"], { dHf: -198.7, Cp: 195.6, density: 0.661, mp: -95.3, bp: 68.7, dHvap: 28.85 });
org("C8H18", "Octane", "C8H18", ["flammable", "health", "environment"], { dHf: -250.1, S: 361.1, Cp: 254.6, density: 0.703, mp: -56.8, bp: 125.7, dHvap: 34.41 });
org("C3H8O3", "Glycerol", "C3H8O3", [], { dHf: -669.6, S: 206.3, Cp: 218.9, density: 1.261, mp: 18.1, bp: 290 });
add("Organic solids", "s", "C6H12O6", "Glucose", "C6H12O6", [], { dHf: -1273.3, S: 212, Cp: 218.6, density: 1.54, sol: 91, dHsol: 10.9, mp: 146, color: "#FAFBFD" });
add("Organic solids", "s", "C12H22O11", "Sucrose (table sugar)", "C12H22O11", [], { dHf: -2226.1, S: 360.2, Cp: 424.3, density: 1.587, dHsol: 5.4, mp: 186, color: "#FCFCFD", sol: [[0, 179], [20, 204], [40, 238], [60, 287], [80, 362], [100, 487]] });
add("Organic solids", "s", "C10H8", "Naphthalene", "C10H8", ["flammable", "health", "environment"], { dHf: 78.5, S: 167.4, Cp: 165.7, density: 1.025, mp: 80.3, color: "#F6F7F9" });
add("Organic solids", "s", "paraffin", "Paraffin wax", "C25H52", ["flammable"], { density: 0.9, mp: 53.7, color: "#F7F3E6", source: "Entered as pentacosane. No heat of formation: use a spirit burner with ethanol for fuel calorimetry." });
add("Other solutes", "aq", "H2O2", "Hydrogen peroxide", "H2O2", ["oxidizer", "corrosive"], { dHf: -191.17, S: 143.9 });

// ---------- Dyes and indicators ----------
const dye = (id: string, name: string, formula: string, color: string, tint: number, row: Row = {}) => add("Dyes", "aq", id, name, formula, [], { color, tint, ...row });
dye("CV_p", "Crystal violet", "C25H30N3^+", "#5A2AA8", 0.000008, { eps: [[590, 87000]] });
dye("CVOH", "Crystal violet (colorless form)", "C25H31N3O", "#FFFFFF", 1, { eps: [[590, 0]] });
dye("AlluraRed", "Red 40 (food dye)", "C18H14N2O8S2^2-", "#D8202A", 0.00003, { eps: [[504, 25900]] });
dye("BrilliantBlue", "Blue 1 (food dye)", "C37H34N2O9S3^2-", "#1268D8", 0.000006, { eps: [[630, 130000]] });
dye("Tartrazine", "Yellow 5 (food dye)", "C16H9N4O9S2^3-", "#F4C20D", 0.00004, { eps: [[427, 27300]] });
const indicator = (id: string, name: string, formula: string, ramp: [number, string | null][]) => add("Indicators", "aq", id, name, formula, [], { indicator: ramp });
indicator("phenolphthalein", "Phenolphthalein", "C20H14O4", [[8.2, null], [8.6, "#F7C6DE"], [9.2, "#EE6FAE"], [10, "#D9237F"]]);
indicator("bromothymol_blue", "Bromothymol blue", "C27H28Br2O5S", [[6.0, "#F2C81E"], [6.6, "#B9C92B"], [7.0, "#3FA85A"], [7.3, "#1C86A0"], [7.6, "#1F5FD0"]]);
indicator("methyl_orange", "Methyl orange", "C14H15N3O3S", [[3.1, "#E2402F"], [3.7, "#EE8A2E"], [4.4, "#F4C534"]]);
indicator("methyl_red", "Methyl red", "C15H15N3O2", [[4.4, "#D92F3A"], [5.3, "#EC8A33"], [6.2, "#F3CC3A"]]);
indicator("litmus", "Litmus", "C28H24N2O7", [[4.5, "#D8405A"], [6.5, "#9B5AB0"], [8.3, "#3B62C8"]]);
indicator("universal", "Universal indicator", "C27H30O5S", [[1, "#D8342B"], [3, "#EE7A2E"], [4, "#F2A33A"], [5, "#F2C93C"], [6, "#C9CF45"], [7, "#6DB656"], [8, "#2E9C7B"], [9, "#2779B8"], [10, "#3558B0"], [12, "#57379A"], [14, "#42206F"]]);
add("Other solutes", "aq", "starch", "Starch solution", "C6H10O5", [], { source: "Entered as one glucose unit. Only its blue-black color with iodine is used." });

all.universal.source = "A mixture of dyes. The formula stands for thymol blue, one of them; only the color is used.";
all.litmus.source = "A mixture of dyes. The formula stands for orcein, one of them; only the color is used.";

export const SPECIES: Record<string, SpeciesInfo> = all;

/** Acids and the bases they turn into, with the pKa of each step and its heat of ionization in kJ/mol.
 *  Goldberg, Kishore & Lennen, J. Phys. Chem. Ref. Data 31, 231 (2002) for buffers; CRC Handbook for the rest.
 *  `water` counts the water molecules a member holds compared with the first one (CO2 + H2O = HCO3- + H+). */
export type AcidFamily = { members: string[]; pKa: number[]; dHa: (number | undefined)[]; water?: number[] };
export const ACIDS: AcidFamily[] = [
  { members: ["CH3COOH", "CH3COO_m"], pKa: [4.756], dHa: [-0.41] },
  { members: ["HCOOH", "HCOO_m"], pKa: [3.751], dHa: [-0.12] },
  { members: ["C6H5COOH_aq", "C6H5COO_m"], pKa: [4.204], dHa: [0.4] },
  { members: ["HF", "F_m"], pKa: [3.17], dHa: [-12.55] },
  { members: ["HNO2", "NO2_m"], pKa: [3.25], dHa: [14.6] },
  { members: ["HClO", "ClO_m"], pKa: [7.54], dHa: [13.8] },
  { members: ["HCN", "CN_m"], pKa: [9.21], dHa: [43.5] },
  { members: ["H2S_aq", "HS_m"], pKa: [7.05], dHa: [22.1] },
  { members: ["H3BO3", "BOH4_m"], pKa: [9.237], dHa: [13.8], water: [0, 1] },
  { members: ["NH4_p", "NH3"], pKa: [9.245], dHa: [51.95] },
  { members: ["HSO4_m", "SO4_2m"], pKa: [1.987], dHa: [-22.4] },
  { members: ["H3PO4", "H2PO4_m", "HPO4_2m", "PO4_3m"], pKa: [2.148, 7.198, 12.35], dHa: [-8, 3.6, 16] },
  { members: ["CO2_aq", "HCO3_m", "CO3_2m"], pKa: [6.351, 10.329], dHa: [9.15, 14.7], water: [0, 1, 1] },
  { members: ["SO2_aq", "HSO3_m", "SO3_2m"], pKa: [1.857, 7.172], dHa: [-17.8, -3.65], water: [0, 1, 1] },
  { members: ["H3Cit_aq", "H2Cit_m", "HCit_2m", "Cit_3m"], pKa: [3.128, 4.761, 6.396], dHa: [4.07, 2.23, -3.38] },
  { members: ["H2C2O4_aq", "HC2O4_m", "C2O4_2m"], pKa: [1.25, 4.27], dHa: [undefined, -6.7] },
  { members: ["Fe_3p", "FeOH_2p"], pKa: [2.19], dHa: [undefined], water: [0, 1] },
  { members: ["Al_3p", "AlOH_2p"], pKa: [5.0], dHa: [undefined], water: [0, 1] },
  { members: ["Cu_2p", "CuOH_p"], pKa: [7.5], dHa: [undefined], water: [0, 1] },
  { members: ["Zn_2p", "ZnOH_p"], pKa: [8.96], dHa: [undefined], water: [0, 1] },
  { members: ["Pb_2p", "PbOH_p"], pKa: [7.6], dHa: [undefined], water: [0, 1] },
  { members: ["Fe_2p", "FeOH_p"], pKa: [9.5], dHa: [undefined], water: [0, 1] },
  { members: ["Ni_2p", "NiOH_p"], pKa: [9.86], dHa: [undefined], water: [0, 1] },
  { members: ["Co_2p", "CoOH_p"], pKa: [9.65], dHa: [undefined], water: [0, 1] },
];
