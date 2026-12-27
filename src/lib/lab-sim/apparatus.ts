import type { ApparatusGroup, ApparatusInfo, ConfigField } from "./types";

// Everything that can stand on the bench. heatCap, loss, tare and maxAtm are typical values for school equipment; the
// ones that matter most to a result (calorimeters, heaters) are settings the designer can change.

const num = (key: string, label: string, unit: string, min: number, max: number, step: number, def: number): ConfigField => ({ key, label, type: "number", unit, min, max, step, default: def });
const flag = (key: string, label: string, def: boolean): ConfigField => ({ key, label, type: "toggle", default: def });
const text = (key: string, label: string, def = ""): ConfigField => ({ key, label, type: "text", default: def });
const pick = (key: string, label: string, options: [string, string | number][], def: string | number): ConfigField => ({ key, label, type: "choice", options: options.map(([l, value]) => ({ label: l, value })), default: def });

const capacity = (max: number, def: number) => num("capacity", "Size", "mL", 1, max, 1, def);
const pour = (def: number, min = 0.1) => num("pour", "Poured each time", "mL", min, 500, min, def);
const scoop = (def: number) => num("pour", "Added each time", "g", 0.01, 100, 0.01, def);

const all: Record<string, ApparatusInfo> = {};
const add = (group: ApparatusGroup, id: string, name: string, blurb: string, size: [number, number], rest: Partial<ApparatusInfo> = {}) => {
  all[id] = { id, name, group, blurb, config: [], size: { w: size[0], h: size[1] }, ...rest };
};
const LIQ: ApparatusInfo["holds"] = ["s", "l", "aq"];
const ANY: ApparatusInfo["holds"] = ["s", "l", "aq", "g"];

// ---------- Glassware ----------
add("Glassware", "beaker", "Beaker", "Mix, heat and pour. The usual place for a reaction.", [124, 152], { capacityMl: 250, holds: LIQ, heatCap: 80, loss: 0.35, tare: 105, config: [capacity(1000, 250), pour(25, 1)] });
add("Glassware", "small_beaker", "Small beaker", "A 100 mL beaker.", [92, 106], { capacityMl: 100, holds: LIQ, heatCap: 40, loss: 0.2, tare: 50, config: [capacity(150, 100), pour(10, 1)] });
add("Glassware", "flask", "Erlenmeyer flask", "Swirl without spilling. Can be stoppered to catch gas.", [138, 178], { capacityMl: 250, holds: ANY, sealable: true, heatCap: 80, loss: 0.3, tare: 100, maxAtm: 1.5, config: [capacity(1000, 250), pour(25, 1)] });
add("Glassware", "volumetric_flask", "Volumetric flask", "Makes one exact volume of solution.", [112, 200], { capacityMl: 100, holds: LIQ, heatCap: 45, loss: 0.15, tare: 60, config: [capacity(1000, 100), pour(10, 1)] });
add("Glassware", "cylinder", "Graduated cylinder", "Measures volume.", [54, 212], { capacityMl: 100, holds: LIQ, heatCap: 60, loss: 0.2, tare: 110, config: [capacity(500, 100), pour(10, 0.5)] });
add("Glassware", "burette", "Burette", "Adds solution in small, exact amounts. Stands over a flask.", [110, 330], { capacityMl: 50, holds: LIQ, heatCap: 60, loss: 0.2, tare: 150, needsTarget: true, config: [capacity(100, 50), num("pour", "Added by one tap", "mL", 0.01, 25, 0.01, 1), num("drop", "Added by a fine tap", "mL", 0.01, 5, 0.01, 0.05)] });
add("Glassware", "test_tube", "Test tube", "For small amounts.", [42, 152], { capacityMl: 20, holds: ANY, sealable: true, heatCap: 12, loss: 0.08, tare: 15, maxAtm: 1.5, config: [capacity(70, 20), pour(2, 0.1)] });
add("Glassware", "well_plate", "Well (from a well plate)", "One well for drops. Place several side by side.", [70, 34], { capacityMl: 3, holds: LIQ, heatCap: 2, loss: 0.03, tare: 5, config: [capacity(5, 3), pour(0.5, 0.05)] });
add("Glassware", "crucible", "Crucible", "Heats solids until they are very hot.", [80, 56], { capacityMl: 30, holds: ["s", "l"], heatCap: 22, loss: 0.25, tare: 25, config: [capacity(100, 30), scoop(1)] });
add("Glassware", "evaporating_dish", "Evaporating dish", "Boils water off to leave a solid.", [120, 44], { capacityMl: 75, holds: LIQ, heatCap: 45, loss: 0.3, tare: 55, config: [capacity(200, 75), pour(10, 1)] });
add("Glassware", "watch_glass", "Watch glass", "Holds a small solid sample.", [104, 22], { capacityMl: 10, holds: ["s", "l", "aq"], heatCap: 15, loss: 0.1, tare: 20, config: [scoop(1)] });
add("Glassware", "filter_funnel", "Funnel with filter paper", "Keeps the solid and lets the liquid through to what it stands on.", [110, 128], { capacityMl: 100, holds: LIQ, heatCap: 30, loss: 0.2, tare: 40, needsTarget: true, config: [capacity(250, 100), scoop(1)] });

