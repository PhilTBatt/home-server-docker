import { holeSpot } from "../circuits/board3d.js";
import { catalogue, type Circuit } from "../circuits/model.js";
import { bed, emptyDesign, type Colour, type Design, type Part, type Shape, type Vec } from "../forge/model.js";
import type { Gadget, PartId, Problem } from "./format.js";
import { partKinds } from "./layout.js";
import { robotCase, type RobotBody } from "./robot.js";
import { bodyOf, boardThick, picoSize, type Body } from "./shapes.js";

export type OnFace = { id: PartId; body: Body; at: [number, number] };
export type Case = { design: Design; plates: Design[]; plateNames: string[]; look: Design; face: OnFace[]; inside: { board: [number, number]; top: number; wall: number }; outside: [number, number, number]; robot: RobotBody | null };

export const caseRules = { wall: 2, floor: 2, lid: 2, gap: 6, spare: 0.25, fit: 0.3, lip: 5, lipThick: 1.6, snap: 0.4, corner: 3, plug: 14, bend: 5, pitch: 2.54, pinsIn: 1.6, usb: [12, 7.5], stop: 1.6, stopTall: 3 } as const;
export const boards = { full: [165.5, 55, 9], half: [83, 55, 9] } as const;
export const standing = { header: 2.5, usbUp: 1.4 } as const;

const box = (size: Vec, at: Vec, round?: number): Shape => ({ kind: "box", size, at, ...(round === undefined ? {} : { round }) });
const tall = (r: number, h: number, at: Vec, turn?: Vec): Shape => ({ kind: "cylinder", r, h, at, ...(turn === undefined ? {} : { turn }) });
const cut = (from: Shape, away: Shape[]): Shape => (away.length === 0 ? from : { kind: "cut", of: [from, ...away] });
const join = (of: Shape[]): Shape => (of.length === 1 ? (of[0] as Shape) : { kind: "join", of });
const part = (id: string, name: string, colour: Colour, at: Vec, shape: Shape, does: string, turn: Vec = [0, 0, 0]): Part => ({ id, name, colour, at, turn, shape, does });
const ridge = (y: number, z: number, long: number): Shape => ({ kind: "extrude", h: long, outline: [[caseRules.fit + caseRules.snap, 0], [0, caseRules.fit + caseRules.snap], [-caseRules.fit - caseRules.snap, 0], [0, -caseRules.fit - caseRules.snap]], at: [-long / 2, y, z], turn: [0, 90, 0] });
const taken = (body: Body): [number, number] => [body.size[0], body.size[1] + (body.tail === null ? 0 : body.tail.thick + 2)];

function rowsOf(found: readonly { id: PartId; body: Body }[], most: number): { id: PartId; body: Body }[][] {
  const rows: { id: PartId; body: Body }[][] = [];
  let used = 0;
  const order = (body: Body): number => (body.where === "on-face" ? 1 : 0);
  for (const one of [...found].sort((a, b) => order(a.body) - order(b.body) || taken(b.body)[1] - taken(a.body)[1])) {
    const wide = taken(one.body)[0] + caseRules.gap;
    const row = rows.at(-1);
    if (row !== undefined && used + wide <= most) {
      row.push(one);
      used += wide;
    } else {
      rows.push([one]);
      used = wide;
    }
  }
  return rows;
}

function openings({ body, at }: OnFace): Shape[] {
  const { lid } = caseRules;
  const holes: Shape[] = [];
  if (body.opening !== null) {
    const x = at[0] + body.opening.at[0];
    const y = at[1] + body.opening.at[1];
    if (body.opening.shape === "window") holes.push(box([...body.opening.size, lid + 2], [x, y, -1]));
    else if (body.opening.shape === "round") holes.push(tall(body.opening.d / 2, lid + 2, [x, y, -1]));
    else {
      const [wide, deep] = body.opening.size;
      const count = Math.max(2, Math.floor((wide + 2) / 4));
      for (let index = 0; index < count; index += 1) holes.push(box([2, deep, lid + 2], [x + (index - (count - 1) / 2) * 4, y, -1]));
    }
  }
  if (body.tail !== null) holes.push(box([body.tail.wide + 2, body.tail.thick, lid + 2], [at[0], at[1] - body.size[1] / 2 - body.tail.thick / 2 - 0.5, -1]));
  return holes;
}

function fence({ body, at }: OnFace): Shape {
  const [wide, deep] = [body.size[0] + 2 * caseRules.spare, body.size[1] + 2 * caseRules.spare];
  const leg = Math.min(10, wide * 0.6, deep * 0.6);
  return cut(box([wide + 2.4, deep + 2.4, 3.5], [at[0], at[1], -3]), [box([wide, deep, 5], [at[0], at[1], -5]), box([wide - leg, deep + 6, 3], [at[0], at[1], -3]), box([wide + 6, deep - leg, 3], [at[0], at[1], -3])]);
}

