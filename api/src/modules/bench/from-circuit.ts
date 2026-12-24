import type { Frame } from "../circuits/live.js";
import type { Circuit } from "../circuits/model.js";
import { circuitJoins, circuitParts, type Adapted } from "./from-walk.js";
import type { Fact } from "./types.js";

export function fromCircuit(saved: { id: string; name: string; circuit: Circuit }, frame: Frame | null): Adapted {
  const circuit: Circuit = { ...saved.circuit, code: "" };
  const live = frame !== null && frame.id === saved.id ? frame : null;
  const notes: Fact[] = [["Wires", String(circuit.wires.length)], ["Board", circuit.board === "full" ? "full size" : "half size"]];
  return {
    what: "circuit",
    id: saved.id,
    title: saved.name,
    draw: { by: "circuit", circuit, frame: live },
    parts: circuitParts(circuit).map((part) => ({ ...part, facts: liveFacts(part.id, live).concat(part.facts) })),
    joins: circuitJoins(circuit),
    steps: [],
    at: 0,
    flash: null,
    notes,
  };
}

function amount(value: number, unit: string): string {
  const size = Math.abs(value);
  if (size < 1e-6) return `0 ${unit}`;
  if (size < 1) return `${Number((size * 1000).toPrecision(2))} m${unit}`;
  return `${Number(size.toPrecision(2))} ${unit}`;
}

export function liveFacts(id: string, frame: Frame | null): Fact[] {
  const part = frame?.running === true ? frame.parts.find((one) => one.id === id) : undefined;
  return part === undefined ? [] : [["Across it", amount(part.volts, "V")], ["Through it", amount(part.amps, "A")]];
}