// ---------- Containers ----------
add("Containers", "bottle", "Plastic bottle with cap", "Squeezable bottle that can be capped.", [100, 216], { capacityMl: 500, holds: ANY, sealable: true, heatCap: 35, loss: 0.2, tare: 25, maxAtm: 5, config: [capacity(2000, 500), pour(50, 1)] });
add("Containers", "cup", "Plastic cup", "A clear cup.", [106, 114], { capacityMl: 250, holds: LIQ, heatCap: 12, loss: 0.3, tare: 8, config: [capacity(500, 250), pour(25, 1)] });
add("Containers", "rigid_vessel", "Sealed rigid container", "Strong metal vessel with a fixed volume, for gas laws.", [150, 168], { capacityMl: 1000, holds: ANY, sealable: true, heatCap: 120, loss: 0.6, tare: 900, maxAtm: 20, config: [capacity(10000, 1000)] });
add("Containers", "foam_cup", "Foam-cup calorimeter", "Keeps heat in, so a temperature change shows the energy of a reaction.", [116, 124], { capacityMl: 250, holds: LIQ, heatCap: 10, loss: 0.02, tare: 5, config: [capacity(500, 250), num("calC", "Heat taken by the cup", "J/°C", 0, 200, 1, 10), num("leak", "Heat lost to the room", "W/°C", 0, 1, 0.005, 0.02), flag("lid", "Lid", true), pour(25, 1)] });
add("Containers", "bomb_calorimeter", "Bomb calorimeter", "Burns a sample in oxygen and warms a known mass of water.", [178, 190], { capacityMl: 350, holds: ANY, sealable: true, heatCap: 0, loss: 0.01, tare: 3000, maxAtm: 60, config: [num("waterG", "Water around the bomb", "g", 100, 5000, 10, 2000), num("calC", "Heat taken by the hardware", "J/°C", 0, 5000, 10, 1000), num("o2Atm", "Oxygen filled to", "atm", 1, 40, 1, 25), flag("ignite", "Ignite", false)] });

// ---------- Reagents ----------
const reagent = (id: string, name: string, blurb: string, size: [number, number], cap: number, p: ConfigField, holds = LIQ) => add("Reagents", id, name, blurb, size, { capacityMl: cap, holds, heatCap: 0, loss: 0.5, tare: 150, config: [capacity(2500, cap), p] });
reagent("reagent_bottle", "Reagent bottle", "Holds a solution to pour from.", [90, 130], 500, pour(10, 0.1));
reagent("dropper_bottle", "Dropper bottle", "Adds a few drops at a time.", [54, 96], 30, num("pour", "Added each time", "mL", 0.05, 5, 0.05, 0.05));
reagent("powder_jar", "Jar of solid", "Holds a powder, crystals or pieces to scoop from.", [92, 118], 250, scoop(1), ["s"]);
reagent("weigh_boat", "Weigh boat", "A measured amount of solid, ready to tip in.", [96, 34], 40, scoop(5), ["s"]);
reagent("metal_strip", "Metal strip or pieces", "A piece of metal to put in a solution.", [44, 110], 20, scoop(100), ["s"]);
reagent("ice_cube", "Ice", "Ice at 0 °C to add to a drink or a calorimeter.", [90, 60], 200, scoop(10), ["s"]);

// ---------- Tools ----------
add("Tools", "dropper", "Dropper", "Sucks up a little liquid and drops it somewhere else.", [30, 150], { capacityMl: 3, holds: ["l", "aq"], heatCap: 0, loss: 0.02, tare: 5, config: [num("pour", "One squeeze", "mL", 0.05, 3, 0.05, 1)] });
add("Tools", "syringe", "Measuring syringe", "Moves an exact volume of liquid.", [62, 210], { capacityMl: 20, holds: ["l", "aq"], heatCap: 0, loss: 0.05, tare: 12, config: [capacity(60, 20), pour(5, 0.1)] });
add("Tools", "stirrer", "Magnetic stirrer", "Keeps a solution mixed, so solids dissolve faster.", [150, 40], { needsTarget: true, config: [flag("on", "On", true)] });
add("Tools", "stopwatch", "Stopwatch", "Shows simulated time.", [70, 86], { measures: { quantity: "Time", unit: "s", dp: 0 }, config: [num("dp", "Decimal places", "", 0, 2, 1, 0)] });

