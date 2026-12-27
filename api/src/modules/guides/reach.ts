import { breakouts, coveredHoles, underPico } from "../circuits/geometry.js";
import { catalogue, holeAt, holesOf, stripOf, taken, type Circuit, type Hole, type Part, type Wire } from "../circuits/model.js";
import { calledIn } from "./looks.js";
import type { Trouble } from "./sums.js";

export type Reached = { circuit: Circuit; was: ReadonlyMap<string, readonly { hole: Hole; under: string }[]>; stuck: Trouble[] };

export const longestFlex = 12;
const again = "in the studio, then start again.";

export function hiddenIn(circuit: Circuit): Map<Hole, Part> {
  const hidden = new Map<Hole, Part>();
  for (const part of circuit.parts) {
    const alone = { ...circuit, parts: [part] };
    for (const hole of part.kind === "pico" ? underPico(alone) : breakouts.includes(part.kind) ? coveredHoles(alone) : []) if (!hidden.has(hole)) hidden.set(hole, part);
  }
  return hidden;
}

function apart(one: Hole, other: Hole): number {
  const [a, b] = [holeAt(one), holeAt(other)];
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

export function reached(drawn: Circuit): Reached {
  const hidden = hiddenIn(drawn);
  const was = new Map<string, { hole: Hole; under: string }[]>();
  const stuck: Trouble[] = [];
  const legs = [...drawn.parts.flatMap((part) => part.at), ...drawn.wires.flatMap((wire) => [wire.from, wire.to])];
  if (!legs.some((hole) => hidden.has(hole))) return { circuit: drawn, was, stuck };
  const used = new Set<Hole>(taken(drawn).keys());
  const holes = holesOf(drawn.board);
  const moved = (id: string, hole: Hole, fits: (other: Hole) => boolean, name: () => string, part: string): Hole => {
    const over = hidden.get(hole);
    if (over === undefined || over.id === id) return hole;
    const strip = stripOf(hole);
    const best = holes.filter((one) => stripOf(one) === strip && !hidden.has(one) && !used.has(one) && fits(one)).sort((a, b) => apart(a, hole) - apart(b, hole))[0];
    if (best === undefined) {
      stuck.push({ part, say: `${name()} goes in ${hole}, under ${calledIn(drawn, over)}, and there's no other hole joined to it that you can reach. Make room ${again}` });
      return hole;
    }
    used.add(best);
    was.set(id, [...(was.get(id) ?? []), { hole, under: calledIn(drawn, over) }]);
    return best;
  };
  const parts = drawn.parts.map((part): Part => {
    const { footprint } = catalogue[part.kind];
    const own = (): string => calledIn(drawn, part);
    if (footprint === "dip") return part;
    if (footprint !== "flex" && footprint !== "lead") {
      const under = part.at.map((hole) => hidden.get(hole)).find((over) => over?.kind === "pico");
      if (under !== undefined) stuck.push({ part: part.id, say: `${own().replace(/^t/, "T")} is drawn under the Pico, so it won't go in. Move it along ${again}` });
      return part;
    }
    const at = [...part.at];
    at.forEach((hole, leg) => void (at[leg] = moved(part.id, hole, (one) => footprint === "lead" || apart(one, at[1 - leg] as Hole) <= longestFlex, () => `A leg of ${own()}`, part.id)));
    return at.some((hole, leg) => hole !== part.at[leg]) ? { ...part, at } : part;
  });
  const wires = drawn.wires.map((wire): Wire => {
    const name = (): string => `An end of the ${wire.colour} wire`;
    const from = moved(wire.id, wire.from, () => true, name, "");
    const to = moved(wire.id, wire.to, () => true, name, "");
    return from === wire.from && to === wire.to ? wire : { ...wire, from, to };
  });
  return { circuit: { ...drawn, parts, wires }, was, stuck };
}
