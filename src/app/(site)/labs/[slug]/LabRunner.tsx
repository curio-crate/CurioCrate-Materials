"use client";

import { CircuitLab } from "@/components/labs/CircuitLab";
import { FilterLab } from "@/components/labs/FilterLab";
import type { LabResult } from "@/components/labs/LuminolLab";
import { LuminolExperience, type CurieSetup, type LabMode } from "@/components/labs/luminol/Experience";

export function LabRunner({ slug, mode, curie }: { slug: string; mode: LabMode; curie: CurieSetup }) {
  const save = async (r: LabResult) => {
    await fetch(`/api/labs/${slug}/runs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(r) });
  };
  if (slug === "luminol-limit") return <LuminolExperience mode={mode} onSave={save} curie={curie} />;
  if (slug === "circuit-sandbox") return <CircuitLab onSave={save} />;
  return <FilterLab onSave={save} />;
}
