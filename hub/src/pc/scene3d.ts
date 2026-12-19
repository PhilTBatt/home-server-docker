import { caseHeight, layoutOf, middleOf, plugStart, shroudTop, slotPitch, socketBox, type Box, type Layout, type Point } from "./layout.js";
import type { Build, Kind, Part, PartOf, Plug, PlugKind } from "./model.js";

export type Vec = readonly [number, number, number];
export type Shape = "box" | "cylinder" | "tube";
export type Finish = "matte" | "gloss" | "metal";
export type Axis = "x" | "y" | "z";
export type Solid = { id: string; part: string | null; role: string; kind: Shape; at: Vec; size: Vec; colour: string; finish: Finish; axis?: Axis; path?: Vec[] };
export type Bounds = { min: Vec; max: Vec };
export type Scene = { solids: Solid[]; inside: Bounds | null; width: number; drawn: string[]; left: string[]; clashes: string[] };
export type Orbit = { theta: number; phi: number; radius: number; target: Vec };
export type Lens = { fov: number; aspect: number };
export type TubeMesh = { positions: number[]; normals: number[]; colours: number[]; indices: number[] };

export const wallMm = 3;
export const boardLift = 8;
export const boardThick = 1.6;
export const boardFront = boardLift + boardThick;
export const coolerRoomUnknown = 160;
export const coolerUnknown = 150;
export const lowProfileBelow = 80;
export const radiatorUnknown = 240;
export const cardHeight = 120;
export const stickHeight = 34;
export const fanThick = 25;
export const psuSizes: Readonly<Record<"ATX" | "SFX", { wide: number; high: number }>> = { ATX: { wide: 150, high: 86 }, SFX: { wide: 100, high: 63 } };
export const driveWide: Readonly<Record<"3.5" | "2.5", number>> = { "3.5": 101.6, "2.5": 69.85 };
export const homeOrbit = { theta: 0.32, phi: 1.22, tall: { theta: 0.22, phi: 1.28 } } as const;
export const orbitLimits = { leastPhi: 0.12, mostPhi: 1.65, leastRadius: 120, mostZoomOut: 2.2 } as const;
export const tubeRadius: Readonly<Record<PlugKind, number>> = { atx24: 5, eps: 3.2, pcie: 3.2, "sata-power": 2, "sata-data": 1.8, "cpu-fan": 1.1, fan: 1.1, "front-panel": 1.4, monitor: 2 };
export const tubeColour: Readonly<Record<PlugKind, string>> = { atx24: "#2b2f36", eps: "#2b2f36", pcie: "#2b2f36", "sata-power": "#2b2f36", "sata-data": "#c8382f", "cpu-fan": "#5b6068", fan: "#5b6068", "front-panel": "#b79a3c", monitor: "#2b2f36" };

const colours = {
  wall: "#4a525e",
  tray: "#59626f",
  shroud: "#434a55",
  foot: "#1c1f24",
  board: "#24493a",
  slot: "#1d2025",
  socket: "#c7ccd3",
  ihs: "#d4d8de",
  vrm: "#5d6470",
  io: "#8f98a3",
  header: "#e9e4d6",
  stick: "#2c3038",
  stickTop: "#9a3b3b",
  gpu: "#30353e",
  gpuPlate: "#6c7480",
  fanFrame: "#23262c",
  blades: "#3a3f48",
  hub: "#8a919b",
  fins: "#b9c0c8",
  pipe: "#c98d4e",
  pump: "#2d3138",
  radiator: "#2a2e34",
  hose: "#1f2226",
  psu: "#25282e",
  psuLabel: "#d9b54a",
  m2: "#1e2a24",
  m2Chip: "#141619",
  hdd: "#9aa2ac",
  ssd: "#3d4f73",
} as const;