// ---------- Instruments ----------
const meter = (id: string, name: string, blurb: string, size: [number, number], quantity: string, unit: string, dp: number, config: ConfigField[] = []) =>
  add("Instruments", id, name, blurb, size, { needsTarget: true, measures: { quantity, unit, dp }, config: [num("dp", "Decimal places", "", 0, 5, 1, dp), ...config] });
meter("balance", "Balance", "Shows the mass of what stands on it.", [168, 62], "Mass", "g", 2, [pick("mode", "Shows", [["Contents only (tared)", "contents"], ["Container and contents", "total"]], "contents")]);
meter("thermometer", "Thermometer", "Shows temperature.", [54, 214], "Temperature", "°C", 1);
meter("ph_meter", "pH meter", "Shows how acidic a water solution is.", [58, 214], "pH", "", 2);
meter("conductivity_meter", "Conductivity meter", "Shows how well a solution conducts, which tracks its ions.", [58, 214], "Conductivity", "mS/cm", 2);
meter("pressure_gauge", "Pressure gauge", "Shows the pressure inside a closed container.", [92, 130], "Pressure", "atm", 3, [pick("unit", "Unit", [["atm", "atm"], ["kPa", "kPa"], ["mmHg", "mmHg"]], "atm")]);
meter("colorimeter", "Colorimeter", "Shows how much light of one color a solution absorbs (Beer's law).", [150, 96], "Absorbance", "", 3, [
  num("nm", "Wavelength", "nm", 350, 850, 1, 447),
  num("path", "Light path", "cm", 0.1, 10, 0.1, 1),
  text("epsilonOf", "Your own absorptivity is for (substance id)"),
  num("epsilon", "Your own absorptivity", "L/(mol cm)", 0, 200000, 0.1, 0),
  pick("shows", "Shows", [["Absorbance", "A"], ["Percent transmittance", "T"]], "A"),
]);
meter("gas_readout", "Gas volume readout", "Shows the volume of gas made or collected.", [110, 78], "Gas volume", "mL", 1, [pick("gas", "Which gas", [["All collected gas", "all"], ["Hydrogen made", "H2"], ["Oxygen made", "O2"], ["Carbon dioxide made", "CO2"], ["Chlorine made", "Cl2"]], "all")]);
meter("volume_readout", "Liquid volume readout", "Shows the volume of liquid, like reading a burette or cylinder.", [110, 78], "Liquid volume", "mL", 2, [pick("shows", "Shows", [["Volume inside", "inside"], ["Volume given out", "out"]], "inside")]);

// ---------- Heating and cooling ----------
const heater = (id: string, name: string, blurb: string, size: [number, number], config: ConfigField[]) => add("Heating and cooling", id, name, blurb, size, { needsTarget: true, config });
heater("hot_plate", "Hot plate", "Heats what stands on it up to the plate's temperature.", [168, 60], [flag("on", "On", false), num("tempC", "Plate temperature", "°C", 25, 400, 5, 200), num("G", "Heat passed on", "W/°C", 0.1, 10, 0.1, 1.5)]);
heater("burner", "Bunsen burner", "A gas flame for strong heating.", [80, 120], [flag("on", "Lit", false), pick("power", "Flame", [["Low", 60], ["Medium", 150], ["High", 300]], 150)]);
heater("spirit_burner", "Spirit burner", "Burns a liquid fuel you can weigh, to compare fuels.", [84, 92], [flag("on", "Lit", false), num("rate", "Fuel burned", "g/min", 0.05, 5, 0.05, 0.5), num("efficiency", "Share of heat that reaches the container", "%", 1, 100, 1, 40)]);
all.spirit_burner.holds = ["l"];
all.spirit_burner.capacityMl = 100;
all.spirit_burner.tare = 120;
all.spirit_burner.heatCap = 60;
all.spirit_burner.loss = 0.5;
heater("ice_bath", "Ice bath", "Cools a container toward 0 °C.", [210, 84], [flag("on", "In use", true), num("G", "Heat passed on", "W/°C", 0.1, 20, 0.1, 5)]);
heater("water_bath", "Water bath", "Holds a container at one temperature.", [210, 96], [flag("on", "In use", true), num("tempC", "Bath temperature", "°C", 0, 100, 1, 40), num("G", "Heat passed on", "W/°C", 0.1, 20, 0.1, 5)]);

