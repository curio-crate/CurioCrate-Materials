import type { ContentItem } from "@/lib/content";
import type { Slide } from "./Presenter";

/** Slides for Present, straight from the lesson: title, safety, each step, each question for the class. */
export function slidesFor(item: Pick<ContentItem, "title" | "summary" | "body">): Slide[] {
  const out: Slide[] = [{ kind: "title", heading: item.title, text: item.summary }];
  for (const b of item.body) {
    if (b.type === "callout" && b.tone === "safety") out.push({ kind: "safety", heading: b.title, text: b.text });
    if (b.type === "steps") b.items.forEach((t, i) => out.push({ kind: "step", n: i + 1, heading: t, text: "" }));
    if (b.type === "explain") out.push({ kind: "ask", heading: b.prompt, text: "" });
  }
  return out;
}