function plus(a: Vec, b: Vec): Vec {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function minus(a: Vec, b: Vec): Vec {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function times(a: Vec, by: number): Vec {
  return [a[0] * by, a[1] * by, a[2] * by];
}

function dot(a: Vec, b: Vec): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec, b: Vec): Vec {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function unit(a: Vec, fallback: Vec = [0, 1, 0]): Vec {
  const length = Math.hypot(a[0], a[1], a[2]);
  return length < 1e-9 ? fallback : times(a, 1 / length);
}

function clamp(value: number, least: number, most: number): number {
  return Math.min(most, Math.max(least, value));
}

function first<K extends Kind>(build: Build, kind: K): PartOf<K> | null {
  return (build.parts.find((part) => part.kind === kind) as PartOf<K> | undefined) ?? null;
}

export function caseWidth(build: Build): number {
  const room = first(build, "case")?.facts.coolerMm ?? coolerRoomUnknown;
  const psu = first(build, "psu");
  const wide = psu === null ? psuSizes.ATX.wide : psuOf(psu).wide;
  return Math.ceil(Math.max(boardFront + Math.max(room, cardHeight) + 12, wide + 12, 140));
}

function psuOf(part: PartOf<"psu">): { wide: number; high: number } {
  const form = part.facts.form ?? "ATX";
  return form.startsWith("SFX") ? psuSizes.SFX : psuSizes.ATX;
}

export function boundsOf(solid: Solid): Bounds {
  if (solid.kind === "tube" && solid.path && solid.path.length > 0) {
    const half = solid.size[0] / 2;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const point of solid.path) {
      for (let axis = 0; axis < 3; axis += 1) {
        min[axis] = Math.min(min[axis] as number, (point[axis] as number) - half);
        max[axis] = Math.max(max[axis] as number, (point[axis] as number) + half);
      }
    }
    return { min: [min[0] as number, min[1] as number, min[2] as number], max: [max[0] as number, max[1] as number, max[2] as number] };
  }
  let half: Vec = times(solid.size, 0.5);
  if (solid.kind === "cylinder") {
    const radius = solid.size[0] / 2;
    const length = solid.size[1] / 2;
    half = solid.axis === "x" ? [length, radius, radius] : solid.axis === "z" ? [radius, radius, length] : [radius, length, radius];
  }
  return { min: minus(solid.at, half), max: plus(solid.at, half) };
}

export function sceneBounds(solids: readonly Solid[]): Bounds {
  if (solids.length === 0) return { min: [-200, 0, -100], max: [200, 470, 100] };
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const solid of solids) {
    const box = boundsOf(solid);
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis] as number, box.min[axis] as number);
      max[axis] = Math.max(max[axis] as number, box.max[axis] as number);
    }
  }
  return { min: [min[0] as number, min[1] as number, min[2] as number], max: [max[0] as number, max[1] as number, max[2] as number] };
}

export function cornersOf(solids: readonly Solid[]): Vec[] {
  const points: Vec[] = [];
  for (const solid of solids) {
    const box = boundsOf(solid);
    for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) for (const z of [box.min[2], box.max[2]]) points.push([x, y, z]);
  }
  return points;
}

function overlapsBounds(a: Bounds, b: Bounds, by = 1e-6): boolean {
  for (let axis = 0; axis < 3; axis += 1) if ((a.max[axis] as number) <= (b.min[axis] as number) + by || (b.max[axis] as number) <= (a.min[axis] as number) + by) return false;
  return true;
}

type Maker = { solids: Solid[]; count: Map<string, number> };

function add(maker: Maker, part: string | null, role: string, solid: Omit<Solid, "id" | "part" | "role">): Solid {
  const key = `${part ?? "case"}-${role}`;
  const n = (maker.count.get(key) ?? 0) + 1;
  maker.count.set(key, n);
  const made: Solid = { id: `${key}-${n}`, part, role, ...solid };
  maker.solids.push(made);
  return made;
}

function slab(box: Box, z0: number, z1: number): { at: Vec; size: Vec } {
  return { at: [box.x + box.width / 2, caseHeight - box.y - box.height / 2, (z0 + z1) / 2], size: [box.width, box.height, z1 - z0] };
}

function spanned(min: Vec, max: Vec): { at: Vec; size: Vec } {
  return { at: times(plus(min, max), 0.5), size: minus(max, min) };
}

function flatY(point: Point): number {
  return caseHeight - point.y;
}

function caseShell(maker: Maker, part: Part, layout: Layout, width: number): void {
  const frame = layout.case?.frame;
  if (frame === undefined) return;
  const depth = frame.width;
  const t = wallMm;
  const wall = (role: string, min: Vec, max: Vec, colour: string) => add(maker, part.id, role, { kind: "box", ...spanned(min, max), colour, finish: "matte" });
  wall("tray", [-t, -t, -t], [depth + t, caseHeight + t, 0], colours.tray);
  wall("back", [-t, -t, 0], [0, caseHeight + t, width], colours.wall);
  wall("front", [depth, -t, 0], [depth + t, caseHeight + t, width], colours.wall);
  wall("bottom", [0, -t, 0], [depth, 0, width], colours.wall);
  wall("top", [0, caseHeight, 0], [depth, caseHeight + t, width], colours.wall);
  const shroud = caseHeight - shroudTop;
  wall("shroud", [0, shroud - 2, 0], [depth, shroud, width], colours.shroud);
  for (const x of [30, depth - 30]) for (const z of [24, width - 24]) add(maker, part.id, "foot", { kind: "cylinder", axis: "y", at: [x, -t - 6, z], size: [32, 12, 32], colour: colours.foot, finish: "matte" });
}

