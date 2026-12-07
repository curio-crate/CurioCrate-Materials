"use client";

import { CircuitLab } from "@/components/labs/CircuitLab";
import { FilterLab } from "@/components/labs/FilterLab";
import type { LabResult } from "@/components/labs/types";
import "@/components/labs/luminol/full"; // the full case, up front (the /demo page runs without it)
import { LuminolExperience, type CurieSetup, type LabMode } from "@/components/labs/luminol/Experience";

export function LabRunner({ slug, mode, curie, revealLocked = false }: { slug: string; mode: LabMode; curie: CurieSetup; revealLocked?: boolean }) {
  const save = async (r: LabResult) => {
    await fetch(`/api/labs/${slug}/runs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(r) });
  };
  if (slug === "luminol-limit") return <LuminolExperience mode={mode} onSave={save} curie={curie} revealLocked={revealLocked} />;
  if (slug === "circuit-sandbox") return <CircuitLab onSave={save} />;
  return <FilterLab onSave={save} />;
}
