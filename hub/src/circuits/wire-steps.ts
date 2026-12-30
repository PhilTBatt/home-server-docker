import { splitHole, stripName, underPico } from "./geometry.js";
import { catalogue, pinsAlong, type Circuit, type Hole, type Kind, type Part, type WireColour } from "./model.js";
import { capitalised, legSaid, partLabel } from "./words.js";

export type WireStep = { key: string; what: "part" | "wire"; id: string; title: string; line: string; colour?: WireColour };
export type WireGroup = { name: string; steps: readonly WireStep[] };

const power: readonly Kind[] = ["battery", "supply"];
const mostNamed = 5;

export function holeWords(hole: Hole): string {
  const split = splitHole(hole);
  return split !== null && /^[tb][pn]$/.test(split.row) ? `${stripName(hole)} at ${split.column}` : hole;
}

function partStep(part: Part): WireStep {
  const loose = catalogue[part.kind].legs.some((_, leg) => !legSaid(part, leg).startsWith("leg "));
  const along = pinsAlong(part);
  const line = part.at.length > mostNamed ? (catalogue[part.kind].footprint === "lead" ? part.at.map((hole, leg) => `${legSaid(part, leg)} to ${holeWords(hole)}`).join(", ") : `${along[0]} to ${along[along.length - 1]}`) : loose ? part.at.map((hole, leg) => `${legSaid(part, leg)} to ${holeWords(hole)}`).join(", ") : along.map(holeWords).join(", ");
  return { key: `${part.id} ${part.at.join(" ")}`, what: "part", id: part.id, title: capitalised(partLabel(part)), line: capitalised(line) };
}

export function wireGroups(circuit: Circuit): WireGroup[] {
  const parts = circuit.parts.filter((part) => !power.includes(part.kind)).sort((one, other) => Number(other.kind === "pico") - Number(one.kind === "pico"));
  const wires = circuit.wires.map((wire): WireStep => ({ key: `${wire.id} ${wire.from} ${wire.to}`, what: "wire", id: wire.id, title: `${capitalised(wire.colour)} wire`, line: `${capitalised(holeWords(wire.from))} to ${holeWords(wire.to)}`, colour: wire.colour }));
  const groups = [
    { name: "Press the parts in", steps: parts.map(partStep) },
    { name: "Add the wires", steps: wires },
    { name: "Connect the power last", steps: circuit.parts.filter((part) => power.includes(part.kind)).map(partStep) },
  ];
  return groups.filter((group) => group.steps.length > 0);
}

export function hiddenEnds(circuit: Circuit): number {
  const under = underPico(circuit);
  return [...circuit.wires.flatMap((wire) => [wire.from, wire.to]), ...circuit.parts.filter((part) => part.kind !== "pico").flatMap((part) => part.at)].filter((hole) => under.has(hole)).length;
}