function boardSolids(maker: Maker, part: PartOf<"board">, layout: Layout): void {
  const drawn = layout.board;
  if (drawn === null) return;
  add(maker, part.id, "board", { kind: "box", ...slab(drawn.box, boardLift, boardFront), colour: colours.board, finish: "gloss" });
  add(maker, part.id, "io", { kind: "box", ...slab(drawn.io, boardFront, boardFront + 38), colour: colours.io, finish: "metal" });
  const socket = layout.places.find((place) => place.id === "socket");
  if (socket !== undefined) {
    add(maker, part.id, "socket", { kind: "box", ...slab(socket.box, boardFront, boardFront + 5), colour: colours.socket, finish: "metal" });
    if (drawn.size !== "Mini-ITX") {
      const middle = middleOf(socket.box);
      add(maker, part.id, "vrm", { kind: "box", ...slab({ x: middle.x - 64, y: middle.y - 44, width: 18, height: 88 }, boardFront, boardFront + 22), colour: colours.vrm, finish: "metal" });
      add(maker, part.id, "vrm", { kind: "box", ...slab({ x: middle.x - 40, y: middle.y - 64, width: 78, height: 16 }, boardFront, boardFront + 22), colour: colours.vrm, finish: "metal" });
    }
  }
  for (const place of layout.places) {
    if (place.kind === "dimm") add(maker, part.id, "dimm-slot", { kind: "box", ...slab(place.box, boardFront, boardFront + 7), colour: colours.slot, finish: "matte" });
    else if (place.kind === "pcie") add(maker, part.id, "pcie-slot", { kind: "box", ...slab(place.box, boardFront, boardFront + 11), colour: colours.slot, finish: "matte" });
    else if (place.kind === "m2") add(maker, part.id, "m2-slot", { kind: "box", ...slab({ ...place.box, width: 6 }, boardFront, boardFront + 4), colour: colours.slot, finish: "matte" });
  }
  for (const spot of layout.sockets) {
    if (spot.part !== part.id || spot.socket === "video") continue;
    const tall = spot.socket === "atx24" ? 12 : spot.socket.startsWith("eps") ? 10 : 6;
    add(maker, part.id, "header", { kind: "box", ...slab(spot.box, boardFront, boardFront + tall), colour: spot.socket.startsWith("sata") ? colours.slot : colours.header, finish: "matte" });
  }
}

function cpuSolids(maker: Maker, part: Part, box: Box): void {
  add(maker, part.id, "ihs", { kind: "box", ...slab(box, boardFront + 5, boardFront + 9), colour: colours.ihs, finish: "metal" });
}

export function coolerTop(part: PartOf<"cooler">): number {
  if (part.facts.liquid === true) return boardFront + 9 + 40;
  return boardFront + (part.facts.heightMm ?? coolerUnknown);
}

function fanSolids(maker: Maker, owner: string, role: string, centre: Vec, side: number, axis: Axis, deep = fanThick): void {
  const frame = Math.max(1, deep - 3);
  const size: Vec = axis === "x" ? [frame, side, side] : axis === "y" ? [side, frame, side] : [side, side, frame];
  add(maker, owner, `${role}-frame`, { kind: "box", at: centre, size, colour: colours.fanFrame, finish: "matte" });
  const out: Vec = axis === "x" ? [1, 0, 0] : axis === "y" ? [0, 1, 0] : [0, 0, 1];
  for (const sign of [1, -1]) add(maker, owner, `${role}-blades`, { kind: "cylinder", axis, at: plus(centre, times(out, sign * (deep / 2 - 0.5))), size: [side - 10, 1, side - 10], colour: colours.blades, finish: "gloss" });
  add(maker, owner, `${role}-hub`, { kind: "cylinder", axis, at: centre, size: [side * 0.32, deep - 0.4, side * 0.32], colour: colours.hub, finish: "matte" });
}

