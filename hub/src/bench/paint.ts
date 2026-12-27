import { lowOf } from "./order.js";

export type Spot = [number, number, number];
type Vec = readonly [number, number, number];
export type StudioSolid = { id: string; part: string | null; role: string; kind: string; at: Vec; size: Vec; colour: string; axis?: Vec | "x" | "y" | "z"; turn?: number; path?: Vec[]; spots?: Vec[] };
export type Face = { f: Spot[]; n: [number, number] | 0; c: string; level: number; small: boolean; back: boolean; glass: boolean };
export type Ball = { b: Spot; r: number; c: string; level: number; light: boolean };
export type Run = { id: string; c: string; dark: boolean; path: Spot[]; w: number };
export type Group = { id: string; faces: Face[]; balls: Ball[]; runs: Run[]; pads: Spot[]; min: Spot; max: Spot };
export type Painted = { base: Group; groups: Group[]; wires: Run[]; holes: Spot[]; lines: { c: string; path: Spot[] }[]; upright: boolean };

export const droppedRoles: readonly string[] = ["leg", "pin", "header", "mark", "dot", "mouth", "print", "bit"];
export const wireTones: Readonly<Record<string, string>> = { "#d9382e": "bad", "#262a30": "#2B313C", "#2f6fe0": "field", "#2f9e4f": "watch", "#e8c21f": "next", "#ef7f1a": "media", "#eef1f4": "line", "#8f55c8": "civic" };
export const wireNames: Readonly<Record<string, string>> = { red: "bad", black: "#2B313C", blue: "field", green: "watch", yellow: "next", orange: "media", white: "line", purple: "civic" };
export const darkWire = "#2B313C";
const pcTones: Readonly<Record<string, string>> = { case: "case", board: "board", cpu: "metal", cool: "field", mem: "civic", disk: "sense", gpu: "media", psu: "next", fan: "field" };
const roleTones: Readonly<Record<string, string>> = { socket: "metal", crystal: "metal", can: "metal", flash: "chip", key: "chip", lamp: "watch" };
const sensors: readonly string[] = ["sht", "lux", "pir", "imu"];
const sides = 12;

export function toBench(at: Vec): Spot {
  return [at[0], at[2], at[1]];
}

export function bright(hex: string): string {
  const rgb = [1, 3, 5].map((from) => parseInt(hex.slice(from, from + 2), 16));
  const most = Math.max(...rgb);
  if (!rgb.every(Number.isFinite) || most < 70) return "slab";
  const by = Math.max(1, 190 / most);
  return `#${rgb.map((one) => Math.min(255, Math.round(one * by)).toString(16).padStart(2, "0")).join("")}`;
}

export function normalOf(f: readonly Spot[]): Spot {
  const [a, b, c] = f as [Spot, Spot, Spot];
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as Spot;
  const v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]] as Spot;
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}

function facing(f: Spot[], away: Spot): Spot[] {
  const n = normalOf(f);
  return n[0] * away[0] + n[1] * away[1] + n[2] * away[2] < 0 ? [...f].reverse() : f;
}

function flat(n: Spot): [number, number] | 0 {
  const long = Math.hypot(...n) || 1;
  return n[2] / long > 0.7 ? 0 : [n[0] / long, n[1] / long];
}

export function boxFaces(middle: Spot, size: Spot, turn = 0): { f: Spot[]; n: [number, number] | 0 }[] {
  const [w, d, h] = [size[0] / 2, size[1] / 2, size[2] / 2];
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const put = (x: number, y: number, z: number): Spot => [middle[0] + x * c + y * s, middle[1] - x * s + y * c, middle[2] + z];
  const all: [Spot[], Spot][] = [
    [[put(-w, -d, h), put(w, -d, h), put(w, d, h), put(-w, d, h)], [0, 0, 1]],
    [[put(-w, d, h), put(w, d, h), put(w, d, -h), put(-w, d, -h)], [s, c, 0]],
    [[put(w, -d, h), put(-w, -d, h), put(-w, -d, -h), put(w, -d, -h)], [-s, -c, 0]],
    [[put(w, d, h), put(w, -d, h), put(w, -d, -h), put(w, d, -h)], [c, -s, 0]],
    [[put(-w, -d, h), put(-w, d, h), put(-w, d, -h), put(-w, -d, -h)], [-c, s, 0]],
  ];
  return all.map(([f, n]) => ({ f, n: flat(n) }));
}

function axisOf(axis: StudioSolid["axis"]): Spot {
  if (axis === undefined || axis === "y") return [0, 0, 1];
  if (axis === "x") return [1, 0, 0];
  if (axis === "z") return [0, 1, 0];
  const at = toBench(axis);
  const long = Math.hypot(...at) || 1;
  return [at[0] / long, at[1] / long, at[2] / long];
}

