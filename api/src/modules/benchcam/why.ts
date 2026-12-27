import { readingsOf } from "../circuits/explain.js";
import { netlistOf, type Circuit } from "../circuits/model.js";
import { createSim } from "../circuits/solver.js";
import { lightWords, notPowered, partWords } from "./words.js";

export type WhyFree = { say: string; look: boolean };

function litIn(circuit: Circuit, pressed: readonly string[]): string[] | null {
  try {
    const netlist = netlistOf(circuit, { pressed });
    const solved = createSim(netlist).dc();
    return solved.ok ? readingsOf(circuit, netlist, solved).parts.flatMap((part) => (part.state === "lit" ? [part.id] : [])) : null;
  } catch {
    return null;
  }
}

export function whyNotLit(circuit: Circuit | null, step: number | null, powerStep: number | null): WhyFree | null {
  if (step !== null && powerStep !== null && step < powerStep) return { say: notPowered(powerStep), look: false };
  if (circuit === null) return null;
  const lights = circuit.parts.filter((part) => part.kind === "led" || part.kind === "strip");
  if (lights.length === 0) return null;
  const names = (ids: readonly string[]) => ids.map((id) => partWords(circuit, id));
  const all = names(lights.map((part) => part.id));
  const resting = litIn(circuit, []);
  if (resting === null) return null;
  if (resting.length > 0) return { say: lightWords(names(resting), "lit"), look: true };
  const buttons = circuit.parts.filter((part) => part.kind === "button").map((part) => part.id);
  const held = buttons.length === 0 ? [] : (litIn(circuit, buttons) ?? []);
  if (held.length > 0) return { say: lightWords(names(held), "button"), look: true };
  if (circuit.parts.some((part) => part.kind === "pico")) return { say: lightWords(all, "code"), look: true };
  return { say: lightWords(all, "never"), look: false };
}