function coolerSolids(maker: Maker, part: PartOf<"cooler">, box: Box, layout: Layout, width: number): void {
  const centre = middleOf(box);
  const cx = centre.x;
  const cy = flatY(centre);
  const base = boardFront + 9;
  if (part.facts.liquid === true) {
    add(maker, part.id, "pump", { kind: "box", at: [cx, cy, base + 20], size: [62, 62, 40], colour: colours.pump, finish: "gloss" });
    const length = part.facts.radiatorMm ?? radiatorUnknown;
    const wide = length % 140 === 0 ? 140 : 120;
    const depth = layout.case?.frame.width ?? box.x + box.width + length;
    const zMid = Math.max(boardFront + 40 + wide / 2, width - 8 - wide / 2);
    const fans = clamp(part.facts.fans ?? Math.max(1, Math.round(length / wide)), 1, 4);
    let ends: [Vec, Vec];
    if (length <= depth - 6) {
      const x0 = clamp(30, 3, depth - 3 - length);
      add(maker, part.id, "radiator", { kind: "box", ...spanned([x0, caseHeight - 27, zMid - wide / 2], [x0 + length, caseHeight, zMid + wide / 2]), colour: colours.radiator, finish: "matte" });
      for (let n = 0; n < fans; n += 1) fanSolids(maker, part.id, "fan", [x0 + (length / fans) * (n + 0.5), caseHeight - 27 - fanThick / 2, zMid], wide - 2, "y");
      ends = [[x0 + 18, caseHeight - 27 - fanThick, zMid - 30], [x0 + 18, caseHeight - 27 - fanThick, zMid + 0]];
    } else {
      const y1 = caseHeight - 40;
      const y0 = Math.max(6, y1 - length);
      add(maker, part.id, "radiator", { kind: "box", ...spanned([depth - 27, y0, zMid - wide / 2], [depth, y1, zMid + wide / 2]), colour: colours.radiator, finish: "matte" });
      for (let n = 0; n < fans; n += 1) fanSolids(maker, part.id, "fan", [depth - 27 - fanThick / 2, y0 + ((y1 - y0) / fans) * (n + 0.5), zMid], wide - 2, "x");
      ends = [[depth - 27 - fanThick, y1 - 18, zMid - 30], [depth - 27 - fanThick, y1 - 18, zMid]];
    }
    ends.forEach((end, index) => {
      const start: Vec = [cx + (index === 0 ? -14 : 14), cy + 31, base + 28];
      add(maker, part.id, "hose", { kind: "tube", at: start, size: [11, 11, 11], colour: colours.hose, finish: "gloss", path: smooth([start, [start[0], start[1] + 30, start[2] + 20], [end[0], end[1] - 20, end[2]], end], 3) });
    });
    return;
  }
  const height = part.facts.heightMm ?? coolerUnknown;
  const top = boardFront + height;
  if (height < lowProfileBelow) {
    const fanAt = Math.max(base + 6, top - 15);
    add(maker, part.id, "fins", { kind: "box", at: [cx, cy, (base + fanAt) / 2], size: [96, 96, fanAt - base], colour: colours.fins, finish: "metal" });
    fanSolids(maker, part.id, "fan", [cx, cy, (fanAt + top) / 2], 92, "z", top - fanAt);
    return;
  }
  add(maker, part.id, "base", { kind: "box", at: [cx, cy, base + 5], size: [42, 42, 10], colour: colours.fins, finish: "metal" });
  const finFrom = base + 22;
  for (const dx of [-12, -4, 4, 12]) add(maker, part.id, "pipe", { kind: "cylinder", axis: "z", at: [cx + dx, cy, (base + 10 + finFrom) / 2], size: [6, finFrom - base - 10, 6], colour: colours.pipe, finish: "metal" });
  const tall = Math.min(125, Math.max(80, height - 25));
  add(maker, part.id, "fins", { kind: "box", at: [cx, cy, (finFrom + top) / 2], size: [50, tall, top - finFrom], colour: colours.fins, finish: "metal" });
  const side = Math.min(120, top - finFrom);
  const fans = clamp(part.facts.fans ?? 1, 1, 2);
  for (let n = 0; n < fans; n += 1) fanSolids(maker, part.id, "fan", [cx + (n === 0 ? 25 + fanThick / 2 : -25 - fanThick / 2), cy, top - side / 2], side, "x");
}

function memorySolids(maker: Maker, part: Part, boxes: readonly Box[]): void {
  for (const box of boxes) {
    add(maker, part.id, "stick", { kind: "box", ...slab(box, boardFront + 2, boardFront + stickHeight - 3), colour: colours.stick, finish: "gloss" });
    add(maker, part.id, "stick-top", { kind: "box", ...slab(box, boardFront + stickHeight - 3, boardFront + stickHeight), colour: colours.stickTop, finish: "matte" });
  }
}

export function gpuFans(length: number): number {
  return length >= 260 ? 3 : length >= 175 ? 2 : 1;
}

