import type { FULL_PARTS } from "./full";

// The full case's pages and forms, registered by full.ts (which the full lab imports up front). The /demo page never
// loads them; asking for them there is a bug, so it fails loudly.
type Parts = typeof FULL_PARTS;
let parts: Parts | null = null;
export function registerParts(p: Parts) {
  parts = p;
}
export function fullParts(): Parts {
  if (!parts) throw new Error('The full Luminol case isn\'t loaded: import "@/components/labs/luminol/full" first.');
  return parts;
}
