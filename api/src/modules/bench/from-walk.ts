import { orderNames, picoPins, pinOrder, pinOrders, pinsAlong, stripOf, type Circuit, type Hole, type Part, type Wire } from "../circuits/model.js";
import { drawnNames, endName, shapeOf, shownFor, type Guide, type GuideStep } from "../guides/guides.js";
import type { WalkPlace } from "../guides/walk.js";
import { partName } from "./names.js";
import { cut, valueMost, type Bench, type BenchDraw, type BenchJoin, type BenchPart, type BenchStep, type Fact } from "./types.js";

export type Adapted = Pick<Bench, "what" | "id" | "title" | "draw" | "parts" | "joins" | "steps" | "at" | "flash" | "notes">;

const ordinals: readonly string[] = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth", "twentieth"];

export function nth(count: number): string {
  return ordinals[count - 1] ?? String(count);
}

export function pinAt(circuit: Circuit, hole: Hole): number | null {
  const strip = stripOf(hole);
  if (["tp", "tn", "bp", "bn"].includes(strip)) return null;
  for (const part of circuit.parts) {
    if (part.kind !== "pico") continue;
    const leg = part.at.findIndex((at) => stripOf(at) === strip);
    if (leg >= 0) return leg + 1;
  }
  return null;
}

export function pinWords(pin: number): string {
  const found = picoPins[pin - 1];
  if (found === undefined) return "";
  if (found.role === "gnd") return "ground";
  if (found.name === "3V3(OUT)") return "3.3 volts";
  if (found.name === "VBUS") return "5 volts";
  return found.gpio !== null ? `${found.name} in code` : found.name;
}

const easyMost = 27;

export function findPin(pin: number): string {
  const from = pin <= 20 ? pin : 41 - pin;
  const words = `${nth(from)} from the USB, ${pin <= 20 ? "a" : "j"} side`;
  return words.length <= easyMost ? words : `${from}th from the USB, ${pin <= 20 ? "a" : "j"} side`;
}

function endFact(circuit: Circuit, name: string, hole: Hole): Fact {
  const at = `${hole}, ${endName(circuit, hole).replace(/ at [a-z]+\d+$/, "")}`;
  return [name, cut(at.length <= valueMost ? at : at.replace(", the ", ", "), valueMost)];
}

export function wireFacts(circuit: Circuit, wire: Wire, step: string): Fact[] {
  const pins = [pinAt(circuit, wire.from), pinAt(circuit, wire.to)].filter((pin): pin is number => pin !== null);
  const pin = pins[0];
  if (pin === undefined) return [endFact(circuit, "From", wire.from), endFact(circuit, "To", wire.to)];
  const facts: Fact[] = [[`Pin ${pin}`, pinWords(pin)]];
  if (pin === 36) facts.push(["Not", "pin 40, that’s 5 volts"]);
  facts.push(["Find it", findPin(pin)]);
  if (/(?:^|-)clock$/.test(step)) facts.push(["Carries", "the clock"]);
  if (/(?:^|-)data$/.test(step)) facts.push(["Carries", "the readings"]);
  return facts;
}

function inARow(at: readonly Hole[]): boolean {
  const spots = at.map((hole) => [hole.replace(/\d+$/, ""), Number(hole.replace(/^[a-z]+/, ""))] as const);
  return [1, -1].some((step) => spots.every(([row, column], index) => row === spots[0]?.[0] && column === (spots[0]?.[1] ?? 0) + step * index));
}

export function partFacts(part: Part): Fact[] {
  const along = pinsAlong(part);
  const first = along[0];
  const last = along[along.length - 1];
  if (first === undefined || last === undefined) return [];
  if (part.kind === "pico") return [["Pin 1", `goes in ${first}`], ["Its USB", "points off the end"]];
  if (part.at.length > 4 && !inARow(part.at)) return [["Leads", String(part.at.length)]];
  return [["Goes in", part.at.length === 1 ? first : `${first} to ${last}`], pinOrders[part.kind] === undefined ? ["Legs", String(part.at.length)] : ["Pins", orderNames(part.kind, pinOrder(part)).join(" ")]];
}

export function circuitParts(circuit: Circuit, guided = false): BenchPart[] {
  const own = (part: Part): string => (drawnNames(circuit)[part.id] ?? partName(part, guided)).replace(/^the (.)/, (_, letter: string) => letter.toUpperCase());
  return circuit.parts.map((part) => ({ id: part.id, name: own(part), facts: partFacts(part) }));
}

export function circuitJoins(circuit: Circuit): BenchJoin[] {
  return circuit.wires.map((wire) => ({ id: wire.id, colour: wire.colour, from: endName(circuit, wire.from), to: endName(circuit, wire.to), fromPin: pinAt(circuit, wire.from) ?? pinAt(circuit, wire.to) }));
}

export const wordsFrom = 200;

function drawFor(guide: Guide, step: GuideStep | undefined, shown: ReturnType<typeof shownFor>): BenchDraw {
  if (shown === null) return { by: "words" };
  if (shown.kind === "diagram") return { by: "diagram", circuit: shown.circuit };
  if (step !== undefined && step.board === undefined && step.wire === undefined && step.part === undefined && step.say.length > wordsFrom && !["check", "look"].includes(shapeOf(guide, step).kind)) return { by: "words" };
  return { by: "circuit", circuit: shown.circuit, frame: null };
}

export function fromWalk(place: WalkPlace): Adapted | null {
  const { guide } = place;
  if (guide === null) return null;
  const step = guide.steps[place.index];
  const shown = shownFor(guide, step ?? { id: "parts", short: "", say: "", done: "" });
  const circuit = shown?.circuit ?? null;
  const steps: BenchStep[] = guide.steps.map((one, index) => {
    const on = shownFor(guide, one)?.circuit;
    const wire = on?.wires.find((other) => other.id === one.wire);
    const part = on?.parts.find((other) => other.id === one.part);
    const facts = one.facts !== undefined ? one.facts : wire !== undefined && on !== undefined ? wireFacts(on, wire, one.id) : part !== undefined && on !== undefined ? partFacts(part) : [];
    const after = guide.steps[index + 1];
    return { id: one.id, short: one.short, say: one.say, done: one.done, parts: one.goes !== undefined ? [...one.goes.pieces] : one.part === undefined || (one.board !== undefined && index !== place.index) ? [] : [one.part], joins: one.wire === undefined ? [] : [one.wire], facts: after === undefined ? facts : [...facts, ["Next", after.short]] };
  });
  return {
    what: "walk",
    id: guide.id,
    title: guide.title,
    draw: drawFor(guide, step, shown),
    parts: guide.model !== undefined ? guide.model.pieces.map((piece) => ({ ...piece, facts: [] })) : circuit === null ? [] : circuitParts(circuit, true),
    joins: circuit === null ? [] : circuitJoins(circuit),
    steps,
    at: place.index + 1,
    flash: place.flash === null ? null : { what: place.flash.what === "wire" ? "join" : "part", id: place.flash.id },
    notes: [],
  };
}