function gpuSolids(maker: Maker, part: PartOf<"gpu">, box: Box): void {
  const z0 = boardFront;
  const z1 = boardFront + cardHeight;
  add(maker, part.id, "shroud", { kind: "box", ...slab(box, z0, z1), colour: colours.gpu, finish: "gloss" });
  add(maker, part.id, "plate", { kind: "box", ...slab({ x: box.x + 2, y: box.y - 1.5, width: box.width - 4, height: 1.5 }, z0 + 2, z1 - 2), colour: colours.gpuPlate, finish: "metal" });
  add(maker, part.id, "bracket", { kind: "box", ...slab({ x: box.x - 1.5, y: box.y - 4, width: 1.5, height: box.height + 4 }, z0 - 1, z1), colour: colours.io, finish: "metal" });
  const fans = gpuFans(box.width);
  const each = box.width / fans;
  const across = Math.min(each - 8, cardHeight - 22, 95);
  for (let n = 0; n < fans; n += 1) add(maker, part.id, "fan", { kind: "cylinder", axis: "y", at: [box.x + each * (n + 0.5), caseHeight - box.y - box.height - 0.8, (z0 + z1) / 2], size: [across, 1.6, across], colour: colours.blades, finish: "gloss" });
}

function m2Solids(maker: Maker, part: Part, box: Box): void {
  add(maker, part.id, "m2", { kind: "box", ...slab(box, boardFront + 1, boardFront + 2.2), colour: colours.m2, finish: "gloss" });
  add(maker, part.id, "chip", { kind: "box", ...slab({ x: box.x + box.width * 0.15, y: box.y + box.height * 0.2, width: box.width * 0.5, height: box.height * 0.6 }, boardFront + 2.2, boardFront + 3.4), colour: colours.m2Chip, finish: "gloss" });
}

function driveSolids(maker: Maker, part: PartOf<"storage">, box: Box, place: string, width: number, layout: Layout): void {
  const form = place.startsWith("bay35") ? "3.5" : "2.5";
  const wide = driveWide[form];
  const cage = layout.case?.cage ?? null;
  const inCage = cage !== null && box.y >= cage.y - 1e-6;
  const z0 = inCage ? Math.max(4, width / 2 - wide / 2) : 4;
  add(maker, part.id, "drive", { kind: "box", ...slab(box, z0, z0 + wide), colour: part.facts.type === "ssd" ? colours.ssd : colours.hdd, finish: "metal" });
}

function psuSolids(maker: Maker, part: PartOf<"psu">, bay: Box): void {
  const size = psuOf(part);
  const length = bay.width;
  const x0 = bay.x;
  add(maker, part.id, "body", { kind: "box", ...spanned([x0, 6, 6], [x0 + length, 6 + size.high, 6 + size.wide]), colour: colours.psu, finish: "matte" });
  add(maker, part.id, "label", { kind: "box", ...spanned([x0 + length * 0.2, 6 + size.high * 0.25, 6 + size.wide], [x0 + length * 0.8, 6 + size.high * 0.75, 6 + size.wide + 0.8]), colour: colours.psuLabel, finish: "matte" });
}

export function psuBox(part: PartOf<"psu">, bay: Box): Bounds {
  const size = psuOf(part);
  return { min: [bay.x, 6, 6], max: [bay.x + bay.width, 6 + size.high, 6 + size.wide] };
}

function caseFanSolids(maker: Maker, part: PartOf<"fan">, places: readonly { id: string; box: Box }[], width: number, depth: number): void {
  const side = part.facts.mm ?? 120;
  for (const place of places) {
    const middle = middleOf(place.box);
    const z = clamp(width / 2, side / 2 + 2, Math.max(side / 2 + 2, width - side / 2 - 2));
    if (place.id.startsWith("fan-front")) fanSolids(maker, part.id, "fan", [depth - fanThick / 2, flatY(middle), z], side, "x");
    else if (place.id.startsWith("fan-rear")) fanSolids(maker, part.id, "fan", [fanThick / 2, flatY(middle), z], side, "x");
    else fanSolids(maker, part.id, "fan", [middle.x, caseHeight - fanThick / 2, z], side, "y");
  }
}

export function smooth(points: readonly Vec[], passes = 3): Vec[] {
  let line: Vec[] = [...points];
  for (let pass = 0; pass < passes; pass += 1) {
    if (line.length < 3) return line;
    const next: Vec[] = [line[0] as Vec];
    for (let index = 0; index < line.length - 1; index += 1) {
      const a = line[index] as Vec;
      const b = line[index + 1] as Vec;
      next.push(plus(times(a, 0.75), times(b, 0.25)), plus(times(a, 0.25), times(b, 0.75)));
    }
    next.push(line[line.length - 1] as Vec);
    line = next;
  }
  return line;
}

type Holder = { centreOf: (id: string) => Vec | null; zOf: (id: string) => number; psu: Bounds | null; boardRight: number; boardTop: number; gpuTop: (id: string) => number | null };

const laneOrder: Readonly<Record<PlugKind, number>> = { atx24: 0, eps: 1, pcie: 2, "sata-power": 3, "sata-data": 4, "cpu-fan": 5, fan: 6, "front-panel": 7, monitor: 8 };