function looksLike(id: PartId, body: Body): { colour: Colour; shape: Shape; does: string } {
  const [wide, deep, thick] = body.size;
  if (id === "keypad") {
    const keys = Array.from({ length: 16 }, (_, key) => box([wide * 0.16, deep * 0.14, 0.6], [((key % 4) - 1.5) * wide * 0.215, (1.5 - Math.floor(key / 4)) * deep * 0.2, thick - 0.1]));
    return { colour: "black", shape: join([box([wide, deep, thick], [0, 0, 0]), ...keys]), does: "Sixteen keys under one skin, and a ribbon that goes in through the slot." };
  }
  if (id === "oled") return { colour: "blue", shape: box([wide, deep, thick], [0, 0, 0]), does: "Shows what you pressed and what it did." };
  if (id === "dial" || id === "dialtwo") {
    const [x, y] = body.opening?.at ?? [0, 0];
    return { colour: "steel", shape: join([box([wide, deep, boardThick], [0, 0, 0]), box([14, 14, thick - boardThick + 0.1], [x, y, boardThick - 0.1]), tall(3, 14, [x, y, thick - 0.1])]), does: "Turn it, press it, or hold it down." };
  }
  if (id === "air") return { colour: "purple", shape: box([wide, deep, thick], [0, 0, 0]), does: "Reads how warm and how damp the air is, through the slots." };
  return { colour: "yellow", shape: box([wide, deep, thick], [0, 0, 0]), does: "Reads how bright the room is, through the hole." };
}

const plugged = (circuit: Circuit): [number, number][] => {
  const ends = [...circuit.wires.flatMap((one) => [one.from, one.to]), ...circuit.parts.filter((one) => one.kind !== "pico").flatMap((one) => one.at)];
  return ends.map((hole) => {
    const [x, , z] = holeSpot(circuit.board, hole);
    return [x, -z];
  });
};

function plugsMeet({ id, body, at }: OnFace, plugs: readonly [number, number][]): boolean {
  const { pitch, pinsIn } = caseRules;
  const kind = partKinds[id];
  if (kind === null) return false;
  const half = ((catalogue[kind].legs.length - 1) / 2) * pitch;
  const row = at[1] + body.size[1] / 2 - pinsIn;
  return plugs.some(([x, y]) => Math.abs(y - row) < pitch && Math.abs(x - at[0]) < half + pitch);
}

