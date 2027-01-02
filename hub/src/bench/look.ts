import type { Look, LookFrame, Pen } from "../../wall-look-pen.js";
import { ease, lookTall, lookTheme, lookWide, mix } from "../../wall-look-pen.js";
import { boardDepth, boardWidth, sceneOf as boardOf } from "../circuits/board3d.js";
import { readCircuit, type Circuit } from "../circuits/model.js";
import { layoutSchematic, type SymbolNode } from "../circuits/schematic.js";
import { ampsWords } from "../circuits/units.js";
import { readBuild } from "../pc/model.js";
import { sceneOf as pcOf } from "../pc/scene3d.js";
import { buildOf, noPicture, noteWords, type Build } from "./build.js";
import { liveRests, liveShare, paintLive, stillWaiting } from "./live.js";
import { boardTall, targetOf, wideOf, type Box } from "./marks.js";
import { stripLeft, stripWide, type Drawer, type Strip } from "./need.js";
import { furthestFirst, slicesOf, type Slice } from "./order.js";
import { apartBy, boxFaces, cornersOf, droppedRoles, drumFaces, outlined, painted, toBench, wireNames, type Group, type Outline, type OutlinePiece, type Painted, type Run, type Spot } from "./paint.js";
import { leavePicture, paintPicture, pictureId, pictureLeft, pictureRests } from "./picture.js";
import { slab, towards } from "./slab.js";
import { noteOn, paintStrip, stripOf } from "./strip.js";
import { followLesson, paintRun, type Running } from "./running.js";
import { boundsNow, joinedOf, paintTogether, pieceInHand, togetherRests, type Joined } from "./together.js";

type Lit = { parts: string[]; joins: string[] };
type Draw = {
  thing: "circuit" | "pc" | "outline" | "diagram" | "picture" | "words" | "none";
  film?: boolean;
  id: string;
  key: number;
  circuit?: Circuit;
  build?: unknown;
  outline?: Outline;
  frame?: { running: boolean; parts: { id: string; state: string; light?: number; amps?: number; rgb?: number[] }[]; wires: { id: string; amps: number }[]; faults: { part: string }[] } | null;
  stale?: boolean;
  say?: string;
  apart: boolean;
  lit: Lit;
  placed: Lit;
  names: Record<string, string>;
  ends: [string, string] | null;
  foot: string[];
  listening: boolean;
  heard: string | null;
  steps: string[];
  at: number;
  walks?: { name: string; steps: number }[];
  run?: Running;
};
type Pixel = { part: string; index: number; at: Spot };
type Made = { pixels: Pixel[]; id: string; what: "circuit" | "pc" | "outline"; painted: Painted; apart: Map<string, Spot>; outline: Outline | null };
type View = { yaw: number; pitch: number; zoom: number };

export const room = { left: 716, right: 1808, top: 196, bottom: 884 };
export const labelColumn = 1480;
export const fadeWide = 90;
const leastWide = 84;
const changeSeconds = 1.3;
const scenesKept = 3;
const homes: Record<Made["what"], { yaw: number; pitch: number; apartYaw: number; apartPitch: number }> = {
  circuit: { yaw: -0.42, pitch: 0.6, apartYaw: -0.42, apartPitch: 0.5 },
  pc: { yaw: -0.46, pitch: 0.24, apartYaw: -0.84, apartPitch: 0.42 },
  outline: { yaw: 0.61, pitch: 0.56, apartYaw: 0.61, apartPitch: 0.5 },
};

export const plainPiece = "#8c97a3";
export const bedSquare = 10;
const pieceTones: readonly string[] = ["media", "jarvis", "civic", "watch", "next", "field"];

function made(draw: Draw): Made | null {
  if (draw.thing === "circuit") {
    const read = readCircuit(draw.circuit);
    if (!("circuit" in read)) return null;
    const solids = boardOf(read.circuit);
    const scene = painted(solids);
    const pixels = solids.flatMap((solid): Pixel[] => (solid.role === "pixel" && solid.part !== null ? [{ part: solid.part, index: solid.index ?? 0, at: toBench(solid.at) }] : []));
    return { pixels, id: draw.id, what: "circuit", painted: scene, apart: apartBy(scene, "circuit"), outline: null };
  }
  if (draw.thing === "pc") {
    const read = readBuild(draw.build);
    if (!("build" in read)) return null;
    const scene = painted(pcOf(read.build).solids, true);
    return { pixels: [], id: draw.id, what: "pc", painted: scene, apart: apartBy(scene, "pc"), outline: null };
  }
  if (draw.thing === "outline" && isOutline(draw.outline)) {
    const scene = outlined(draw.outline);
    return { pixels: [], id: draw.id, what: "outline", painted: scene, apart: apartBy(scene, "outline", Math.max(...draw.outline.size)), outline: draw.outline };
  }
  return null;
}

function numbers(value: unknown, count: number): boolean {
  return Array.isArray(value) && (count < 0 || value.length === count) && value.every((one) => typeof one === "number" && Number.isFinite(one));
}

export function isOutline(value: unknown): value is Outline {
  if (typeof value !== "object" || value === null) return false;
  const { size, pieces } = value as Outline;
  if (!numbers(size, 3) || !Array.isArray(pieces) || pieces.length < 1 || pieces.length > 40) return false;
  return pieces.every((piece) => typeof piece.id === "string" && typeof piece.colour === "string" && Array.isArray(piece.boxes) && piece.boxes.length <= 60 && piece.boxes.every((box) => typeof box.role === "string" && numbers(box.at, 3) && numbers(box.size, 3)) && Array.isArray(piece.layers) && piece.layers.length <= 400 && piece.layers.every((layer) => Number.isFinite(layer.z) && Array.isArray(layer.loops) && layer.loops.every((loop) => numbers(loop, -1) && loop.length % 2 === 0)));
}

function isLit(value: unknown): value is Lit {
  if (typeof value !== "object" || value === null) return false;
  const { parts, joins } = value as Lit;
  return [parts, joins].every((list) => Array.isArray(list) && list.every((one) => typeof one === "string"));
}

export function isDraw(value: unknown): value is Draw {
  if (typeof value !== "object" || value === null) return false;
  const draw = value as Draw;
  if (draw.thing === "none") return Array.isArray(draw.walks) && draw.walks.every((one) => typeof one.name === "string" && Number.isInteger(one.steps));
  if (draw.thing === "picture") return pictureId(draw) !== null;
  if (!["circuit", "pc", "outline", "diagram", "words"].includes(draw.thing) || typeof draw.id !== "string" || !Number.isFinite(draw.key)) return false;
  if (typeof draw.apart !== "boolean" || !isLit(draw.lit) || !isLit(draw.placed) || typeof draw.names !== "object" || draw.names === null || !Array.isArray(draw.foot) || !Array.isArray(draw.steps)) return false;
  return draw.thing !== "words" || typeof draw.say === "string";
}