export function drumFaces(middle: Spot, axis: Spot, radius: number, long: number, around = sides): { f: Spot[]; n: [number, number] | 0 }[] {
  const aside: Spot = Math.abs(axis[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
  const u = normalOf([[0, 0, 0], axis, [axis[0] + aside[0], axis[1] + aside[1], axis[2] + aside[2]]]);
  const span = Math.hypot(...u) || 1;
  const p: Spot = [u[0] / span, u[1] / span, u[2] / span];
  const q = normalOf([[0, 0, 0], axis, [axis[0] + p[0], axis[1] + p[1], axis[2] + p[2]]]);
  const ring = (end: number) => Array.from({ length: around }, (_, i): Spot => {
    const a = (i / around) * 2 * Math.PI;
    return [0, 1, 2].map((k) => (middle[k] as number) + (axis[k] as number) * end + ((p[k] as number) * Math.cos(a) + (q[k] as number) * Math.sin(a)) * radius) as Spot;
  });
  const top = ring(long / 2);
  const foot = ring(-long / 2);
  const back: Spot = [-axis[0], -axis[1], -axis[2]];
  const out = [{ f: facing(top, axis), n: flat(axis) }, { f: facing(foot, back), n: flat(back) }];
  if (long < radius * 0.12) return out;
  for (let i = 0; i < around; i += 1) {
    const j = (i + 1) % around;
    const f = [top[i], top[j], foot[j], foot[i]] as Spot[];
    const away = [0, 1, 2].map((k) => ((top[i] as Spot)[k] as number) + ((foot[j] as Spot)[k] as number) - 2 * (middle[k] as number)) as Spot;
    out.push({ f: facing(f, away), n: flat(away) });
  }
  return out;
}

function toneOf(solid: StudioSolid, upright: boolean): string {
  const kind = (solid.part ?? "").replace(/\d+$/, "");
  if (solid.part === null) return "#8FA3BF";
  if (upright) return solid.role === "pipe" ? "media" : solid.role === "socket" || solid.role === "io" ? "metal" : solid.role === "label" ? "next" : (pcTones[kind] ?? bright(solid.colour));
  if (kind === "pico" && solid.role === "body") return "board";
  if (sensors.includes(kind) && solid.role === "body") return "sense";
  if (solid.role === "chip") return kind === "pico" ? "chip" : "metal";
  return roleTones[solid.role] ?? bright(solid.colour);
}

function empty(id: string): Group {
  return { id, faces: [], balls: [], runs: [], pads: [], min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
}

function reach(group: Group, at: Spot, by = 0): void {
  for (let k = 0; k < 3; k += 1) {
    group.min[k] = Math.min(group.min[k] as number, (at[k] as number) - by);
    group.max[k] = Math.max(group.max[k] as number, (at[k] as number) + by);
  }
}

function runOf(solid: StudioSolid): Run {
  const c = wireTones[solid.colour] ?? bright(solid.colour);
  return { id: solid.part ?? solid.id, c, dark: c === darkWire, path: (solid.path ?? []).map(toBench), w: solid.size[0] };
}

export function thinned(path: readonly Spot[], most: number): Spot[] {
  if (path.length <= most) return [...path];
  return Array.from({ length: most }, (_, i) => path[Math.round((i / (most - 1)) * (path.length - 1))] as Spot);
}

export function painted(solids: readonly StudioSolid[], upright = false, drop: readonly string[] = droppedRoles): Painted {
  const base = empty("base");
  const groups = new Map<string, Group>();
  const out: Painted = { base, groups: [], wires: [], holes: [], lines: [], upright };
  for (const solid of solids) {
    const { part, role, kind } = solid;
    if (role === "wire" || role === "cable") {
      const run = runOf(solid);
      if (run.path.length > 1) out.wires.push({ ...run, path: thinned(run.path, 24) });
      continue;
    }
    if (kind === "holes") {
      out.holes = (solid.spots ?? []).map(toBench);
      continue;
    }
    if (kind === "flat" && role === "rail") {
      const [x, y, z] = toBench(solid.at);
      out.lines.push({ c: solid.colour === "#d9382e" ? "bad" : "field", path: [[x - solid.size[0] / 2, y, z + 0.1], [x + solid.size[0] / 2, y, z + 0.1]] });
      continue;
    }
    if (kind === "flat" || kind === "decal" || drop.includes(role)) continue;
    const id = part ?? "base";
    const group = part === null ? base : (groups.get(id) ?? empty(id));
    if (part !== null) groups.set(id, group);
    const middle = toBench(solid.at);
    if (role === "pad") {
      group.pads.push([middle[0], middle[1], middle[2] + 0.2]);
      continue;
    }
    if (kind === "tube") {
      const run = runOf(solid);
      if (run.path.length > 1) group.runs.push({ ...run, path: thinned(run.path, 14) });
      for (const at of run.path) reach(group, at);
      continue;
    }
    const c = toneOf(solid, upright);
    const small = Math.max(...solid.size) < (upright ? 12 : 4.6);
    if (kind === "sphere" || kind === "half" || kind === "bulb") {
      const r = Math.max(...solid.size) / 2;
      group.balls.push({ b: middle, r, c, level: upright ? middle[1] - r : middle[2] - r, light: kind === "bulb" || role === "dome" || role === "lamp" });
      reach(group, middle, r);
      continue;
    }
    const drum = kind === "cylinder";
    const axis = axisOf(solid.axis);
    const long = solid.size[1];
    const size: Spot = [solid.size[0], solid.size[2], solid.size[1]];
    const made = drum ? drumFaces(middle, axis, solid.size[0] / 2, long, small ? 8 : sides) : boxFaces(middle, size, solid.turn ?? 0);
    const level = Math.min(...made.flatMap((one) => one.f.map((at) => at[upright ? 1 : 2] as number)));
    const glass = upright && id.startsWith("case");
    for (const one of made) {
      group.faces.push({ ...one, c, level, small, back: glass && (role === "tray" || role === "front" || role === "bottom" || role === "shroud"), glass });
      for (const at of one.f) reach(group, at);
    }
  }
  out.groups = [...groups.values()];
  for (const group of [base, ...out.groups]) levelled(group);
  return out;
}

function levelled(group: Group): void {
  const heights = [...new Set([...group.faces, ...group.balls].map((one) => Math.round(one.level * 2) / 2))].sort((a, b) => a - b);
  for (const one of [...group.faces, ...group.balls]) one.level = Math.min(18, heights.indexOf(Math.round(one.level * 2) / 2));
}

export type OutlineBox = { role: string; at: Vec; size: Vec };
export type OutlinePiece = { id: string; name: string; colour: string; boxes: OutlineBox[]; layers: { z: number; loops: number[][] }[]; high: number };
export type Outline = { size: Vec; pieces: OutlinePiece[]; bed?: number };
export const outlineTones: Readonly<Record<string, string>> = { wall: "case", floor: "case", lid: "case", rail: "case", hole: "line", round: "line", board: "board", metal: "metal", chip: "chip", sensor: "sense" };

export function outlined(outline: Outline): Painted {
  const [long, wide] = outline.size;
  const groups = outline.pieces.map((piece) => {
    const group = empty(piece.id);
    for (const box of piece.boxes) {
      const middle: Spot = [box.at[0] + box.size[0] / 2 - long / 2, wide / 2 - box.at[1] - box.size[1] / 2, box.at[2] + box.size[2] / 2];
      const glass = box.role === "wall" || box.role === "lid" || box.role === "floor";
      const shapes = box.role === "round" ? drumFaces(middle, [0, 0, 1], box.size[0] / 2, box.size[2], 20) : boxFaces(middle, [...box.size] as Spot);
      const open = box.role === "hole" || box.role === "round";
      for (const one of shapes) {
        for (const at of one.f) reach(group, at);
        if (open && one.n !== 0) continue;
        group.faces.push({ ...one, c: outlineTones[box.role] ?? "slab", level: box.at[2] + (open ? 0.6 : 0), small: Math.max(...box.size) < 4, back: false, glass });
      }
    }
    for (const layer of piece.layers) for (const loop of layer.loops) for (let i = 0; i < loop.length; i += 2) reach(group, layerSpot(outline, loop, i, layer.z));
    if (piece.layers.length > 0) group.min[2] = lowOf(piece);
    return group;
  });
  for (const group of groups) levelled(group);
  return { base: empty("base"), groups, wires: [], holes: [], lines: [], upright: false };
}

export function layerSpot(outline: Pick<Outline, "size">, loop: readonly number[], at: number, z: number): Spot {
  return [(loop[at] as number) - outline.size[0] / 2, outline.size[1] / 2 - (loop[at + 1] as number), z];
}

export function loopArea(loop: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < loop.length; i += 2) {
    const j = (i + 2) % loop.length;
    sum += (loop[i] as number) * (loop[j + 1] as number) - (loop[j] as number) * (loop[i + 1] as number);
  }
  return sum / 2;
}

const pcOut: Readonly<Record<string, number>> = { case: 0, fan: 60, board: 150, psu: 200, disk: 250, cpu: 290, mem: 330, gpu: 380, cool: 430 };

export function apartBy(painted: Painted, what: "circuit" | "pc" | "outline", size = 100): Map<string, Spot> {
  const out = new Map<string, Spot>();
  const many = painted.groups.length;
  painted.groups.forEach((group, index) => {
    if (what === "pc") out.set(group.id, [0, pcOut[group.id.replace(/\d+$/, "")] ?? 200, 0]);
    else if (what === "circuit") out.set(group.id, [0, 0, many < 2 ? 32 : 26 + (34 * index) / (many - 1)]);
    else out.set(group.id, [0, 0, index === 0 ? 0 : size * (0.16 + (0.52 * index) / Math.max(1, many - 1))]);
  });
  return out;
}

export function cornersOf(group: Pick<Group, "min" | "max">, by: Spot = [0, 0, 0]): Spot[] {
  if (!(group.max[0] >= group.min[0])) return [];
  return [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [0, 1, 2].map((k) => ((i >> k) & 1 ? (group.max[k] as number) : (group.min[k] as number)) + (by[k] as number)) as Spot);
}
