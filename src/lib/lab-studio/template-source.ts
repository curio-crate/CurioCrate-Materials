import "server-only";
import codeLabs from "./templates/code-labs.json";
import { VISUAL } from "./templates/visual";

// Labs a designer can start from: three visual ones, and the 18 chemistry labs as editable code (made by
// scripts/labs/make-templates.mjs). The finished labs students open (labs/chemistry) are separate and never change.
export type TemplateInfo = { id: string; title: string; summary: string };
export const TEMPLATES: TemplateInfo[] = [
  ...Object.entries(VISUAL).map(([id, s]) => ({ id, title: s.title, summary: s.summary ?? "" })),
  ...codeLabs.map((t) => ({ id: t.id, title: `${t.title} (code)`, summary: t.summary })),
];

export async function loadTemplate(id: string): Promise<unknown | null> {
  if (Object.hasOwn(VISUAL, id)) return VISUAL[id];
  if (!codeLabs.some((t) => t.id === id)) return null;
  return (await import(`./templates/${id}.json`)).default;
}
