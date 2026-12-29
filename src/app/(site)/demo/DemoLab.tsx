"use client";

import { LuminolExperience } from "@/components/labs/luminol/Experience";

// The public demo runs the real lab; results stay in the browser (nothing is sent or stored).
export function DemoLab() {
  return <LuminolExperience mode="demo" onSave={async () => {}} curie={null} />;
}