export function screenBox(pen: Pen, spots: readonly Spot[]): [number, number, number, number] {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const spot of spots) {
    const [x, y] = pen.project(spot);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

export function framed(pen: Pen, spots: readonly Spot[], view: View, box: [number, number, number, number]): void {
  pen.camera(view.yaw, view.pitch, 1, 0, 0);
  const [x0, y0, x1, y1] = screenBox(pen, spots);
  const wide = Math.max(1e-6, x1 - x0);
  const tall = Math.max(1e-6, y1 - y0);
  const size = Math.min((box[2] - box[0]) / wide, (box[3] - box[1]) / tall) * view.zoom;
  pen.camera(view.yaw, view.pitch, size, (box[0] + box[2]) / 2 - ((x0 + x1) / 2) * size, (box[1] + box[3]) / 2 - ((y0 + y1) / 2) * size);
}

export type Label = { x: number; y: number };

export function endSpots(a: Label, b: Label, path: readonly Label[], wide: readonly [number, number], bounds: [number, number, number, number]): [Label, Label] {
  const tries = [[-150, -120], [150, -120], [-150, 120], [150, 120], [0, -150], [0, 150], [-230, 0], [230, 0], [-260, -170], [260, -170], [-260, 170], [260, 170]];
  const taken: { x: number; y: number; w: number }[] = [];
  const place = (from: Label, other: Label, w: number): Label => {
    let best: Label = { x: Math.min(bounds[2] - w / 2, Math.max(bounds[0] + w / 2, from.x)), y: Math.min(bounds[3] - 28, Math.max(bounds[1] + 28, from.y - 100)) };
    let most = -Infinity;
    for (const [dx, dy] of tries as [number, number][]) {
      const at = { x: from.x + dx, y: from.y + dy };
      if (at.x - w / 2 < bounds[0] || at.x + w / 2 > bounds[2] || at.y - 28 < bounds[1] || at.y + 28 > bounds[3]) continue;
      const clear = (p: Label) => Math.max(Math.abs(p.x - at.x) - w / 2, Math.abs(p.y - at.y) - 28);
      let score = Math.min(90, clear(other), ...path.map(clear));
      for (const one of taken) if (Math.abs(one.x - at.x) < (one.w + w) / 2 + 24 && Math.abs(one.y - at.y) < 64) score = -1000;
      score -= Math.hypot(dx, dy) / 14;
      if (score > most) {
        most = score;
        best = at;
      }
    }
    taken.push({ ...best, w });
    return best;
  };
  const first = place(a, b, wide[0]);
  return [first, place(b, a, wide[1])];
}

export function spaced(ys: readonly number[], gap: number, top: number, bottom: number): number[] {
  const order = ys.map((y, index) => ({ y, index })).sort((a, b) => a.y - b.y);
  const out = [...ys];
  let last = top - gap;
  for (const one of order) {
    one.y = Math.max(one.y, last + gap);
    last = one.y;
  }
  let next = bottom + gap;
  for (const one of [...order].reverse()) {
    one.y = Math.min(one.y, next - gap);
    next = one.y;
    out[one.index] = one.y;
  }
  return out;
}

const state = {
  scenes: new Map<string, Made | null>(),
  sceneFor: null as unknown,
  key: "",
  before: null as { made: Made; draw: Draw } | null,
  now: null as Draw | null,
  changedAt: -Infinity,
  view: null as View | null,
  viewAt: 0,
  turnedAt: -Infinity,
  turned: "",
  layer: null as HTMLCanvasElement | null,
  layerKey: "",
  camera: "",
  movedAt: -Infinity,
  cost: 0,
  drift: 0,
  driftAt: 0,
};

const shapes = new WeakMap<object, unknown>();

function shapeOf(outline: Outline): unknown {
  if (!shapes.has(outline)) shapes.set(outline, JSON.stringify([outline.size, outline.bed ?? 0, outline.pieces]));
  return shapes.get(outline);
}

function sceneFor(draw: Draw): Made | null {
  const from = JSON.stringify([draw.thing, draw.id, draw.circuit ?? (draw.thing === "pc" ? draw.build : null) ?? null, isOutline(draw.outline) ? shapeOf(draw.outline) : null]);
  state.sceneFor = from;
  const kept = state.scenes.has(from) ? (state.scenes.get(from) as Made | null) : made(draw);
  state.scenes.delete(from);
  state.scenes.set(from, kept);
  if (state.scenes.size > scenesKept) state.scenes.delete([...state.scenes.keys()][0] as string);
  return kept;
}

function turnedView(f: LookFrame): { yaw: number; tip: number; zoom: number } {
  const look = f.look;
  return { yaw: f.spin - ((look?.yaw ?? 0) * Math.PI) / 180, tip: (((look?.pitch ?? 32) - 32) * Math.PI) / 180, zoom: look?.zoom ?? 1 };
}

function viewNow(f: LookFrame, what: Made["what"], apart: number, t: number, flat = 0, own: { sways: number; pitch: number } | null = null): View {
  const home = homes[what];
  const turned = turnedView(f);
  const key = JSON.stringify(turned);
  if (key !== state.turned) {
    state.turned = key;
    state.turnedAt = t;
  }
  const quiet = f.still || t - state.turnedAt < 10 || state.cost > 9;
  const wait = Math.max(0, Math.min(0.2, t - state.driftAt));
  state.driftAt = t;
  if (!quiet) state.drift += wait;
  const sway = f.still || flat > 0 ? 0 : (own?.sways ?? 0.07) * Math.sin(state.drift * 0.32);
  const want = flat > 0 ? { yaw: 0, pitch: 1.5, zoom: 1 } : { yaw: mix(home.yaw, home.apartYaw, apart) + turned.yaw, pitch: Math.max(0.09, Math.min(1.48, (own?.pitch ?? mix(home.pitch, home.apartPitch, apart)) + turned.tip)), zoom: turned.zoom };
  const was = state.view;
  const passed = t - state.viewAt;
  state.viewAt = t;
  if (was === null || f.still || passed > 1 || passed < 0) state.view = want;
  else {
    const by = 1 - Math.exp(-passed / 0.12);
    let gap = want.yaw - was.yaw;
    gap -= Math.round(gap / (2 * Math.PI)) * 2 * Math.PI;
    state.view = { yaw: was.yaw + gap * by, pitch: mix(was.pitch, want.pitch, by), zoom: mix(was.zoom, want.zoom, by) };
    if (Math.abs(gap) < 0.002) state.view.yaw = want.yaw;
    if (Math.abs(state.view.pitch - want.pitch) < 0.002) state.view.pitch = want.pitch;
    if (Math.abs(state.view.zoom - want.zoom) < 0.002) state.view.zoom = want.zoom;
  }
  return { ...state.view, yaw: state.view.yaw + sway };
}

type Look3 = { draw: Draw; was: Draw | null; e: number; apart: number; wasApart: number; a: number };

function presence(list: "parts" | "joins", id: string, s: Look3): number {
  const on = s.draw.placed[list].includes(id) ? 1 : 0;
  const before = s.was === null ? on : s.was.placed[list].includes(id) ? 1 : 0;
  return mix(before, on, s.e);
}

function focus(list: "parts" | "joins", id: string, s: Look3): number {
  const shade = (draw: Draw) => (draw.run !== undefined || draw.lit.parts.length + draw.lit.joins.length === 0 || draw.lit[list].includes(id) ? 1 : 0);
  return s.was === null ? shade(s.draw) : mix(shade(s.was), shade(s.draw), s.e);
}

function offsetOf(made: Made, id: string, apart: number): Spot {
  const by = made.apart.get(id) ?? [0, 0, 0];
  return [by[0] * apart, by[1] * apart, by[2] * apart];
}

function moved(at: Spot, by: Spot): Spot {
  return [at[0] + by[0], at[1] + by[1], at[2] + by[2]];
}

function addGroup(pen: Pen, group: Group, rank: number, by: Spot, a: number, bold: number, flip: boolean, glass: boolean, quick: boolean): void {
  for (const face of group.faces) {
    if (quick && face.small) continue;
    const seen = face.glass ? (face.back ? 0.8 : glass ? 0.34 : 0.5) : 1;
    const level = face.glass && !face.back ? 19 : flip ? 18 - face.level : face.level;
    pen.face(face.f.map((at) => moved(at, by)), face.c, { L: rank + level * 0.05, a: a * mix(0.42, 1, bold), ...(face.n === 0 ? {} : { n: face.n }), ...(face.glass ? { see: seen * 0.55, fl: 0.55, ed: face.back ? 0.7 : 0.8 } : {}), ...(face.small ? { bare: 1, nb: 1 } : {}) });
  }
  for (const ball of group.balls) pen.ball(moved(ball.b, by), ball.r, ball.c, { L: rank + ball.level * 0.05, a: a * mix(0.42, 1, bold) });
  for (const run of group.runs) pen.wire(run.path.map((at) => moved(at, by)), run.dark ? "#77839A" : run.c, 3, { L: rank + 0.9, a: a * 0.8 * mix(0.42, 1, bold), plain: 1 });
}

function wireLine(pen: Pen, run: Run, share: number, w: number, a: number): void {
  if (share <= 0.01 || a <= 0.01) return;
  const upTo = Math.max(1, share * (run.path.length - 1));
  const path = run.path.slice(0, Math.floor(upTo) + 1).map((at) => pen.project(at));
  const rest = upTo - Math.floor(upTo);
  const from = run.path[Math.floor(upTo)];
  const to = run.path[Math.floor(upTo) + 1];
  if (rest > 0 && from !== undefined && to !== undefined) path.push(pen.project([mix(from[0], to[0], rest), mix(from[1], to[1], rest), mix(from[2], to[2], rest)]));
  if (run.dark) {
    pen.line(path, "#8A97A5", w + 4, a, { flat: 1 });
    pen.line(path, run.c, w, a, { flat: 1 });
  } else pen.line(path, run.c, w, a, w > 6 ? {} : { flat: 1 });
}

function ground(pen: Pen, box: [number, number, number, number], a: number, z: number, step: number): void {
  for (let x = box[0]; x <= box[2] + 0.01; x += step) pen.line([pen.project([x, box[1], z]), pen.project([x, box[3], z])], "grid", 1, a, { flat: 1 });
  for (let y = box[1]; y <= box[3] + 0.01; y += step) pen.line([pen.project([box[0], y, z]), pen.project([box[2], y, z])], "grid", 1, a, { flat: 1 });
}

function toneOf(outline: Outline, index: number): string {
  const colour = outline.pieces[index]?.colour ?? plainPiece;
  return colour === plainPiece && outline.pieces.length > 1 ? (pieceTones[index % pieceTones.length] as string) : lift(colour);
}

type Laid = Slice & { by: Spot; tone: string; a: number; near: number };

function layered(pen: Pen, made: Made, s: Look3, quick: boolean): void {
  const outline = made.outline;
  if (outline === null) return;
  const toward = towards(pen);
  const boxes = made.painted.groups.flatMap((group) => {
    const index = outline.pieces.findIndex((piece) => piece.id === group.id);
    const by = offsetOf(made, group.id, s.apart);
    return (outline.pieces[index]?.layers.length ?? 0) === 0 ? [] : [{ id: group.id, index, by, min: moved(group.min, by), max: moved(group.max, by) }];
  });
  for (const together of furthestFirst(boxes, toward)) {
    const slices = boxes.filter((one) => together.includes(one.id)).flatMap(({ id, index, by, min, max }): Laid[] => {
      const piece = outline.pieces[index] as OutlinePiece;
      const tone = toneOf(outline, index);
      const near = (min[0] + max[0]) * toward[0] + (min[1] + max[1]) * toward[1];
      return slicesOf(piece, quick).map((slice) => ({ ...slice, by, tone, a: s.a * mix(0.3, 1, focus("parts", id, s)), near }));
    });
    if (together.length > 1) slices.sort((one, other) => one.z + one.by[2] - other.z - other.by[2] || one.near - other.near);
    for (const slice of slices) slab(pen, { at: [slice.by[0] - outline.size[0] / 2, -slice.by[1] - outline.size[1] / 2, slice.by[2]], tilt: { axis: "x", quarters: 0 }, yaw: 0, middle: [0, 0, 0] }, slice, slice.tone, slice.a, quick);
  }
}

function lift(hex: string): string {
  const rgb = [1, 3, 5].map((from) => parseInt(hex.slice(from, from + 2), 16));
  const most = Math.max(...rgb, 1);
  return most < 70 ? "#5F6975" : `#${rgb.map((one) => Math.min(255, Math.round((one * Math.max(190, most)) / most)).toString(16).padStart(2, "0")).join("")}`;
}

function solid(pen: Pen, made: Made, s: Look3, quick: boolean): void {
  const { painted: scene } = made;
  const flip = made.what === "pc" && pen.view.c < 0;
  const whole = 1 - ease(pen.scatter * 1.5);
  pen.begin();
  addGroup(pen, scene.base, 0, [0, 0, 0], s.a, focus("parts", "base", { ...s, draw: { ...s.draw, lit: { parts: [], joins: [] } }, was: null }), flip, false, quick);
  pen.end(1);
  if (scene.holes.length > 0) {
    const k = pen.k;
    k.fillStyle = "#0A0C12";
    k.globalAlpha = 0.6 * s.a * whole;
    const r = Math.max(1.6, pen.view.S * 0.24);
    for (const [index, hole] of scene.holes.entries()) {
      if (quick && index % 3 !== 0) continue;
      const [x, y] = pen.project(hole);
      k.fillRect(x - r, y - r * 0.6, r * 2, r * 1.2);
    }
    k.globalAlpha = 1;
  }
  for (const line of scene.lines) pen.line(line.path.map((at) => pen.project(at)), line.c, 2, 0.6 * s.a * whole, { flat: 1 });
  const placed = scene.groups.map((group) => ({ group, there: presence("parts", group.id, s) })).filter((one) => one.there > 0.01);
  if (s.apart > 0.05 && made.what !== "pc") {
    for (const { group, there } of placed) {
      const by = offsetOf(made, group.id, s.apart);
      if (by[2] < 1) continue;
      for (const [x, y] of [[group.min[0], group.max[1]], [group.max[0], group.max[1]], [group.max[0], group.min[1]]] as [number, number][]) pen.line([pen.project([x, y, group.min[2]]), pen.project([x, y, group.min[2] + by[2]])], "ghost", 1.6, 0.35 * s.apart * there * s.a, { flat: 1 });
    }
  }
  const deep = (group: Group) => {
    const by = offsetOf(made, group.id, s.apart);
    if (made.what === "pc") return (flip ? -1 : 1) * (group.id.startsWith("case") ? -1000 : group.min[1] + by[1]);
    if (made.what === "outline") return group.min[2] + by[2];
    return pen.project([(group.min[0] + group.max[0]) / 2, (group.min[1] + group.max[1]) / 2, 0])[2] + by[2] * 0.01;
  };
  pen.begin();
  placed.sort((p, q) => deep(p.group) - deep(q.group)).forEach(({ group, there }, index) => {
    const drop: Spot = made.what === "circuit" ? [0, 0, (1 - there) * 26] : made.what === "pc" ? [0, (1 - there) * 160, 0] : [0, 0, (1 - there) * 30];
    addGroup(pen, group, 1 + index, moved(offsetOf(made, group.id, s.apart), drop), there * s.a, focus("parts", group.id, s), flip, s.apart < 0.5, quick);
  });
  pen.end(1);
  for (const { group, there } of placed) {
    const by = offsetOf(made, group.id, s.apart);
    const k = pen.k;
    const r = Math.max(1.6, pen.view.S * 0.62);
    for (const pad of group.pads) {
      const [x, y] = pen.project(moved(pad, by));
      k.globalAlpha = there * s.a * whole * mix(0.4, 1, focus("parts", group.id, s));
      k.fillStyle = "#0A0A0E";
      k.strokeStyle = "#FFD98A";
      k.lineWidth = 1.5;
      k.beginPath();
      k.ellipse(x, y, r, Math.max(1, r * pen.view.p), 0, 0, 7);
      k.fill();
      k.stroke();
    }
    k.globalAlpha = 1;
  }
  layered(pen, made, s, quick);
}

function wires(pen: Pen, made: Made, s: Look3): void {
  const gone = 1 - ease(s.apart * 2.5);
  const whole = 1 - ease(pen.scatter * 1.5);
  for (const run of made.painted.wires) {
    if (s.draw.lit.joins.includes(run.id)) continue;
    const there = presence("joins", run.id, s);
    wireLine(pen, run, 1, made.what === "pc" ? 3.4 : 4.4, there * gone * whole * s.a * mix(0.5, 0.95, focus("joins", run.id, s)));
  }
}

function clipped(pen: Pen, run: () => void, [x, y, X, Y]: Box = [700, 180, 1824, 900]): void {
  const k = pen.k;
  k.save();
  k.beginPath();
  k.rect(x, y, X - x, Y - y);
  k.clip();
  run();
  k.restore();
}

function lit(pen: Pen, f: LookFrame, made: Made, s: Look3, tags: readonly Tag[]): void {
  const { draw } = s;
  const whole = (1 - ease(pen.scatter * 1.5)) * s.a;
  const g = ease((s.e - 0.25) / 0.75) * whole;
  const flat = 1 - ease(s.apart * 2.5);
  const runs = made.painted.wires.filter((run) => draw.lit.joins.includes(run.id));
  for (const run of runs) {
    const new1 = s.was !== null && !s.was.placed.joins.includes(run.id);
    wireLine(pen, run, new1 ? s.e : 1, made.what === "pc" ? 6 : 8, flat * whole);
    if (f.still || s.e < 0.98) continue;
    const spot = run.path[Math.floor(((f.t * 0.45) % 1) * run.path.length)];
    if (spot === undefined) continue;
    const [x, y] = pen.project(spot);
    pen.lamp(x, y, 34, run.dark ? "#C9D3E6" : run.c, flat * whole);
  }
  const bounds: [number, number, number, number] = [room.left + 8, room.top, room.right - 8, floorOf(pen, draw, 26, room.bottom)];
  const run = runs[0];
  if (run !== undefined && draw.ends !== null && made.what === "circuit") {
    const path = run.path.map((at) => pen.project(at)).map(([x, y]) => ({ x, y }));
    const a = path[0] as Label;
    const b = path[path.length - 1] as Label;
    const ink = run.dark ? "#C9D3E6" : run.c;
    const [first, second] = draw.ends;
    const spots = endSpots(a, b, path, [pen.wide(first, 44, 700), pen.wide(second, 44, 700)], bounds);
    [a, b].forEach((at, index) => {
      const to = spots[index] as Label;
      const words = draw.ends?.[index] ?? "";
      if (at.x < bounds[0] || at.x > bounds[2] || at.y < bounds[1] || at.y > bounds[3]) return;
      pen.lock(at.x, at.y, 52, 44, ink, g, g);
      const dx = to.x - at.x;
      const dy = to.y - at.y;
      const far = Math.hypot(dx, dy) || 1;
      if (far > 90) pen.line([[at.x + (dx / far) * 34, at.y + (dy / far) * 34], [to.x - (dx / far) * Math.min(far / 3, 70), to.y - Math.sign(dy) * 30]], ink, 2.4, g, { flat: 1 });
      pen.text(words, to.x, to.y, 44, ink, g, "center", 700);
    });
  }
  if (runs.length > 0 && made.what === "circuit") return;
  for (const group of made.painted.groups) {
    if (!draw.lit.parts.includes(group.id) || draw.apart) continue;
    const box = screenBox(pen, cornersOf(group, offsetOf(made, group.id, s.apart)));
    const [cx, cy] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
    if (cx < bounds[0] || cx > bounds[2] || cy < bounds[1] || cy > bounds[3]) continue;
    pen.lock(cx, cy, Math.min(room.right - room.left, box[2] - box[0] + 36), box[3] - box[1] + 34, "jarvis", g, g);
    const name = draw.names[group.id];
    if (name === undefined) continue;
    const words = pen.clip(name, 520, 42, 700);
    const half = pen.wide(words, 42, 700) / 2;
    const above = box[1] - 58 > bounds[1] + 20;
    const across = Math.max(bounds[0] + half, Math.min(bounds[2] - half, cx));
    pen.text(words, across, above ? clearOf(tags, across, box[1] - 52, half, bounds[1] + 30) : Math.min(bounds[3] - 24, box[3] + 56), 42, lookTheme.ink, g, "center", 700);
  }
}

function names(pen: Pen, made: Made, s: Look3): void {
  const g = ease((s.apart - 0.4) / 0.6) * (1 - ease(pen.scatter * 1.5)) * s.a;
  if (g <= 0.01 || !s.draw.apart) return;
  const all = made.painted.groups.filter((group) => s.draw.names[group.id] !== undefined).map((group) => {
    const box = screenBox(pen, cornersOf(group, offsetOf(made, group.id, s.apart)));
    return { name: s.draw.names[group.id] as string, x: box[2], y: (box[1] + box[3]) / 2 };
  });
  const ys = spaced(all.map((one) => one.y), Math.min(64, 640 / Math.max(1, all.length)), 230, 850);
  all.forEach((one, index) => {
    const y = ys[index] as number;
    pen.line([[Math.min(one.x + 6, labelColumn - 40), one.y], [labelColumn - 26, y], [labelColumn - 12, y]], "#8A97A5", 2, g * 0.9, { flat: 1 });
    pen.text(pen.clip(one.name, room.right - labelColumn, 34, 600), labelColumn, y, 34, lookTheme.ink, g, "left", 600);
  });
}

const runRoom = 60;

function tagAt(pen: Pen, pixels: Pixel[], x: number, y: number): [number, number] {
  if (pixels.length === 0) return [x, y];
  const spots = pixels.map((pixel) => pen.project(pixel.at));
  const [xs, ys] = [spots.map((spot) => spot[0]), spots.map((spot) => spot[1])];
  return [(Math.min(...xs) + Math.max(...xs)) / 2, Math.min(...ys) - 26];
}

type Tag = { x: number; y: number; half: number };

export function clearOf(tags: readonly Tag[], x: number, y: number, half: number, top: number): number {
  let at = y;
  for (const tag of [...tags].sort((one, two) => two.y - one.y)) if (Math.abs(tag.x - x) < tag.half + half + 14 && Math.abs(tag.y - at) < 44) at = tag.y - 48;
  return at < top ? y : at;
}

function working(pen: Pen, f: LookFrame, group: Group, made: Made, part: NonNullable<Draw["frame"]>["parts"][number], box: [number, number, number, number], a: number): Tag | null {
  const [x, y] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  const turn = f.still ? 0 : f.t * 9;
  if (part.state === "pressed") {
    pen.lock(x, y, box[2] - box[0] + 26, box[3] - box[1] + 26, "next", a, 1);
    pen.lamp(x, y, 70, "next", a * 0.7);
  } else if (part.state === "spinning") for (let q = 0; q < 3; q += 1) pen.arc(x, y, (box[2] - box[0]) * 0.34, turn + q * 2.1, turn + q * 2.1 + 1.2, "watch", 5, a);
  else if (part.state === "sounding") for (let q = 0; q < 3; q += 1) pen.arc(x, y, 34 + q * 22, -0.9, 0.9, "next", 5, a * (f.still || (f.t * 5) % 3 > q ? 0.95 : 0.25));
  const pixels = made.pixels.filter((pixel) => pixel.part === part.id);
  if (part.rgb !== undefined) for (const pixel of pixels) {
    const [r = 0, g = 0, b = 0] = part.rgb.slice(pixel.index * 3, pixel.index * 3 + 3);
    const most = Math.max(r, g, b);
    if (most < 2) continue;
    const [px, py] = pen.project(pixel.at);
    const tone = `#${[r, g, b].map((one) => Math.round((one * 15) / most).toString(16).repeat(2)).join("")}`;
    const bright = Math.sqrt(most / 255);
    pen.lamp(px, py, 26 + 34 * bright, tone, a * (0.45 + 0.55 * bright));
    pen.lamp(px, py, 12, "#FFFFFF", a * 0.6 * bright);
  }
  const amps = Math.abs(part.amps ?? 0);
  const kind = group.id.replace(/\d+$/, "");
  if (!["led", "mot", "bz", "px"].includes(kind) || amps < 0.00005 || part.state === "burnt") return null;
  const words = ampsWords(amps);
  const [tx, ty] = tagAt(pen, pixels, x, box[1] - 20);
  pen.text(words, tx, ty, 30, lookTheme.ink, a, "center", 700);
  return { x: tx, y: ty, half: pen.wide(words, 30, 700) / 2 };
}

function live(pen: Pen, f: LookFrame, made: Made, s: Look3): Tag[] {
  const frame = s.draw.frame;
  const tags: Tag[] = [];
  if (!frame || made.what !== "circuit" || s.apart > 0.3) return tags;
  const a = (1 - ease(pen.scatter * 1.5)) * s.a;
  const wrong = new Set(frame.faults.map((one) => one.part));
  for (const part of frame.parts) {
    const group = made.painted.groups.find((one) => one.id === part.id);
    if (group === undefined) continue;
    const box = screenBox(pen, cornersOf(group));
    const [x, y] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
    const tag = s.draw.run === undefined ? null : working(pen, f, group, made, part, box, a);
    if (tag !== null) tags.push(tag);
    if (wrong.has(part.id) || part.state === "burnt" || part.state === "smoking") pen.lock(x, y, box[2] - box[0] + 34, box[3] - box[1] + 34, "bad", a, 1);
    else if ((part.light ?? 0) > 0.02) for (const ball of group.balls) {
      const [bx, by] = pen.project(ball.b);
      pen.lamp(bx, by, 30 + 70 * (part.light ?? 0), ball.c, a * Math.min(1, 0.35 + (part.light ?? 0)));
    }
  }
  if (!frame.running || s.draw.stale === true || f.still) return tags;
  const amps = new Map(frame.wires.map((one) => [one.id, one.amps]));
  made.painted.wires.filter((run) => Math.abs(amps.get(run.id) ?? 0) > 0.0005).slice(0, 14).forEach((run) => {
    const back = (amps.get(run.id) ?? 0) < 0;
    for (let i = 0; i < 2; i += 1) {
      const u = (f.t * 0.5 + i / 2) % 1;
      const at = run.path[Math.floor((back ? 1 - u : u) * (run.path.length - 1))];
      if (at === undefined) continue;
      const [x, y] = pen.project(at);
      pen.lamp(x, y, 16, "#FFFFFF", a * 0.8);
    }
  });
  return tags;
}

type Foot = { lines: string[]; size: number; top: number };

export function footOf(pen: Pick<Pen, "wrap">, draw: Pick<Draw, "foot">): Foot {
  const at = (size: number) => draw.foot.flatMap((words) => pen.wrap(words, 1070, size, 4, 500, true));
  const wide = at(30);
  const [size, lines] = wide.length > 3 ? [28, at(28)] : [30, wide];
  return { lines, size, top: 886 - lines.length * (size + 8) };
}

const heardWide = 270;

function bottomOf(pen: Pen, draw: Draw): number {
  return draw.foot.length > 0 ? pen.keep(`foot${draw.foot.join("|")}`, () => footOf(pen, draw).top) : 896;
}

function stripIn(pen: Pen, draw: Draw): Strip | null {
  const build = draw.thing === "words" || draw.apart ? null : buildOf(draw);
  return build === null ? null : stripOf(pen, build, bottomOf(pen, draw), draw.listening || draw.heard !== null ? heardWide : 0);
}

function floorOf(pen: Pen, draw: Draw, gap: number, none: number): number {
  const strip = stripIn(pen, draw);
  return strip !== null ? strip.top - (gap > 30 ? 34 : 16) : draw.foot.length > 0 ? footOf(pen, draw).top - gap : none;
}

function foot(pen: Pen, f: LookFrame, draw: Draw, a: number): void {
  if (a <= 0.01) return;
  const { lines, size, top } = footOf(pen, draw);
  lines.forEach((line, index) => pen.text(line, 1262, top + (index + 0.4) * (size + 8), size, lookTheme.ink, a * 0.92, "center", 500, true));
  if (!draw.listening && draw.heard === null) return;
  const strip = stripIn(pen, draw);
  const [x, y] = strip === null ? [1716, 262] : [1690, strip.top + strip.tall / 2 + 12];
  const c = draw.heard === null ? "soft" : "watch";
  for (let q = 0; q < 3; q += 1) pen.arc(x, y, 26 + q * 24, 3.9, 5.5, c, 5, a * (f.still || draw.heard !== null || (f.t * 1.2) % 4 > q ? 0.95 : 0.25));
  pen.arc(x, y, 7, 0, 6.3, c, 8, a);
  pen.text(draw.heard === null ? "Listening for it" : `Heard at ${draw.heard}`, x + 92, y + 44, 30, c, a, "right", 600);
}

function words(pen: Pen, draw: Draw, a: number): void {
  const share = draw.steps.length > 1 ? draw.at / (draw.steps.length - 1) : 0;
  const size = (draw.say ?? "").length > 150 ? 44 : 50;
  const lines = pen.wrap(draw.say ?? "", 980, size, 8, 600);
  const tall = lines.length * size * 1.34;
  const top = 560 - (tall + 190) / 2;
  pen.lamp(1262, 520, 520, "jarvis", 0.1 * a);
  if (draw.at > 0 && draw.steps.length > 1) {
    pen.clockRing(1262, top + 62, 62, share, "next", a);
    pen.text(String(draw.at), 1262, top + 66, 60, lookTheme.ink, a, "center", 700);
  }
  lines.forEach((line, index) => pen.text(line, 1262, top + 190 + (index + 0.5) * size * 1.34, size, lookTheme.ink, a, "center", 600));
}

type Ink = { fill: string; stroke: string; width: number };

function symbol(k: CanvasRenderingContext2D, node: SymbolNode, ink: Ink, litId: string | null, inside: boolean, called: Record<string, string>): void {
  const id = node.attrs["data-id"];
  const here = inside || (typeof id === "string" && id === litId);
  const read = (name: string, was: string) => (node.attrs[name] === undefined ? was : String(node.attrs[name]));
  const next: Ink = { fill: read("fill", ink.fill), stroke: read("stroke", ink.stroke), width: Number(node.attrs["stroke-width"] ?? ink.width) };
  const alpha = Number(node.attrs.opacity ?? 1);
  if (alpha <= 0) return;
  const colour = (from: string) => (here && from !== "none" ? "#FFC857" : from);
  k.lineWidth = next.width;
  k.lineCap = k.lineJoin = "round";
  const put = (path: Path2D) => {
    if (next.fill !== "none") {
      k.fillStyle = colour(next.fill);
      k.fill(path);
    }
    if (next.stroke !== "none") {
      k.strokeStyle = colour(next.stroke);
      k.stroke(path);
    }
  };
  if (node.tag === "path") put(new Path2D(String(node.attrs.d ?? "")));
  else if (node.tag === "polygon") put(new Path2D(`M${String(node.attrs.points ?? "").trim().split(/\s+/).join("L")}Z`));
  else if (node.tag === "circle") {
    const path = new Path2D();
    path.arc(Number(node.attrs.cx), Number(node.attrs.cy), Number(node.attrs.r), 0, 7);
    put(path);
  } else if (node.tag === "text" && node.text !== null) {
    k.font = `600 ${Number(node.attrs["font-size"] ?? 20)}px ${lookTheme.font}`;
    k.textAlign = node.attrs["text-anchor"] === "middle" ? "center" : node.attrs["text-anchor"] === "end" ? "right" : "left";
    k.textBaseline = "middle";
    k.fillStyle = colour(next.fill === "none" ? lookTheme.ink : next.fill);
    k.fillText(called[node.text.toLowerCase()] ?? node.text, Number(node.attrs.x), Number(node.attrs.y));
  }
  for (const kid of node.kids) symbol(k, kid, next, litId, here, called);
}

const laid = { key: "", drawn: null as ReturnType<typeof layoutSchematic> | null };

function layoutOf(circuit: Circuit): ReturnType<typeof layoutSchematic> {
  const key = JSON.stringify(circuit);
  if (laid.drawn === null || laid.key !== key) Object.assign(laid, { key, drawn: layoutSchematic(circuit) });
  return laid.drawn as ReturnType<typeof layoutSchematic>;
}

function diagram(pen: Pen, draw: Draw, a: number): void {
  const read = readCircuit(draw.circuit);
  if (!("circuit" in read)) throw new Error("not a circuit");
  const drawn = layoutOf(read.circuit);
  const k = pen.k;
  const bottom = floorOf(pen, draw, 40, footOf(pen, draw).top - 40);
  const top = draw.ends === null ? 220 : 290;
  const by = Math.min(980 / drawn.width, (bottom - top) / drawn.height, 2.4);
  k.save();
  k.globalAlpha = a;
  k.translate(1262 - (drawn.width * by) / 2, (top + bottom) / 2 - (drawn.height * by) / 2);
  k.scale(by, by);
  const litPart = draw.lit.parts[0] ?? null;
  for (const node of drawn.nodes) symbol(k, node, { fill: "none", stroke: lookTheme.ink, width: 4 }, litPart, false, draw.names);
  k.restore();
  k.globalAlpha = 1;
  if (draw.ends !== null && read.circuit.wires.some((one) => draw.lit.joins.includes(one.id))) {
    const colour = read.circuit.wires.find((one) => draw.lit.joins.includes(one.id))?.colour ?? "white";
    const ink = colour === "black" ? "#C9D3E6" : (wireNames[colour] ?? "line");
    const line = `${colour.charAt(0).toUpperCase()}${colour.slice(1)}: ${draw.ends[0]} to ${draw.ends[1]}`;
    pen.text(pen.clip(line, 1000, 40, 700), 1262, 228, 40, ink, a, "center", 700);
  }
}

export const mostWalks = 14;
const leastWalk = 53;

function nothing(pen: Pen, draw: Draw, a: number): void {
  pen.lamp(1262, 520, 460, "jarvis", 0.12 * a);
  const walks = (draw.walks ?? []).slice(0, mostWalks);
  const high = Math.min(84, Math.max(leastWalk, 640 / Math.max(1, walks.length)));
  const top = 540 - (walks.length * high) / 2;
  walks.forEach((one, index) => {
    const y = top + index * high;
    const g = a * ease(a * 1.4 - index * 0.05);
    pen.card(830, y, 864, high - 12, g, { r: 14, f: 0.9 });
    pen.text(pen.clip(one.name, 600, 36, 600), 862, y + (high - 12) / 2, 36, lookTheme.ink, g, "left", 600);
    pen.text(`${one.steps} steps`, 1662, y + (high - 12) / 2, 32, "soft", g, "right", 500, true);
  });
}

function stage3d(pen: Pen, f: LookFrame, draw: Draw, beside: { box: Box; share: number } | null = null): void {
  const scene = sceneFor(draw);
  if (scene === null) throw new Error("not one the workbench can draw");
  const same = state.now !== null && state.now.id === draw.id && state.now.thing === draw.thing;
  const key = `${draw.id} ${draw.key} ${draw.at}`;
  if (key !== state.key) {
    const was = same ? state.now : null;
    state.before = was === null ? null : { made: scene, draw: was };
    state.changedAt = was === null || f.still ? -Infinity : f.t;
    state.key = key;
  }
  state.now = draw;
  const p = f.still || f.t < state.changedAt ? 1 : Math.min(1, (f.t - state.changedAt) / changeSeconds);
  if (p >= 1) state.before = null;
  const was = state.before?.draw ?? null;
  const e = ease(p);
  const apart = was === null ? Number(draw.apart) : mix(Number(was.apart), Number(draw.apart), e);
  const s: Look3 = { draw, was, e, apart, wasApart: was === null ? apart : Number(was.apart), a: f.a };
  const view = viewNow(f, scene.what, apart, f.t, beside?.share ?? 0);
  const aside = names2(draw, was, e);
  const whole: [number, number, number, number] = [room.left + 34, room.top + 30 + (draw.run === undefined ? 0 : runRoom), mix(room.right - 34, labelColumn - 70, aside), mix(floorOf(pen, was ?? draw, 40, room.bottom - 24), floorOf(pen, draw, 40, room.bottom - 24), e)];
  const box = beside === null ? whole : (whole.map((one, i) => mix(one, beside.box[i] as number, ease(beside.share))) as typeof whole);
  const clip = beside === null ? undefined : ([[700, -8], [180, -8], [1824, 8], [900, 10]].map(([edge, more], i) => mix(edge as number, (beside.box[i] as number) + (more as number), ease(beside.share))) as unknown as Box);
  const all = [...cornersOf(scene.painted.base), ...scene.painted.groups.flatMap((group) => cornersOf(group, offsetOf(scene, group.id, apart)))];
  const seen = scene.what === "outline" ? all : inFocus(scene, s, all);
  framed(pen, beside !== null ? cornersOf(scene.painted.base) : seen.length === 0 ? [[-10, -10, 0], [10, 10, 10]] : seen, view, box);
  const under = Math.min(0, ...all.map((at) => at[2]));
  const paintStill = (quick: boolean) => {
    clipped(pen, () => {
      const bed = (scene.outline?.bed ?? 0) / 2;
      if (bed > 0) {
        const there = 0.4 * s.a * (1 - ease(pen.scatter * 1.5));
        const whole = Math.floor(bed / bedSquare) * bedSquare;
        for (let by = -whole; by <= whole; by += bedSquare) for (const [from, to] of [[[by, -bed], [by, bed]], [[-bed, by], [bed, by]]] as [[number, number], [number, number]][]) pen.line([pen.project([from[0], from[1], under - 0.5]), pen.project([to[0], to[1], under - 0.5])], "grid", 1, there, { flat: 1 });
        pen.line([[-bed, -bed], [bed, -bed], [bed, bed], [-bed, bed]].map(([x, y]) => pen.project([x as number, y as number, under - 0.5])), "civic", 2, there * 1.6, { shut: 1, flat: 1 });
      }
      const wide = scene.what === "pc" ? [-60, -20, 440, 260] : scene.what === "circuit" ? [-96, -48, 96, 48] : [-(scene.outline?.size[0] ?? 80) * 0.75, -(scene.outline?.size[1] ?? 80) * 0.85, (scene.outline?.size[0] ?? 80) * 0.75, (scene.outline?.size[1] ?? 80) * 0.85];
      const step = Math.max(...wide.map(Math.abs)) / 6;
      if (bed === 0 && beside === null && pen.view.p > 0.12 && (scene.what !== "pc" || caseIn(scene, draw))) ground(pen, wide as [number, number, number, number], 0.35 * s.a * (1 - ease(pen.scatter * 1.5)), under - 0.5, step);
      solid(pen, scene, s, quick);
      wires(pen, scene, s);
    }, clip);
  };
  const settled = p >= 1 && pen.scatter === 0 && f.a >= 0.999 && !pen.bare;
  const C = pen.view;
  const camera = [C.c, C.s, C.p, C.S, C.ox, C.oy].map((one) => one.toFixed(3)).join("/");
  const turning = f.t - state.turnedAt < 10;
  if (camera !== state.camera) {
    state.camera = camera;
    if (turning) state.movedAt = f.t;
  }
  const quick = !f.still && (!settled || (f.t >= state.movedAt && f.t - state.movedAt < 0.2));
  const layerKey = settled ? `${key}/${quick}/${state.sceneFor as string}/${camera}/${JSON.stringify([draw.lit, draw.placed])}` : "";
  if (state.layer === null) state.layer = pen.makeCanvas(lookWide, lookTall);
  const context = state.layer.getContext("2d");
  if (context === null) paintStill(false);
  else {
    if (layerKey === "" || layerKey !== state.layerKey) {
      const began = performance.now();
      const k = pen.k;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.globalAlpha = 1;
      context.clearRect(700, 180, 1124, 720);
      pen.k = context;
      const line = pen.line;
      if (quick) pen.line = (q, c, w, a, o) => line.call(pen, q, c, w, a, { ...o, flat: 1 });
      try {
        paintStill(quick);
        if (beside === null) faded(context);
      } finally {
        pen.k = k;
        pen.line = line;
      }
      state.layerKey = layerKey;
      if (!quick) state.cost = performance.now() - began;
    }
    pen.k.drawImage(state.layer, 700, 180, 1124, 720, 700, 180, 1124, 720);
  }
  clipped(pen, () => {
    const tags = live(pen, f, scene, s);
    lit(pen, f, scene, s, tags);
    names(pen, scene, s);
  }, clip);
  if (draw.run !== undefined) paintRun(pen, f, draw.run, f.a * (1 - ease(pen.scatter * 1.5)));
  if (buildOf(draw) === null) foot(pen, f, draw, (was === null ? 1 : ease((e - 0.3) / 0.7)) * f.a * (1 - ease(pen.scatter * 1.5)));
}

const handDrops = [...droppedRoles.filter((role) => role !== "leg"), "lead"];
const footing = { key: "", at: -Infinity };
const circuits = new WeakMap<object, Circuit | null>();

function circuitOf(draw: Draw): Circuit | null {
  const from = draw.circuit as object | undefined;
  if (typeof from !== "object" || from === null) return null;
  if (!circuits.has(from)) {
    const read = readCircuit(from);
    circuits.set(from, "circuit" in read ? read.circuit : null);
  }
  return circuits.get(from) ?? null;
}

const drawerFor = (draw: Draw): Drawer => ({
  part(pen, part, box) {
    const group = painted(boardOf({ v: 1, board: "half", parts: [part], wires: [], code: "" }), false, handDrops).groups[0];
    if (group === undefined) return;
    const deck = Math.max(...group.faces.filter((face) => !face.small).flatMap((face) => face.f.map((at) => at[2])));
    framed(pen, cornersOf(part.kind === "dial" ? { min: group.min, max: [group.max[0], group.max[1], deck + 9] } : group), { yaw: -0.5, pitch: 0.62, zoom: 1 }, [...box]);
    pen.begin();
    addGroup(pen, group, 1, [0, 0, 0], 1, 1, false, false, false);
    const [wide, deep] = [group.max[0] - group.min[0], group.max[1] - group.min[1]];
    const [x, y] = [(group.min[0] + group.max[0]) / 2, (group.min[1] + group.max[1]) / 2];
    const more = part.kind === "oled" ? boxFaces([x, y, deck + 0.5], [wide * 0.9, deep * 0.56, 1]) : part.kind === "dial" ? drumFaces([x, y, deck + 4], [0, 0, 1], Math.min(wide, deep) * 0.3, 8) : [];
    for (const { f, n } of more) pen.face(f, part.kind === "oled" ? "field" : "metal", { L: 3, n });
    pen.end(1);
  },
  piece: (pen, box) => isOutline(draw.outline) && pieceInHand(pen, draw.outline, draw.lit.parts, tonesIn(draw.outline), box),
});

function tonesIn(outline: Outline): (id: string) => string {
  return (id) => toneOf(outline, Math.max(0, outline.pieces.findIndex((piece) => piece.id === id)));
}

const fromBelow = 0.17;
const assembly = { draw: null as unknown, id: "", at: -Infinity };

function assembled(pen: Pen, f: LookFrame, draw: Draw, joined: Joined, plain: number): void {
  const outline = draw.outline as Outline;
  if (assembly.id !== draw.id) Object.assign(assembly, { id: draw.id, at: f.still || state.now === null ? -Infinity : f.t });
  assembly.draw = draw;
  Object.assign(state, { now: null, key: "", before: null });
  const a = plain * (f.still || f.t < assembly.at ? 1 : ease((f.t - assembly.at) / 0.9));
  const at = boundsNow(f, joined, draw.at, draw.id, changeSeconds);
  const view = viewNow(f, "outline", 0, f.t, 0, { sways: 0.3, pitch: joined.scene.steps[draw.at - 1]?.where === "below" ? fromBelow : homes.outline.pitch });
  framed(pen, at.corners, view, [room.left + 40, room.top + 34, room.right - 40, floorOf(pen, draw, 40, room.bottom - 24)]);
  const camera = [pen.view.c, pen.view.s, pen.view.p, pen.view.S, pen.view.ox, pen.view.oy].map((one) => one.toFixed(3)).join("/");
  const quick = !f.still && (at.e < 1 || f.t - state.turnedAt < 0.4);
  const { min, max } = edgesOf(at.corners);
  clipped(pen, () => {
    const more = Math.max(max[0] - min[0], max[1] - min[1]) * 0.35;
    if (pen.view.p > 0.12) ground(pen, [min[0] - more, min[1] - more, max[0] + more, max[1] + more], 0.35 * a, min[2] - 0.5, more);
    const began = performance.now();
    paintTogether(pen, joined, at, tonesIn(outline), JSON.stringify([draw.id, draw.at, camera, quick]), quick, a);
    if (!quick) state.cost = performance.now() - began;
  });
}

export function panes(board: "half" | "full", floor: number): { photo: Box; drawing: Box; names: [string, number, number][] } {
  const flat = wideOf(board) / boardTall;
  const beside = board === "half";
  const wide = beside ? (stripWide - 24) / 2 : Math.min(stripWide, ((floor - room.top - 130) / 2) * flat);
  const tall = wide / flat;
  const x = beside ? stripLeft : stripLeft + (stripWide - wide) / 2;
  const y = beside ? room.top + 46 + Math.max(0, (floor - room.top - 46 - tall) / 2 - 20) : room.top + 46;
  const [X, Y] = beside ? [x + wide + 24, y] : [x, y + tall + 58];
  const real = (wide * boardDepth) / boardWidth(board);
  const top = Y + (tall - real) / 2;
  return { photo: [x, y, x + wide, y + tall], drawing: [X, top, X + wide, top + real], names: [["Your board", x + wide / 2, (beside ? Math.min(y, top) : y) - 26], ["The drawing", X + wide / 2, top - 26]] };
}

function covered(pen: Pen, floor: number, a: number): void {
  if (pen.under === null || a <= 0) return;
  pen.k.save();
  pen.k.beginPath();
  pen.k.rect(700, 180, 1124, floor - 180);
  pen.k.clip();
  pen.veil(a);
  pen.k.restore();
}

function building(pen: Pen, f: LookFrame, draw: Draw, build: Build): void {
  const plain = f.a * (1 - ease(pen.scatter * 1.5));
  const share = liveShare(pen, f);
  const seen = ease(share);
  const strip = stripIn(pen, draw);
  const circuit = circuitOf(draw);
  const floor = floorOf(pen, draw, 16, room.bottom);
  const joined = draw.thing === "outline" && !draw.apart && isOutline(draw.outline) ? joinedOf(build, draw.outline) : null;
  if (joined === null) Object.assign(assembly, { draw: null, id: "" });
  const side = build.kind === "look" && circuit !== null && targetOf(circuit, draw, build.mark).holes.length === 0 ? panes(circuit.board, floor) : null;
  if (draw.thing === "diagram") diagram(pen, draw, plain);
  else if (joined !== null) assembled(pen, f, draw, joined, plain);
  else if (share < 1 || side !== null) stage3d(pen, f, draw, side === null || share === 0 ? null : { box: side.drawing, share });
  if (share > 0) {
    if (side === null) covered(pen, floor + 8, seen);
    paintLive(pen, f, circuit, build, side?.photo ?? [stripLeft, room.top - 6, stripLeft + stripWide, floor], seen * plain);
    for (const [words, x, y] of side?.names ?? []) pen.text(words, x, y, 32, "soft", seen * plain, "center", 600);
  }
  paintStrip(pen, f, strip, drawerFor(draw), plain);
  const key = `${draw.id} ${draw.at}`;
  if (footing.key !== key) Object.assign(footing, { key, at: footing.key === "" || f.still ? -Infinity : f.t });
  foot(pen, share < 1 ? f : { ...f, still: true }, draw, plain * (f.t < footing.at ? 1 : ease((f.t - footing.at) / changeSeconds)));
  const words = build.note !== null ? noteWords[build.note] : stillWaiting(f) ? noPicture : null;
  if (words !== null) noteOn(pen, words, plain * (1 - seen));
}

function edgesOf(spots: readonly Spot[]): { min: Spot; max: Spot } {
  const min: Spot = [Infinity, Infinity, Infinity];
  const max: Spot = [-Infinity, -Infinity, -Infinity];
  for (const at of spots) for (let k = 0; k < 3; k += 1) {
    min[k] = Math.min(min[k] as number, at[k] as number);
    max[k] = Math.max(max[k] as number, at[k] as number);
  }
  return { min, max };
}

function caseIn(made: Made, draw: Draw): boolean {
  return made.painted.groups.some((group) => group.id.startsWith("case") && draw.placed.parts.includes(group.id));
}

function wanted(made: Made, draw: Draw, all: readonly Spot[]): { min: Spot; max: Spot } {
  const whole = edgesOf(all);
  if (draw.apart || (made.what !== "pc" && draw.lit.parts.length === 0 && draw.lit.joins.length === 0)) return whole;
  const spots = [...made.painted.groups.filter((group) => draw.placed.parts.includes(group.id)).flatMap((group) => cornersOf(group)), ...made.painted.wires.filter((run) => draw.placed.joins.includes(run.id)).flatMap((run) => run.path)];
  if (spots.length === 0) return whole;
  const near = edgesOf(spots);
  if (made.what === "pc") return caseIn(made, draw) ? whole : near;
  const wide = near.max[0] - near.min[0];
  const more = Math.max(6, (leastWide - wide) / 2);
  const low = Math.max(Math.min(whole.min[0], near.min[0]), near.min[0] - more);
  const high = Math.min(Math.max(whole.max[0], near.max[0]), Math.max(near.max[0] + more, low + leastWide));
  return { min: [low, Math.min(whole.min[1], near.min[1]), 0], max: [high, Math.max(whole.max[1], near.max[1]), Math.max(18, near.max[2])] };
}

function inFocus(made: Made, s: Look3, all: readonly Spot[]): Spot[] {
  if (all.length === 0) return [];
  const now = wanted(made, s.draw, all);
  if (s.was === null) return cornersOf(now);
  const before = wanted(made, s.was, all);
  const between = (a: Spot, b: Spot): Spot => [mix(a[0], b[0], s.e), mix(a[1], b[1], s.e), mix(a[2], b[2], s.e)];
  return cornersOf({ min: between(before.min, now.min), max: between(before.max, now.max) });
}

function faded(k: CanvasRenderingContext2D): void {
  k.save();
  k.globalCompositeOperation = "destination-out";
  for (const [from, to, across] of [[700, 700 + fadeWide, true], [1824, 1824 - fadeWide, true], [180, 180 + fadeWide / 2, false], [900, 900 - fadeWide / 2, false]] as [number, number, boolean][]) {
    const g = across ? k.createLinearGradient(from, 0, to, 0) : k.createLinearGradient(0, from, 0, to);
    g.addColorStop(0, "rgba(0,0,0,1)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    k.fillStyle = g;
    if (across) k.fillRect(Math.min(from, to), 180, fadeWide, 720);
    else k.fillRect(700, Math.min(from, to), 1124, fadeWide / 2);
  }
  k.restore();
}

function names2(draw: Draw, was: Draw | null, e: number): number {
  return was === null ? Number(draw.apart) : mix(Number(was.apart), Number(draw.apart), e);
}

export const look: Look = {
  cont: 0,
  turns: true,
  left: pictureLeft,
  rests: (f) => (f.draw?.thing === "picture" && pictureRests()) || liveRests(f) || (f.draw === assembly.draw && state.cost > 9 && togetherRests(f)),
  moves(f) {
    const draw = f.draw as unknown as Draw;
    const build = draw.thing === "words" ? null : buildOf(draw);
    if (draw.thing === "none" || (build === null && (draw.thing === "words" || draw.thing === "diagram"))) return draw.listening && draw.heard === null ? [690, 0, 1834, 1080] : [0, 0, 0, 0];
    return build?.live ? null : [692, 172, 1832, 908];
  },
  fits(_tab, draw) {
    if (!isDraw(draw)) return false;
    if (draw.thing === "none" || draw.thing === "words" || draw.thing === "picture") return true;
    if (draw.thing === "diagram") return "circuit" in readCircuit(draw.circuit);
    return sceneFor(draw) !== null;
  },
  paint(pen, f) {
    const draw = followLesson(pen, f, f.draw as unknown as Draw);
    const plain = f.a * (1 - ease(pen.scatter * 1.5));
    const picture = pictureId(draw);
    if (picture === null) leavePicture();
    else {
      Object.assign(state, { now: null, key: "", before: null });
      return paintPicture(pen, f, picture, draw.film === true, plain);
    }
    if (draw.thing === "none") return nothing(pen, draw, plain);
    const build = draw.thing === "words" ? null : buildOf(draw);
    if (build !== null) return building(pen, f, draw, build);
    if (draw.thing === "words" || draw.thing === "diagram") {
      state.now = null;
      state.key = "";
      if (draw.thing === "words") words(pen, draw, plain);
      else diagram(pen, draw, plain);
      return foot(pen, f, draw, plain);
    }
    stage3d(pen, f, draw);
  },
};
