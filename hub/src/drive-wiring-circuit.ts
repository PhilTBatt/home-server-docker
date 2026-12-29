import type { Hole, Kind, Part, Circuit } from "./circuits/model.js";
import { footprint } from "./circuits/model.js";
import { holePoint, type Point } from "./circuits/geometry.js";

export type LineKind = "signal" | "power" | "ground" | "sense";
export type Line = { key: string; kind: LineKind; motor: number | null; hue: string; d: string; ends: readonly Point[]; part?: "pin" | "rest" };
export type RobotWiring = { circuit: Circuit; spots: ReadonlyMap<string, Point>; lines: readonly Line[] };

export const wiringSize = { left: 0, top: 34, width: 620, height: 420, boardBottom: 354 } as const;
export const signalPins = ["a1", "a2", "a4"] as const;
export const senseWire = "w3";
export const senseOnly = ["w2", "w3"] as const;
const motorHoles = { two: [["tn6", "tp5"], ["tn16", "tp15"]], three: [["tn5", "tp4"], ["tn13", "tp12"], ["tn20", "tp19"]] } as const;
const packHoles = { two: ["tp25", "tn26"], three: ["tp27", "tn28"] } as const;
const legHues = { signal: "#ff8a1f", power: "#ec4438", brown: "#a4683a", black: "#1a1d22", sense: "#f2cf3a" } as const;
const motorY = 420;
const lanes = [381, 372, 363] as const;
const corner = 10;

export function robotCircuit(wheels: "two" | "three"): Circuit {
  const picoAt = footprint("pico" as Kind, "half", "c1", 0) as Hole[];
  const motors: Part[] = motorHoles[wheels].map(([minus, plus], index) => ({ id: `srv${index + 1}`, kind: "servo", at: [minus, plus, signalPins[index] as Hole] }));
  return {
    v: 1,
    board: "half",
    parts: [
      { id: "pico1", kind: "pico", at: picoAt },
      ...motors,
      { id: "bat1", kind: "battery", at: [...packHoles[wheels]], value: 6 },
      { id: "r1", kind: "resistor", at: ["tp23", "b23"], value: 10000 },
      { id: "r2", kind: "resistor", at: ["c23", "c28"], value: 5100 },
    ],
    wires: [
      { id: "w1", from: "a3", to: "tn3", colour: "black" },
      { id: "w2", from: "a28", to: "tn27", colour: "black" },
      { id: senseWire, from: "e23", to: "j7", colour: "yellow" },
    ],
    code: "",
  };
}

export function rounded(points: readonly Point[]): string {
  const [first, ...rest] = points as [Point, ...Point[]];
  let path = `M${first.x} ${first.y}`;
  let from = first;
  rest.forEach((point, index) => {
    const next = rest[index + 1];
    if (next === undefined) {
      path += `L${point.x} ${point.y}`;
      return;
    }
    const near = (other: Point) => {
      const span = Math.hypot(other.x - point.x, other.y - point.y) || 1;
      const much = Math.min(corner, span / 2) / span;
      return `${point.x + (other.x - point.x) * much} ${point.y + (other.y - point.y) * much}`;
    };
    path += `L${near(from)}Q${point.x} ${point.y} ${near(next)}`;
    from = point;
  });
  return path;
}

const made = new Map<string, RobotWiring>();

export function robotWiring(wheels: "two" | "three"): RobotWiring {
  const kept = made.get(wheels);
  if (kept !== undefined) return kept;
  const circuit = robotCircuit(wheels);
  const spots = new Map<string, Point>();
  const lines: Line[] = [];
  const line = (key: string, kind: LineKind, motor: number | null, hue: string, points: readonly Point[]) => lines.push({ key, kind, motor, hue, d: rounded(points), ends: [points[0] as Point] });
  const servos = circuit.parts.filter((part) => part.kind === "servo");
  servos.forEach((part, index) => {
    const [minus, plus, signal] = part.at.map(holePoint) as [Point, Point, Point];
    const top = motorY - 30;
    spots.set(part.id, { x: plus.x, y: motorY });
    line(`${part.id}.v`, "power", index, legHues.power, [plus, { x: plus.x, y: top }]);
    line(`${part.id}.gnd`, "ground", index, legHues.brown, [minus, { x: minus.x, y: top }]);
    const lane = lanes[index] as number;
    const into = plus.x - 20;
    const split = { x: signal.x, y: lane - corner };
    line(`${part.id}.sig`, "signal", index, legHues.signal, [signal, split]);
    (lines[lines.length - 1] as Line).part = "pin";
    line(`${part.id}.sig.rest`, "signal", index, legHues.signal, [split, { x: signal.x, y: lane }, { x: into, y: lane }, { x: into, y: top }]);
    Object.assign(lines[lines.length - 1] as Line, { part: "rest", ends: [] });
  });
  for (const part of circuit.parts.filter((one) => one.kind === "battery")) {
    const [plus, minus] = part.at.map(holePoint) as [Point, Point];
    spots.set(part.id, { x: (plus.x + minus.x) / 2, y: motorY });
    line(`${part.id}.p`, "power", null, legHues.power, [plus, { x: plus.x, y: motorY - 19 }]);
    line(`${part.id}.n`, "ground", null, legHues.black, [minus, { x: minus.x, y: motorY - 19 }]);
  }
  for (const wire of circuit.wires) {
    const from = holePoint(wire.from);
    const to = holePoint(wire.to);
    const sense = wire.id === senseWire;
    line(wire.id, sense ? "sense" : "ground", null, sense ? legHues.sense : legHues.black, sense ? [from, { x: from.x, y: to.y }, to] : [from, to]);
    (lines[lines.length - 1] as Line).ends = [from, to];
  }
  const all = { circuit, spots, lines };
  made.set(wheels, all);
  return all;
}
