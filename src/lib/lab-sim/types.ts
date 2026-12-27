import type { Issue, Phase, ReactionDef, Reading } from "../lab-studio/spec";

export type Hazard = "flammable" | "corrosive" | "toxic" | "oxidizer" | "irritant" | "explosive" | "environment" | "gas-pressure" | "health";

/**
 * One substance. Values are at 25 °C and 1 atm. A missing field means "no data": the model then says so instead of
 * guessing.
 *
 * Ids: the formula without brackets, dots or charge signs. Charge is `_p` (1+), `_2p`, `_3p`, `_m` (1−), `_2m`, `_3m`:
 * Na_p, SO4_2m, FeSCN_2p. Brackets are dropped: Ca(OH)2 is CaOH2, Pb(NO3)2 is PbNO32. Hydrates add the water:
 * CuSO4_5H2O. The plain id is the form a school lab meets most often; other states add _s, _l, _g or _aq:
 * CO2 (gas) and CO2_aq, NH3 (in water) and NH3_g, H2O, H2O_s (ice) and H2O_g (steam).
 */
export type SpeciesInfo = {
  id: string;
  name: string;
  /** Plain formula with charge, e.g. SO4^2-. Use prettyFormula() to show it. */
  formula: string;
  phase: Phase;
  /** g/mol, from the formula */
  molarMass: number;
  charge: number;
  color?: string;
  /** kJ/mol */
  dHf?: number;
  /** J/(mol K) */
  S?: number;
  /** J/(g K) */
  cp?: number;
  /** g/mL */
  density?: number;
  pKa?: number[];
  hazards: string[];
  category: string;
  source?: string;

  // ---- used by the simulation ----
  /** What it becomes when dissolved in water (strong electrolytes). */
  ions?: { sp: string; n: number }[];
  /** Grams that dissolve in 100 g of water at 25 °C, or a table of [°C, g per 100 g]. */
  sol?: number | [number, number][];
  /** The id used when this substance is in another state. */
  as?: Partial<Record<Phase, string>>;
  /** Gas that dissolves: the dissolved id, mol/(L atm) at 25 °C, and its temperature factor in K (Sander 2015). */
  henry?: { aq: string; kH: number; tK: number };
  /** Molar absorptivity [nm, L/(mol cm)]. A meter set within 8 nm of a value can use it. */
  eps?: [number, number][];
  /** Concentration (mol/L) at which a solution looks strongly colored. */
  tint?: number;
  /** Indicator colors by pH; null is colorless. */
  indicator?: [number, string | null][];
  /** Limiting molar conductivity, S cm²/mol */
  lambda?: number;
  /** °C at 1 atm; kJ/mol */
  mp?: number;
  bp?: number;
  dHvap?: number;
  dHfus?: number;
  /** Heat of dissolving in water, kJ/mol, when the dissolved form has no dHf */
  dHsol?: number;
  /** Metal electrode: the ion it makes, electrons, standard reduction potential in V. */
  electrode?: { ion: string; n: number; E0: number };
};

export type ReactionInfo = ReactionDef & {
  category: string;
  teaches: string[];
  hazard?: string;
  source?: string;
  /** Needs a flame or spark to start. */
  ignite?: boolean;
  /** What is simplified, shown to designers and students. */
  note?: string;
};

export type ApparatusGroup = "Glassware" | "Containers" | "Reagents" | "Instruments" | "Heating and cooling" | "Gas handling" | "Electrochemistry" | "Tools";

export type ConfigField = {
  key: string;
  label: string;
  type: "number" | "choice" | "text" | "toggle";
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  options?: { label: string; value: string | number }[];
  default: string | number | boolean;
};

export type ApparatusInfo = {
  id: string;
  name: string;
  group: ApparatusGroup;
  blurb: string;
  /** mL it can hold. A `capacity` setting overrides it. */
  capacityMl?: number;
  holds?: Phase[];
  sealable?: boolean;
  needsTarget?: boolean;
  measures?: { quantity: string; unit: string; dp: number };
  config: ConfigField[];
  /** Drawn size in bench units at scale 1. */
  size: { w: number; h: number };

  // ---- used by the simulation ----
  /** Heat capacity of the empty object that warms with its contents, J/K */
  heatCap?: number;
  /** Heat lost to the room, W per °C of difference */
  loss?: number;
  /** Mass of the empty object, g */
  tare?: number;
  /** Highest safe pressure when closed, atm */
  maxAtm?: number;
};

export type VesselState = {
  volumeMl: number;
  tempC: number;
  pressureAtm: number;
  pH: Reading;
  /** Contents only, without the container or the air that was already in it */
  massG: number;
  species: { sp: string; phase: Phase; mol: number; conc?: number }[];
  /** #rrggbb of the liquid */
  color: string;
  /** Gas held: the syringe or balloon volume, or the space above the liquid in a closed container; 0 when open */
  gasMl: number;
  /** 0 (still) to 1 (vigorous) */
  bubbling: number;
  /** Settled solid that formed or did not dissolve */
  precipitate: { sp: string; g: number; color: string } | null;
  // Extra detail for the bench view
  capacityMl: number;
  /** 0 clear to 1 opaque */
  opacity: number;
  /** 0 to 1: how cloudy the liquid is with fine solid */
  cloud: number;
  boiling: boolean;
  closed: boolean;
  gasColor: string | null;
  solids: { sp: string; g: number; color: string }[];
  /** mL of each gas made so far, at this container's temperature and pressure */
  evolvedMl: Record<string, number>;
};

export type Sim = {
  /** Simulated seconds since the start */
  readonly time: number;
  step(dtSim: number): void;
  transfer(fromId: string, toId: string, amount: number): { ok: boolean; moved: number; reason?: string };
  setParam(id: string, value: number | boolean): void;
  param(id: string): number;
  setConfig(objectId: string, key: string, value: string | number | boolean): void;
  config(objectId: string, key: string): string | number | boolean | undefined;
  /** Moves an instrument, heater or collector to another object (null: takes it off). */
  attach(objectId: string, targetId: string | null): { ok: boolean; reason?: string };
  target(objectId: string): string | null;
  /** Closes or opens a container that has a stopper. */
  seal(objectId: string, on: boolean): { ok: boolean; reason?: string };
  read(instrumentId: string): Reading;
  vessel(objectId: string): VesselState | null;
  issues(): Issue[];
  /** Total moles of each element, and charge, in every container plus what went to or came from the room */
  totals(): { elements: Record<string, number>; charge: number };
  reset(): void;
  snapshot(): SimSnapshot;
  restore(s: SimSnapshot): void;
};

export type SimSnapshot = { readonly json: string };
