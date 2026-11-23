/*
 * What a drag or a tap in the 3D lab means, as plain functions (no rendering), so they can be unit-tested.
 * Every result is an Action that still has to pass procedure.apply.
 */
import { actionsFor, currentTask, type Action, type BeakerId, type State } from "./procedure";

/** The action for using a held tool on a target, if that pairing means anything. */
export function pairAction(tool: string, target: string): Action | null {
  if (tool.startsWith("bottle-") && target.startsWith("beaker-")) return { type: "pour", bottle: tool.slice(7) as "A" | "B", beaker: target.slice(7) as BeakerId };
  if (tool === "pipette" && target.startsWith("tube-")) return { type: "fillPipette", tube: Number(target.slice(5)) };
  if (tool === "pipette" && target.startsWith("beaker-")) return { type: "drop", beaker: target.slice(7) as BeakerId };
  if (tool.startsWith("beaker-") && target === "sleeve") return { type: "toSleeve", beaker: tool.slice(7) as BeakerId };
  if (tool.startsWith("beaker-") && target === "waste") return { type: "empty", beaker: tool.slice(7) as BeakerId };
  return null;
}
/** What a tap on `target` means right now, with no tool in hand: the current step's action on that target, if any. */
export function tapAction(s: State, target: string): Action | null {
  const t = currentTask(s);
  if (!t) return null;
  if (target === "lid") return t.id === "open" ? { type: "openLid" } : null;
  if (target === "switch") return { type: "setRoom", room: s.room === "dark" ? "dim" : "dark" };
  if ((target === "goggles" || target === "gloves") && t.id === "safety" && !s[target]) return { type: "wear", item: target };
  const options = actionsFor(s).map((o) => o.action);
  const hit = options.find((a) => {
    if (a.type === "pour" || a.type === "drop") return target === `beaker-${a.beaker}`;
    if (a.type === "fillPipette") return target === `tube-${a.tube}` || target === "rack";
    if (a.type === "toSleeve") return target === "sleeve" || target === `beaker-${a.beaker}`;
    if (a.type === "empty") return target === "waste" || target === `beaker-${a.beaker}`;
    return false;
  });
  return hit ?? null;
}