function cableRun(plug: Plug, layout: Layout, holder: Holder, index: number): Vec[] | null {
  if (plug.from === "monitor" || plug.kind === "monitor") return null;
  const start2 = plugStart(layout, plug);
  const endBox = socketBox(layout, plug.to);
  if (start2 === null || endBox === null) return null;
  const end2 = middleOf(endBox);
  const owner = plug.to.slice(0, plug.to.indexOf("."));
  const gpuTop = holder.gpuTop(owner);
  const endZ = gpuTop !== null ? boardFront + cardHeight - 12 : holder.zOf(owner) + (owner === plug.to ? 0 : 4);
  const end: Vec = [end2.x, gpuTop ?? flatY(end2), endZ];
  const lane = laneOrder[plug.kind] + (index % 3) * 0.4;
  const psu = holder.psu;
  if (plug.from.startsWith("psu") && psu !== null) {
    const startX = clamp(psu.max[0] - 18 - lane * 7, psu.min[0] + 8, psu.max[0] - 8);
    const start: Vec = [startX, psu.max[1], (psu.min[2] + psu.max[2]) / 2];
    const up: Vec = [startX, psu.max[1] + 10, boardFront + 10 + lane * 3];
    if (plug.kind === "sata-power" && end[1] < caseHeight - shroudTop) return smooth([start, [start[0], start[1] + 6, start[2]], [end[0], start[1] + 6, end[2]], end]);
    const runX = holder.boardRight + 10 + lane * 4;
    const lift = boardFront + 8 + lane * 3;
    if (plug.kind === "eps") {
      const over = holder.boardTop + 8;
      return smooth([start, up, [runX, up[1], lift], [runX, over, lift], [end[0], over, lift], end]);
    }
    if (plug.kind === "pcie") return smooth([start, up, [runX, up[1], end[2]], [runX, end[1] + 10, end[2]], [end[0], end[1] + 10, end[2]], end]);
    return smooth([start, up, [runX, up[1], lift], [runX, end[1], lift], end]);
  }
  const centre = plug.kind === "fan" || plug.kind === "cpu-fan" ? holder.centreOf(plug.from) : null;
  const start: Vec = centre ?? [start2.x, flatY(start2), holder.zOf(plug.from)];
  const lift = boardFront + 6 + lane * 2;
  if (plug.kind === "fan") {
    const inward = start[0] > end[0] ? -1 : 1;
    const side = start[0] + inward * (fanThick / 2 + 8 + (index % 3) * 4);
    return smooth([start, [side, start[1], start[2]], [side, start[1], lift], [side, end[1], lift], [end[0], end[1], lift], end]);
  }
  return smooth([start, [start[0], start[1], Math.max(lift, Math.min(start[2], lift + 30))], [end[0], end[1], lift], end]);
}

