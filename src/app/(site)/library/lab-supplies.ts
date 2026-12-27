// What each chemistry lab needs on the bench, so the library can show it on the lab's own card. Every list comes from the
// "On your bench" note in that lab's guide (labs/chemistry/*.html): change it there first, never invent an item here.

export type Supplies = { kit: string[]; school?: string[] };

export const LAB_SUPPLIES: Record<string, Supplies> = {
  "fuel-calorimetry": { kit: ["2 tea lights", "Foil sheet", "50 mL foil cup", "2 pipettes"], school: ["Balance", "Lighter", "Fire-safe tile"] },
  "conservation-of-mass": { kit: ["Clear 500 mL plastic bottle with cap", "Quart zip bag", "Baking soda", "Citric acid", "Small tube of water", "Balance that reads to 0.01 g"] },
  "evaporation-imf": { kit: ["Isopropanol, ethanol and water in dropper vials", "Filter paper strips", "Digital stick thermometers"] },
  "heat-flow-convection": { kit: ["Food dye", "2 lidded insulated cups", "2 pipettes"], school: ["Hot tap water", "Ice", "Thermometer", "Clear container"] },
  "metal-reactivity": { kit: ["Aluminum, zinc, iron and copper pieces", "Sodium bisulfate acid", "pH strips", "Labeled waste vial"] },
  "chemical-change-well-plate": { kit: ["24-well plate", "Dropper bottles: calcium chloride, sodium carbonate, sodium bicarbonate, citric acid, BTB"] },
  "mole-ratio-gas-volume": { kit: ["60 mL syringe", "Soft tubing", "Stopper", "Small flask", "0.10 g citric acid in 5 mL water", "0.05 to 0.20 g baking soda"] },
  "bonding-bulk-properties": { kit: ["About 1 g each of salt, sugar, paraffin and sand", "Weigh boats", "Pipettes", "Water", "Reusable conductivity tester"] },
  "paper-chromatography": { kit: ["8 paper strips", "Food dyes", "1 g salt", "5 mL isopropanol"], school: ["Cups", "Pencil", "Ruler"] },
  "hot-and-cold-bond-energy": { kit: ["3 g calcium chloride", "3 g citric acid", "3 g baking soda", "20 mL of 3% hydrogen peroxide", "1 g yeast", "Digital thermometer"] },
  "phone-colorimetry": { kit: ["Blue dye stock", "Unknown sample", "4 cuvettes", "Phone colorimeter cradle", "Pipettes"], school: ["Phone that shows RGB values"] },
  "reaction-rate": { kit: ["Effervescent tablets (aspirin-free), in quarters", "0 to 1 M citric acid", "Hot water and ice"], school: ["Cups", "Thermometer", "Timer"] },
  "co2-capture": { kit: ["0.5 g sodium bicarbonate", "Citric acid", "2 g sodium carbonate or 0.5 g calcium hydroxide", "Tubing", "Bromothymol blue (BTB)"] },
  "le-chatelier-co2": { kit: ["60 mL syringe with a tight cap", "BTB", "Baking soda", "Citric acid"] },
  "ocean-acidification": { kit: ["Sea salt", "Baking soda", "4 g calcium carbonate chips", "Citric acid", "BTB", "pH strips"] },
  "drop-count-titration": { kit: ["20 mL of 0.250 M sodium carbonate", "10 mL vinegar", "Bromothymol blue (BTB)", "4 graduated pipettes", "Small clear cup"] },
  "water-quality-treatment": { kit: ["4 multi-test strips", "4 pH strips", "Soap solution", "Filter column with coffee filter, sand and charcoal"], school: ["Your own water samples"] },
  "galvanic-cell": { kit: ["2 zinc and 2 copper electrodes", "2 alligator leads", "Red LED", "Salt and acid electrolyte"], school: ["Multimeter (optional)"] },
};

/** Lessons written to get a class ready for one lab: shown on that lab's card. Lab slug → lesson slug. */
export const LAB_LESSON: Record<string, string> = { "fuel-calorimetry": "chem-fuel-calorimetry" };