// ---------- Gas handling ----------
add("Gas handling", "gas_syringe", "Gas syringe", "Catches gas from a flask and shows its volume, or squeezes a fixed amount of gas.", [240, 70], { capacityMl: 100, holds: ["g"], heatCap: 0, loss: 0.3, tare: 80, maxAtm: 6, config: [capacity(500, 100), pick("plunger", "Plunger", [["Free to move", "free"], ["Held at a set volume", "set"]], "free"), num("volumeMl", "Set volume", "mL", 1, 500, 1, 50), num("pour", "Pushed out each time", "mL", 1, 500, 1, 20)] });
add("Gas handling", "balloon", "Balloon", "Fits over a flask or bottle and fills with gas.", [110, 130], { capacityMl: 3000, holds: ["g"], heatCap: 0, loss: 0.3, tare: 3, maxAtm: 1.2, needsTarget: true, config: [capacity(10000, 3000)] });
add("Gas handling", "gas_tube", "Gas collecting tube over water", "Catches gas over water. The gas is wet, so water vapor adds to its pressure.", [60, 220], { capacityMl: 100, holds: ["g"], heatCap: 0, loss: 0.3, tare: 60, maxAtm: 1.2, needsTarget: true, config: [capacity(500, 100)] });

// ---------- Electrochemistry ----------
const METAL: [string, string][] = [["Zinc", "Zn"], ["Copper", "Cu"], ["Silver", "Ag"], ["Iron", "Fe"], ["Lead", "Pb"], ["Nickel", "Ni"], ["Tin", "Sn"], ["Cobalt", "Co"], ["Cadmium", "Cd"], ["Magnesium", "Mg"], ["Aluminum", "Al"]];
add("Electrochemistry", "half_cell", "Half-cell", "A metal strip in a solution of its ions. Two make a battery.", [116, 190], { capacityMl: 150, holds: LIQ, heatCap: 60, loss: 0.3, tare: 70, config: [capacity(250, 150), pick("electrode", "Electrode", METAL, "Zn"), num("electrodeG", "Electrode mass", "g", 0.1, 200, 0.1, 20), pour(10, 1)] });
add("Electrochemistry", "salt_bridge", "Salt bridge", "Lets ions move between two half-cells and completes the circuit.", [240, 70], { needsTarget: true, config: [text("other", "Second half-cell (object id)")] });
add("Electrochemistry", "voltmeter", "Voltmeter", "Shows the voltage between two half-cells.", [104, 128], { needsTarget: true, measures: { quantity: "Voltage", unit: "V", dp: 2 }, config: [num("dp", "Decimal places", "", 0, 4, 1, 2), text("black", "Black lead (−) on half-cell (object id)")] });
add("Electrochemistry", "electrolysis_cell", "Electrolysis cell", "Two electrodes in one solution. Electricity makes the reaction go.", [190, 170], { capacityMl: 250, holds: LIQ, heatCap: 80, loss: 0.35, tare: 130, config: [capacity(500, 250), pick("cathode", "Electrode (−)", [["Carbon", "C"], ["Copper", "Cu"], ["Zinc", "Zn"], ["Silver", "Ag"], ["Nickel", "Ni"], ["Iron", "Fe"]], "C"), pick("anode", "Electrode (+)", [["Carbon", "C"], ["Copper", "Cu"], ["Zinc", "Zn"], ["Silver", "Ag"], ["Nickel", "Ni"]], "C"), num("electrodeG", "Mass of each metal electrode", "g", 0.1, 200, 0.1, 10), pour(25, 1)] });
add("Electrochemistry", "power_supply", "Power supply", "Pushes a steady current through an electrolysis cell and shows it.", [130, 104], { needsTarget: true, measures: { quantity: "Current", unit: "A", dp: 2 }, config: [num("dp", "Decimal places", "", 0, 4, 1, 2), flag("on", "On", false), num("amps", "Current", "A", 0.01, 20, 0.01, 1), num("volts", "Voltage limit", "V", 0, 30, 0.1, 9)] });

export const APPARATUS: Record<string, ApparatusInfo> = all;

/** Things that hold chemicals. */
export const isVessel = (kind: string) => !!APPARATUS[kind]?.holds;
/** Catches gas from the container it is attached to. */
export const isCollector = (kind: string) => kind === "gas_syringe" || kind === "balloon" || kind === "gas_tube";
export const isInstrument = (kind: string) => !!APPARATUS[kind]?.measures;
export const isHeater = (kind: string) => kind === "hot_plate" || kind === "burner" || kind === "spirit_burner" || kind === "ice_bath" || kind === "water_bath";
export const configDefault = (kind: string, key: string) => APPARATUS[kind]?.config.find((c) => c.key === key)?.default;