export function sceneOf(build: Build): Scene {
  const layout = layoutOf(build);
  const maker: Maker = { solids: [], count: new Map() };
  const theCase = first(build, "case");
  const width = caseWidth(build);
  const depth = layout.case?.frame.width ?? 0;
  if (theCase !== null) caseShell(maker, theCase, layout, width);
  const placeBox = new Map(layout.places.map((place) => [place.id, place.box]));
  const spot = new Map(layout.parts.map((one) => [one.id, one]));
  const drawn: string[] = [];
  const left: string[] = [];
  const zMid = new Map<string, number>();
  const centres = new Map<string, Vec>();
  for (const part of build.parts) {
    if (part.kind === "case") continue;
    const shown = spot.get(part.id);
    if (shown === undefined || (!shown.fitted && part.kind !== "board") || shown.boxes.length === 0) {
      left.push(part.id);
      continue;
    }
    const before = maker.solids.length;
    const box = shown.boxes[0] as Box;
    if (part.kind === "board") boardSolids(maker, part, layout);
    else if (part.kind === "cpu") cpuSolids(maker, part, box);
    else if (part.kind === "cooler") coolerSolids(maker, part, placeBox.get("cooler") ?? box, layout, width);
    else if (part.kind === "memory") memorySolids(maker, part, shown.boxes);
    else if (part.kind === "gpu") gpuSolids(maker, part, box);
    else if (part.kind === "storage") {
      if (part.at?.startsWith("m2-")) m2Solids(maker, part, box);
      else driveSolids(maker, part, box, part.at ?? "", width, layout);
    } else if (part.kind === "psu") psuSolids(maker, part, placeBox.get("psu-bay") ?? box);
    else if (part.kind === "fan") {
      const fanPlaces = layout.places.filter((place) => place.kind === "fan" && shown.boxes.some((one) => Math.abs(one.x - place.box.x - 1.5) < 1e-6 && Math.abs(one.y - place.box.y - 1.5) < 1e-6));
      caseFanSolids(maker, part, fanPlaces, width, depth);
    }
    const made = maker.solids.slice(before);
    if (made.length === 0) {
      left.push(part.id);
      continue;
    }
    drawn.push(part.id);
    const bounds = sceneBounds(made.filter((solid) => solid.kind !== "tube"));
    zMid.set(part.id, part.kind === "board" ? boardFront : part.kind === "cooler" ? boardFront + 20 : (bounds.min[2] + bounds.max[2]) / 2);
    const middle = times(plus(bounds.min, bounds.max), 0.5);
    centres.set(part.id, part.kind === "cooler" ? [middle[0], middle[1], boardFront + 20] : middle);
  }
  const psuPart = first(build, "psu");
  const psuBay = placeBox.get("psu-bay");
  const gpuBoxes = new Map(layout.parts.filter((one) => one.kind === "gpu" && one.fitted).map((one) => [one.id, one.boxes[0] as Box]));
  const holder: Holder = {
    centreOf: (id) => centres.get(id) ?? null,
    zOf: (id) => zMid.get(id) ?? (theCase !== null && id === theCase.id ? width / 2 : boardFront),
    psu: psuPart !== null && psuPart.at !== null && psuBay !== undefined ? psuBox(psuPart, psuBay) : null,
    boardRight: layout.board === null ? 0 : layout.board.box.x + layout.board.box.width,
    boardTop: layout.board === null ? caseHeight : caseHeight - layout.board.box.y,
    gpuTop: (id) => {
      const box = gpuBoxes.get(id);
      return box === undefined ? null : caseHeight - box.y;
    },
  };
  const drawnSet = new Set(drawn);
  build.plugs.forEach((plug, index) => {
    const owner = plug.to.slice(0, plug.to.indexOf("."));
    if (!drawnSet.has(owner) || (plug.from !== "monitor" && plug.from !== theCase?.id && !drawnSet.has(plug.from))) return;
    const path = cableRun(plug, layout, holder, index);
    if (path === null) return;
    const radius = tubeRadius[plug.kind];
    add(maker, plug.id, "cable", { kind: "tube", at: path[0] as Vec, size: [radius * 2, radius * 2, radius * 2], colour: tubeColour[plug.kind], finish: "gloss", path });
  });
  const inside: Bounds | null = theCase === null ? null : { min: [0, 0, 0], max: [depth, caseHeight, width] };
  const clashes: string[] = [];
  if (inside !== null) {
    const walls = maker.solids.filter((solid) => solid.part === theCase?.id && solid.role !== "shroud");
    for (const solid of maker.solids) {
      if (solid.part === theCase?.id || solid.part === null) continue;
      if (solid.kind === "tube" && solid.role === "cable") continue;
      const box = boundsOf(solid);
      if (walls.some((wall) => overlapsBounds(boundsOf(wall), box, 0.01))) clashes.push(solid.id);
    }
  }
  return { solids: maker.solids, inside, width, drawn, left, clashes };
}

