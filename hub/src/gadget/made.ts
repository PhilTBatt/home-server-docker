import { holeSpot, wireHex, type Vec } from "../circuits/board3d.js";
import { catalogue, type Circuit, type Part } from "../circuits/model.js";
import type { Num } from "../forge/model.js";
import { boards, caseFor, caseRules, standing, type Case } from "./case.js";
import { sizeOf, type Gadget, type PartId, type Problem } from "./format.js";
import { robotRules, type RobotBody } from "./robot.js";
import { circuitFor, motorIds, type Laid } from "./layout.js";

export type Made = { laid: Laid; shell: Case; ears: number };
export type Lead = { part: PartId; colour: string; from: Vec; to: Vec; rides: boolean };
export type Pulled = { board: number; lid: number };

export const boardLift = 42;
export const wheelsOut = 26;
export const holderMore = 34;
export const wiresTall = 20;
const clear = 10;
const slope = 0.84;
const { pitch } = caseRules;
export const ribbonLong = { shut: 12, open: 40 } as const;
export const headerTall = 8.5;
export const plugLong = 15;

export function made(gadget: Gadget): Made | Problem {
  const laid = circuitFor(gadget);
  if ("problem" in laid) return laid;
  const shell = caseFor(gadget, laid.circuit);
  return "problem" in shell ? shell : { laid, shell, ears: sizeOf(gadget, "wheels", "ears") };
}

const plain = (value: Num | undefined): number => (typeof value === "number" ? value : 0);

export function boardAt(shell: Pick<Case, "look">): number {
  return plain(shell.look.parts.find((one) => one.id === "board")?.at[2]);
}

export function onBoard(shell: Case, spot: Vec): Vec {
  return [spot[0] + shell.inside.board[0], -spot[2] + shell.inside.board[1], spot[1] + boardAt(shell)];
}

export function pulled(shell: Case, by: number): Pulled {
  const front = -shell.outside[1] / 2;
  const back = shell.inside.board[1] + 27.5;
  const boardTall = boardAt(shell) + 9 + wiresTall + boardLift;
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

const loopHalf = robotRules.loop.apart / 2;
const motorColours = ["#7a4a2b", "#d9382e", "#f08a24"] as const;
const packColours = ["#d9382e", "#262a30"] as const;

function robotLeads(circuit: Circuit, shell: Case, robot: RobotBody): Lead[] {
  const run = (part: Part | undefined, colours: readonly string[], lead: Vec, rides: boolean): Lead[] =>
    (part?.at ?? []).flatMap((hole, at) => {
      if (typeof hole !== "string") return [];
      const across = (at - ((part?.at.length ?? 1) - 1) / 2) * pitch;
      return [{ part: "wheels" as PartId, colour: colours[at] ?? "#8f55c8", from: [lead[0], lead[1] + across, lead[2]] as Vec, to: onBoard(shell, holeSpot(circuit.board, hole)), rides }];
    });
  const pack = robot.packs.find((one) => one.id === "motor");
  return [
    ...robot.motors.flatMap((motor) => run(circuit.parts.find((one) => one.id === motorIds[motor.side]), motorColours, motor.lead, false)),
    ...(pack === undefined ? [] : run(circuit.parts.find((one) => one.kind === "battery"), packColours, pack.lead, true)),
  ];
}

export function arched(from: Vec, to: Vec, over: number, steps = 22): Vec[] {
  const near: Vec = [from[0], from[1], from[2] + Math.max(8, (over - from[2]) * 1.25)];
  const far: Vec = [to[0], to[1], to[2] + Math.max(8, (over - to[2]) * 1.25)];
  return bent(from, near, far, to, steps);
}

function bent(from: Vec, near: Vec, far: Vec, to: Vec, steps: number): Vec[] {
  return Array.from({ length: steps + 1 }, (_, at): Vec => {
    const t = at / steps;
    const u = 1 - t;
    const mix = (axis: 0 | 1 | 2): number => u * u * u * from[axis] + 3 * u * u * t * near[axis] + 3 * u * t * t * far[axis] + t * t * t * to[axis];
    return [mix(0), mix(1), mix(2)];
  });
}

export function rounded(points: readonly Vec[], most: number, steps = 6): Vec[] {
  const away = (from: Vec, to: Vec): Vec => {
    const long = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const part = long === 0 ? 0 : Math.min(most, long / 2) / long;
    return [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part, from[2] + (to[2] - from[2]) * part];
  };
  return points.flatMap((point, at): Vec[] => {
    const [before, after] = [points[at - 1], points[at + 1]];
    if (before === undefined || after === undefined) return [point];
    const [a, b] = [away(point, before), away(point, after)];
    return Array.from({ length: steps + 1 }, (_, step): Vec => {
      const t = step / steps;
      const mix = (axis: 0 | 1 | 2): number => (1 - t) ** 2 * a[axis] + 2 * t * (1 - t) * point[axis] + t * t * b[axis];
      return [mix(0), mix(1), mix(2)];
    });
  });
}

export function usbLead({ laid, shell }: Made, robot: RobotBody, lift: number): Vec[] {
  const pack = robot.packs.find((one) => one.id === "pico");
  if (pack === undefined) return [];
  const [x, y] = shell.inside.board;
  const { lead } = pack;
  const [out, middle, up] = robot.stop;
  const inside = -shell.inside.wall + 4;
  const socket: Vec = [x - boards[laid.circuit.board][0] / 2 - plugLong, y, boardAt(shell) + boards[laid.circuit.board][2] + standing.header + 2.5 + lift];
  const before: Vec = [Math.min(socket[0] - 5, inside + 6), y, socket[2]];
  return rounded([lead, [(lead[0] + inside) / 2, lead[1], lead[2]], [inside, middle + loopHalf, up], [out, middle + loopHalf, up], [out, middle - loopHalf, up], [inside, middle - loopHalf, up], before, socket], 5);
}

export function robotPaths(model: Made, by: number): { path: Vec[]; colour: string }[] {
  const { laid, shell } = model;
  const { board: lift } = pulled(shell, by);
  const [, deep, thick] = boards[laid.circuit.board];
  const edge = shell.inside.board[1] - deep / 2 - 2;
  const top = boardAt(shell) + thick + lift;
  return leadsOf(model, by).map((lead, at) => {
    const to: Vec = [lead.to[0], lead.to[1], lead.to[2] + lift];
    if (!lead.rides) return { path: arched(lead.from, to, Math.min(shell.inside.top - 4, lead.to[2] + wiresTall - 4) + lift), colour: lead.colour };
    const side = (at % 2) * 1.8;
    const over = top + 7 + side;
    return { path: rounded([lead.from, [lead.from[0] + side, edge, lead.from[2] + 5 + side], [to[0] - 4 + side, edge, lead.from[2] + 5 + side], [to[0], edge, over], [to[0], to[1], over], to], 6), colour: lead.colour };
  });
}

export function leadsOf({ laid, shell }: Made, by = 0): Lead[] {
  const leads: Lead[] = [];
  const { circuit, ids } = laid;
  if (shell.robot !== null) return robotLeads(circuit, shell, shell.robot);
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
  return bent(from, near, far, to, steps);
}
