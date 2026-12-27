import "server-only";

// TEMPORARY: src/lib/lab-studio/templates is being written. Replaced by its TEMPLATES and loadTemplate when it exists.
export type TemplateInfo = { id: string; title: string; summary: string };
export const TEMPLATES: TemplateInfo[] = [];
export async function loadTemplate(id: string): Promise<unknown | null> {
  return id ? null : null;
}