export function tubeMesh(tubes: readonly Solid[], hex: (colour: string) => Vec, sides = 8): TubeMesh {
  const mesh: TubeMesh = { positions: [], normals: [], colours: [], indices: [] };
  for (const tube of tubes) {
    const path = tube.path ?? [];
    if (path.length < 2) continue;
    const radius = tube.size[0] / 2;
    const colour = hex(tube.colour);
    const firstIndex = mesh.positions.length / 3;
    let normal: Vec = [0, 0, 0];
    path.forEach((point, index) => {
      const tangent = unit(minus(path[Math.min(path.length - 1, index + 1)] as Vec, path[Math.max(0, index - 1)] as Vec));
      if (index === 0) normal = unit(cross(tangent, Math.abs(tangent[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      else normal = unit(minus(normal, times(tangent, dot(normal, tangent))), normal);
      const other = cross(tangent, normal);
      for (let side = 0; side < sides; side += 1) {
        const angle = (side / sides) * Math.PI * 2;
        const out = plus(times(normal, Math.cos(angle)), times(other, Math.sin(angle)));
        mesh.positions.push(point[0] + out[0] * radius, point[1] + out[1] * radius, point[2] + out[2] * radius);
        mesh.normals.push(out[0], out[1], out[2]);
        mesh.colours.push(colour[0], colour[1], colour[2]);
      }
    });
    for (let ring = 0; ring < path.length - 1; ring += 1) {
      for (let side = 0; side < sides; side += 1) {
        const a = firstIndex + ring * sides + side;
        const b = firstIndex + ring * sides + ((side + 1) % sides);
        mesh.indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
  }
  return mesh;
}

export function eyeOf(orbit: Orbit): Vec {
  const [x, y, z] = orbit.target;
  return [x + orbit.radius * Math.sin(orbit.phi) * Math.sin(orbit.theta), y + orbit.radius * Math.cos(orbit.phi), z + orbit.radius * Math.sin(orbit.phi) * Math.cos(orbit.theta)];
}

function frameOf(orbit: Orbit): { back: Vec; right: Vec; up: Vec } {
  const back = unit(minus(eyeOf({ ...orbit, radius: 1 }), orbit.target));
  const right = unit(cross([0, 1, 0], back), [1, 0, 0]);
  return { back, right, up: cross(back, right) };
}

export function fitRadius(points: readonly Vec[], orbit: Orbit, lens: Lens, margin = 1.08): number {
  const { back, right, up } = frameOf(orbit);
  const tall = Math.tan((lens.fov * Math.PI) / 360) / margin;
  const wide = tall * lens.aspect;
  let radius: number = orbitLimits.leastRadius;
  for (const point of points) {
    const from = minus(point, orbit.target);
    radius = Math.max(radius, dot(from, back) + Math.max(Math.abs(dot(from, right)) / wide, Math.abs(dot(from, up)) / tall));
  }
  return radius;
}

function centred(points: readonly Vec[], orbit: Orbit): Orbit {
  if (points.length === 0) return orbit;
  const eye = eyeOf(orbit);
  const { back, right, up } = frameOf(orbit);
  const span = { left: Infinity, right: -Infinity, low: Infinity, high: -Infinity };
  for (const point of points) {
    const from = minus(point, eye);
    const depth = Math.max(1, -dot(from, back));
    span.left = Math.min(span.left, dot(from, right) / depth);
    span.right = Math.max(span.right, dot(from, right) / depth);
    span.low = Math.min(span.low, dot(from, up) / depth);
    span.high = Math.max(span.high, dot(from, up) / depth);
  }
  const slide = ((span.left + span.right) / 2) * orbit.radius;
  const rise = ((span.low + span.high) / 2) * orbit.radius;
  return { ...orbit, target: plus(orbit.target, plus(times(right, slide), times(up, rise))) };
}

export function homeView(points: readonly Vec[], bounds: Bounds, lens: Lens): Orbit {
  const start = lens.aspect < 0.8 ? homeOrbit.tall : homeOrbit;
  let orbit: Orbit = { theta: start.theta, phi: start.phi, radius: 0, target: times(plus(bounds.min, bounds.max), 0.5) };
  orbit = { ...orbit, radius: fitRadius(points, orbit, lens) };
  for (let pass = 0; pass < 4; pass += 1) {
    orbit = centred(points, orbit);
    orbit = { ...orbit, radius: fitRadius(points, orbit, lens) };
  }
  return orbit;
}

export function clampOrbit(orbit: Orbit, bounds: Bounds, widest: number): Orbit {
  const radius = clamp(orbit.radius, orbitLimits.leastRadius, Math.max(orbitLimits.leastRadius * 2, widest));
  const target: Vec = [clamp(orbit.target[0], bounds.min[0], bounds.max[0]), clamp(orbit.target[1], bounds.min[1], bounds.max[1]), clamp(orbit.target[2], bounds.min[2], bounds.max[2])];
  const aboveFloor = Math.acos(clamp((bounds.min[1] + 10 - target[1]) / radius, -1, 1));
  const phi = clamp(orbit.phi, orbitLimits.leastPhi, Math.max(orbitLimits.leastPhi, Math.min(orbitLimits.mostPhi, aboveFloor)));
  return { theta: orbit.theta, phi, radius, target };
}

export function turned(orbit: Orbit, dx: number, dy: number): Orbit {
  return { ...orbit, theta: orbit.theta - dx * 0.008, phi: orbit.phi - dy * 0.008 };
}

export function zoomed(orbit: Orbit, factor: number): Orbit {
  return { ...orbit, radius: orbit.radius * factor };
}

export function panned(orbit: Orbit, dx: number, dy: number, viewHeight: number, lens: Lens): Orbit {
  const each = (2 * orbit.radius * Math.tan((lens.fov * Math.PI) / 360)) / Math.max(1, viewHeight);
  const { right, up } = frameOf(orbit);
  return { ...orbit, target: plus(orbit.target, plus(times(right, -dx * each), times(up, dy * each))) };
}

export function sameOrbit(a: Orbit, b: Orbit): boolean {
  return a.theta === b.theta && a.phi === b.phi && a.radius === b.radius && a.target[0] === b.target[0] && a.target[1] === b.target[1] && a.target[2] === b.target[2];
}