export function caseFor(gadget: Pick<Gadget, "parts" | "sizes">, circuit: Circuit): Case | Problem {
  const { wall, floor, lid, gap, spare, fit, lip, lipThick, corner, plug, bend, usb, stop, stopTall } = caseRules;
  if (gadget.parts.includes("wheels")) return robotCase(gadget, circuit);
  const under = boards[circuit.board];
  const known = gadget.parts.map((id) => ({ id, body: bodyOf(gadget, id) }));
  const rows = rowsOf(known.filter((one) => one.body.where !== "wall"), under[0] + 2 * gap);
  const rowWide = (row: (typeof rows)[number]) => row.reduce<number>((sum, one) => sum + taken(one.body)[0] + gap, gap);
  const rowDeep = (row: (typeof rows)[number]) => Math.max(...row.map((one) => taken(one.body)[1]));
  const inX = Math.max(under[0] + 2 * spare, ...rows.map(rowWide));
  const inY = Math.max(under[1] + 2 * gap, rows.reduce<number>((sum, row) => sum + rowDeep(row) + gap, gap));
  const across = inX + 2 * wall;
  const long = inY + 2 * wall;
  if (across > bed.x || long > bed.y) return { problem: `The case would be ${Math.round(across)} by ${Math.round(long)} mm, and the printer's bed is ${bed.x} by ${bed.y}.` };

  const face: OnFace[] = [];
  let down = inY / 2 - gap;
  for (const row of rows) {
    let left = -(rowWide(row) - 2 * gap) / 2;
    for (const one of row) {
      const [wide, deep] = one.body.size;
      face.push({ ...one, at: [left + wide / 2, down - rowDeep(row) / 2 + (taken(one.body)[1] - deep) / 2] });
      left += wide + gap;
    }
    down -= rowDeep(row) + gap;
  }

  const boardX = -inX / 2 + spare + under[0] / 2;
  const boardY = -inY / 2 + gap + under[1] / 2;
  const plugs = plugged(circuit).map(([x, y]): [number, number] => [x + boardX, y + boardY]);
  const hung = face.filter((one) => one.body.where === "face").map((one) => one.body.size[2] + plug + bend + (plugsMeet(one, plugs) ? plug : 0));
  const inZ = under[2] + Math.max(plug + bend, ...hung);
  const outside: [number, number, number] = [across, long, floor + inZ + lid];
  const usbUp = floor + under[2] + standing.header + picoSize[2] + standing.usbUp;
  const topAt = floor + inZ;
  const snapAt = topAt - lip / 2;
  const cable = known.find((one) => one.body.where === "wall");
  const stopAt = floor - 0.5;
  const stops = [
    box([under[0] - 10, stop, stopTall + 0.5], [boardX, boardY - under[1] / 2 - spare - stop / 2, stopAt]),
    box([under[0] - 10, stop, stopTall + 0.5], [boardX, boardY + under[1] / 2 + spare + stop / 2, stopAt]),
    ...(inX / 2 - (boardX + under[0] / 2) > stop + 2 * spare ? [box([stop, under[1] - 10, stopTall + 0.5], [boardX + under[0] / 2 + spare + stop / 2, boardY, stopAt])] : []),
  ];
  const shell = cut(box([outside[0], outside[1], topAt], [0, 0, 0], corner), [
    box([inX, inY, inZ + 1], [0, 0, floor]),
    box([wall + 4, usb[0], usb[1]], [-outside[0] / 2, boardY, usbUp - usb[1] / 2]),
    box([wall + 2, 14, 3], [outside[0] / 2, 0, topAt - 1.2]),
    ridge(-inY / 2, snapAt, 16),
    ridge(inY / 2, snapAt, 16),
    ...(cable === undefined ? [] : [tall(cable.body.size[0] / 2, wall + 4, [inX / 2 - 2, boardY, floor + under[2] + 6], [0, 90, 0])]),
  ]);
  const base = join([shell, ...stops]);

  const lipRing = cut(box([inX - 2 * fit, inY - 2 * fit, lip + 0.5], [0, 0, -lip]), [box([inX - 2 * fit - 2 * lipThick, inY - 2 * fit - 2 * lipThick, lip + 1], [0, 0, -lip - 1])]);
  const plate = cut(join([box([outside[0], outside[1], lid], [0, 0, 0], corner), lipRing, ...face.filter((one) => one.body.where === "face").map(fence)]), face.flatMap(openings));
  const top = join([plate, ridge(-inY / 2 + fit, -lip / 2, 14), ridge(inY / 2 - fit, -lip / 2, 14)]);

  const inside: Part[] = [
    part("board", "Breadboard", "white", [boardX, boardY, floor], box([...under], [0, 0, 0]), "Holds the wiring, with nothing soldered."),
    part("pico", "Pico", "green", [boardX - under[0] / 2 + picoSize[0] / 2, boardY, floor + under[2] + standing.header], box([...picoSize], [0, 0, 0]), "Runs the program and talks to the hub over Wi-Fi."),
  ];
  const fitted = face.map((one): Part => {
    const made = looksLike(one.id, one.body);
    return part(one.id, one.body.name, made.colour, [one.at[0], one.at[1], one.body.where === "face" ? topAt - one.body.size[2] : topAt + lid], made.shape, made.does);
  });
  const beside = 2 * outside[0] + 6 <= bed.x;
  const note = "Made by the Gadget studio. Nothing here has been printed yet.";
  const bottomDoes = "Holds the breadboard, with a gap for the USB lead.";
  const topDoes = "Holds what you see and touch, and clicks into the case.";
  const stacked = 2 * outside[1] + 6 <= bed.y;
  const bottomAt = (at: Vec): Part => part("base", "Case", "grey", at, base, bottomDoes);
  const topDown = (at: Vec): Part => part("lid", "Lid", "orange", at, top, topDoes, [180, 0, 0]);
  const flat = (parts: Part[]): Design => ({ ...emptyDesign(), note, sure: "guess", parts });
  const design = flat(beside ? [bottomAt([-outside[0] / 2 - 3, 0, 0]), topDown([outside[0] / 2 + 3, 0, lid])] : [bottomAt([0, -outside[1] / 2 - 3, 0]), topDown([0, outside[1] / 2 + 3, lid])]);
  const plates = beside || stacked ? [design] : [flat([bottomAt([0, 0, 0])]), flat([topDown([0, 0, lid])])];
  const look = flat([bottomAt([0, 0, 0]), part("lid", "Lid", "orange", [0, 0, topAt], top, topDoes), ...inside, ...fitted]);
  return { design, plates, plateNames: plates.length === 1 ? ["case and lid"] : ["bottom", "lid"], look, face, inside: { board: [boardX, boardY], top: topAt, wall: inX / 2 }, outside, robot: null };
}
