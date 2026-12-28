import { holeSpot, wireHex, type Vec } from "../circuits/board3d.js";
import { catalogue, type Circuit, type Part } from "../circuits/model.js";
import { caseFor, caseRules, type Case } from "./case.js";
import type { Gadget, PartId, Problem } from "./format.js";
import { circuitFor, type Laid } from "./layout.js";

export type Made = { laid: Laid; shell: Case };
export type Lead = { part: PartId; colour: string; from: Vec; to: Vec; rides: boolean };
export type Pulled = { board: number; lid: number };

export const boardLift = 42;
export const wiresTall = 20;
const clear = 10;
const slope = 0.84;
const { pitch } = caseRules;
export const ribbonLong = { shut: 12, open: 40 } as const;
export const headerTall = 8.5;

export function made(gadget: Gadget): Made | Problem {
  const laid = circuitFor(gadget);
  if ("problem" in laid) return laid;
  const shell = caseFor(gadget, laid.circuit);
  return "problem" in shell ? shell : { laid, shell };
}

export function onBoard(shell: Case, spot: Vec): Vec {
  return [spot[0] + shell.inside.board[0], -spot[2] + shell.inside.board[1], spot[1] + caseRules.floor];
}

export function pulled(shell: Case, by: number): Pulled {
  const front = -shell.outside[1] / 2;
  const back = shell.inside.board[1] + 27.5;
  const boardTall = caseRules.floor + 9 + wiresTall + boardLift;
  const most = boardTall - shell.inside.top + (back - front) * slope + clear;
  return { board: boardLift * by, lid: most * by };
}

export const ribbonAt = (by: number): number => ribbonLong.shut + (ribbonLong.open - ribbonLong.shut) * by;

const column = (hole: string): number => Number(hole.replace(/\D/g, ""));

function colourOf(circuit: Circuit, part: Part, leg: number): string {
  const hole = part.at[leg] as string;
  const half = "abcde".includes(hole.charAt(0));
  const strip = (one: string) => /^[a-j]\d/.test(one) && column(one) === column(hole) && "abcde".includes(one.charAt(0)) === half;
  const wire = circuit.wires.find((one) => strip(one.from) || strip(one.to));
  return wireHex[wire?.colour ?? "purple"] ?? "#8f55c8";
}

export function leadsOf({ laid, shell }: Made, by = 0): Lead[] {
  const leads: Lead[] = [];
  const { circuit, ids } = laid;
  for (const [id, partId] of Object.entries(ids) as [PartId, string][]) {
    const part = circuit.parts.find((one) => one.id === partId);
    if (part === undefined) continue;
    const seat = shell.face.find((one) => one.id === id);
    const legs = catalogue[part.kind].legs.map((_, leg) => leg).filter((leg) => part.at[leg] !== undefined);
    const inOrder = [...legs].sort((a, b) => column(part.at[a] as string) - column(part.at[b] as string));
    inOrder.forEach((leg, index) => {
      const hole = part.at[leg] as string;
      const wired = circuit.wires.some((wire) => /^[a-j]\d/.test(hole) && [wire.from, wire.to].some((end) => /^[a-j]\d/.test(end) && column(end) === column(hole) && "abcde".includes(end.charAt(0)) === "abcde".includes(hole.charAt(0))));
      if (!wired) return;
      const across = (index - (inOrder.length - 1) / 2) * pitch;
      const to = onBoard(shell, holeSpot(circuit.board, hole));
      const colour = colourOf(circuit, part, leg);
      if (seat === undefined) leads.push({ part: id, colour, from: [shell.outside[0] / 2 + 14, shell.inside.board[1] + across, caseRules.floor + 15], to, rides: false });
      else if (seat.body.tail !== null) leads.push({ part: id, colour, from: [seat.at[0] + across, seat.at[1] - seat.body.size[1] / 2 - seat.body.tail.thick / 2 - 0.5, shell.inside.top - ribbonAt(by) - headerTall], to, rides: true });
      else leads.push({ part: id, colour, from: [seat.at[0] + across, seat.at[1] + seat.body.size[1] / 2 - caseRules.pinsIn, shell.inside.top - seat.body.size[2]], to, rides: true });
    });
  }
  return leads;
}

export function flattened(path: readonly Vec[], from: number, room: number): Vec[] {
  const tallest = Math.max(0, ...path.map((one) => one[1] - from));
  return tallest <= room ? [...path] : path.map((one): Vec => [one[0], one[1] <= from ? one[1] : from + ((one[1] - from) * room) / tallest, one[2]]);
}

export function curve(from: Vec, to: Vec, steps = 18): Vec[] {
  const drop = Math.min(45, Math.max(6, Math.abs(from[2] - to[2]) * 0.5));
  const near: Vec = [from[0], from[1], from[2] - drop];
  const far: Vec = [to[0], to[1], to[2] + drop];
  return Array.from({ length: steps + 1 }, (_, at): Vec => {
    const t = at / steps;
    const u = 1 - t;
    const mix = (axis: 0 | 1 | 2): number => u * u * u * from[axis] + 3 * u * u * t * near[axis] + 3 * u * t * t * far[axis] + t * t * t * to[axis];
    return [mix(0), mix(1), mix(2)];
  });
}
