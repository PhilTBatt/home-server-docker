import { catalogue, columnsOf, holeAt, holesOf, isHole, pinsAlong, stripOf, taken, type Board, type Circuit, type Hole, type Part, type Taken, type Wire } from "./model.js";

export const pitch = 20;
export const mostPitchPx = 56;
export const tapZoomPitchPx = 24;
export const fitLeastPx = 22;
export const sureLeastPx = 12;
export const fitMostPx = 40;
export const reachPx = 22;
export const actPitchPx = 21.4;
export const loupeSize = 124;

export type Point = { x: number; y: number };
export type Box = { x: number; y: number; width: number; height: number };
export type Size = { width: number; height: number };
export type View = { k: number; x: number; y: number };
export type Cover = { top: number; right: number; bottom: number; left: number };
export type Body =
  | { shape: "box"; x: number; y: number; width: number; height: number }
  | { shape: "round"; x: number; y: number; r: number }
  | { shape: "bar"; from: Point; to: Point; half: number };
export type Hit =
  | { what: "leg"; part: string; leg: number; hole: Hole }
  | { what: "part"; id: string }
  | { what: "wire-end"; id: string; end: "from" | "to"; hole: Hole }
  | { what: "wire"; id: string }
  | { what: "hole"; hole: Hole }
  | { what: "nothing" };

export const rowNames: readonly string[] = ["bn", "bp", "j", "i", "h", "g", "f", "e", "d", "c", "b", "a", "tn", "tp"];
const rowHeights: readonly number[] = [0, 1, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 16, 17];
const holePattern = /^(tp|tn|bp|bn|[a-j])([1-9][0-9]?)$/;
export const noCover: Cover = { top: 0, right: 0, bottom: 0, left: 0 };

export function splitHole(hole: Hole): { row: string; rowIndex: number; column: number } | null {
  const match = holePattern.exec(hole);
  if (!match) return null;
  const row = match[1] as string;
  return { row, rowIndex: rowNames.indexOf(row), column: Number(match[2]) };
}

export function holeNamed(rowIndex: number, column: number, board: Board): Hole | null {
  const row = rowNames[rowIndex];
  if (row === undefined) return null;
  const hole = `${row}${column}`;
  return isHole(board, hole) ? hole : null;
}

export function holePoint(hole: Hole): Point {
  const at = holeAt(hole);
  return { x: at.x * pitch, y: at.y * pitch };
}

export function boardBox(board: Board): Box {
  return { x: -6, y: -24, width: columnsOf(board) * pitch + 32, height: 17 * pitch + 48 };
}

export function worldBox(board: Board): Box {
  const plastic = boardBox(board);
  return { x: plastic.x - 24, y: plastic.y - 92, width: plastic.width + 48, height: plastic.height + 184 };
}

function grown(box: Box, by: number): Box {
  return { x: box.x - by, y: box.y - by, width: box.width + 2 * by, height: box.height + 2 * by };
}

function joined(a: Box, b: Box): Box {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

export function nearestHole(point: Point, board: Board, maxDistance: number): Hole | null {
  const columns = columnsOf(board);
  const column = Math.min(columns, Math.max(1, Math.round(point.x / pitch)));
  let best = 0;
  let bestGap = Number.POSITIVE_INFINITY;
  rowHeights.forEach((height, index) => {
    const gap = Math.abs(point.y - height * pitch);
    if (gap < bestGap) {
      bestGap = gap;
      best = index;
    }
  });
  const distance = Math.hypot(point.x - column * pitch, bestGap);
  if (distance > maxDistance) return null;
  return `${rowNames[best]}${column}`;
}

export function isOffBoard(part: Part): boolean {
  return catalogue[part.kind].footprint === "lead";
}

export function offBoardSpots(circuit: Circuit): Map<string, Point> {
  const plastic = boardBox(circuit.board);
  const spots = new Map<string, Point>();
  const sides: { top: { id: string; x: number }[]; bottom: { id: string; x: number }[] } = { top: [], bottom: [] };
  for (const part of circuit.parts) {
    if (!isOffBoard(part)) continue;
    const points = part.at.map(holePoint);
    const x = points.reduce((sum, point) => sum + point.x, 0) / points.length;
    const y = points.reduce((sum, point) => sum + point.y, 0) / points.length;
    sides[y < 8.5 * pitch ? "top" : "bottom"].push({ id: part.id, x });
  }
  const gap = 92;
  const roomOf = (id: string): number => (kitBodies[circuit.parts.find((part) => part.id === id)?.kind ?? ""]?.width ?? 84) / 2;
  const least = plastic.x + 40;
  const most = plastic.x + plastic.width - 40;
  for (const side of ["top", "bottom"] as const) {
    const row = sides[side].sort((left, right) => left.x - right.x || (left.id < right.id ? -1 : 1));
    let last = Number.NEGATIVE_INFINITY;
    let lastRoom = 0;
    for (const one of row) {
      one.x = Math.max(least, one.x, last + Math.max(gap, roomOf(one.id) + lastRoom + 8));
      last = one.x;
      lastRoom = roomOf(one.id);
    }
    let next = Number.POSITIVE_INFINITY;
    let nextRoom = 0;
    for (let index = row.length - 1; index >= 0; index -= 1) {
      const one = row[index] as { id: string; x: number };
      one.x = Math.min(one.x, most, next - Math.max(gap, roomOf(one.id) + nextRoom + 8));
      next = one.x;
      nextRoom = roomOf(one.id);
    }
    for (const one of row) spots.set(one.id, { x: one.x, y: side === "top" ? plastic.y - 44 : plastic.y + plastic.height + 44 });
  }
  return spots;
}

function clamp(value: number, least: number, most: number): number {
  return Math.min(most, Math.max(least, value));
}

export const breakouts: readonly Part["kind"][] = ["imu", "sht", "lux", "pir", "bme", "veml", "oled", "dial"];

export const pinsOnTop: readonly Part["kind"][] = ["bme", "oled", "dial"];

export function liesBelow(part: Part): boolean {
  const turned = holeAt(part.at[0] as Hole).x > holeAt(part.at[part.at.length - 1] as Hole).x;
  return turned !== pinsOnTop.includes(part.kind);
}

function breakoutSize(part: Part): Size {
  if (part.kind === "oled") return { width: 120, height: 98 };
  if (part.kind === "dial") return { width: 82, height: 82 };
  return { width: (part.at.length - 1) * pitch + 22, height: part.kind === "imu" ? 74 : 54 };
}

export const kitBodies: Readonly<Record<string, Size>> = { joystick: { width: 70, height: 64 }, keypad: { width: 84, height: 86 }, lcd: { width: 176, height: 68 }, servo: { width: 76, height: 60 }, sonar: { width: 92, height: 44 } };

export function bodyOf(part: Part, spot?: Point): Body {
  const points = pinsAlong(part).map(holePoint);
  const first = points[0] as Point;
  const last = points[points.length - 1] as Point;
  const middle = { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 };
  const span = Math.hypot(last.x - first.x, last.y - first.y);
  const along = (length: number, half: number): Body => {
    const ux = span === 0 ? 1 : (last.x - first.x) / span;
    const uy = span === 0 ? 0 : (last.y - first.y) / span;
    return { shape: "bar", from: { x: middle.x - (ux * length) / 2, y: middle.y - (uy * length) / 2 }, to: { x: middle.x + (ux * length) / 2, y: middle.y + (uy * length) / 2 }, half };
  };
  const kind = part.kind;
  if (kind === "resistor") return along(clamp(span - 12, 14, 46), 6.5);
  if (kind === "diode") return along(clamp(span - 14, 12, 26), 4.5);
  if (kind === "led" || kind === "ldr") return { shape: "round", x: middle.x, y: middle.y, r: 9.5 };
  if (kind === "capacitor") return { shape: "round", x: middle.x, y: middle.y, r: (part.value ?? 0) >= 1e-6 ? 10.5 : 7.5 };
  if (kind === "buzzer") return { shape: "round", x: middle.x, y: middle.y, r: 15 };
  if (kind === "button") return { shape: "box", x: middle.x - 23, y: 8.5 * pitch - 23, width: 46, height: 46 };
  if (kind === "switch") return { shape: "box", x: middle.x - 31, y: middle.y - 9, width: 62, height: 18 };
  if (kind === "pot") return { shape: "box", x: middle.x - 27, y: middle.y - 17, width: 54, height: 34 };
  if (kind === "npn") return { shape: "box", x: middle.x - 23, y: middle.y - 14, width: 46, height: 23 };
  if (kind === "nmos") return { shape: "box", x: middle.x - 28, y: middle.y - 12, width: 56, height: 21 };
  if (breakouts.includes(kind)) {
    const { width, height } = breakoutSize(part);
    return { shape: "box", x: middle.x - width / 2, y: liesBelow(part) ? first.y - 10 : first.y + 10 - height, width, height };
  }
  if (kind === "pico") {
    const xs = points.map((point) => point.x);
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    return { shape: "box", x: left - 12, y: 5 * pitch - 13, width: right - left + 24, height: 7 * pitch + 26 };
  }
  const centre = spot ?? { x: middle.x, y: middle.y };
  if (kind === "motor") return { shape: "round", x: centre.x, y: centre.y, r: 21 };
  if (kind === "battery") return { shape: "box", x: centre.x - 32, y: centre.y - 19, width: 64, height: 38 };
  if (kind === "supply") return { shape: "box", x: centre.x - 30, y: centre.y - 17, width: 60, height: 34 };
  const kit = kitBodies[kind];
  if (kit !== undefined) return { shape: "box", x: centre.x - kit.width / 2, y: centre.y - kit.height / 2, width: kit.width, height: kit.height };
  if (kind === "reed") return { shape: "box", x: centre.x - 30, y: centre.y - 11, width: 60, height: 22 };
  if (kind === "beam") return { shape: "box", x: centre.x - 46, y: centre.y - 13, width: 92, height: 26 };
  return { shape: "box", x: centre.x - 42, y: centre.y - 12, width: 84, height: 24 };
}

export function bodyBox(body: Body): Box {
  if (body.shape === "box") return { x: body.x, y: body.y, width: body.width, height: body.height };
  if (body.shape === "round") return { x: body.x - body.r, y: body.y - body.r, width: 2 * body.r, height: 2 * body.r };
  const x = Math.min(body.from.x, body.to.x) - body.half;
  const y = Math.min(body.from.y, body.to.y) - body.half;
  return { x, y, width: Math.abs(body.from.x - body.to.x) + 2 * body.half, height: Math.abs(body.from.y - body.to.y) + 2 * body.half };
}

function segmentGap(point: Point, from: Point, to: Point): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = dx * dx + dy * dy;
  const along = length === 0 ? 0 : clamp(((point.x - from.x) * dx + (point.y - from.y) * dy) / length, 0, 1);
  return Math.hypot(point.x - (from.x + dx * along), point.y - (from.y + dy * along));
}

export function bodyGap(point: Point, body: Body): number {
  if (body.shape === "round") return Math.max(0, Math.hypot(point.x - body.x, point.y - body.y) - body.r);
  if (body.shape === "bar") return Math.max(0, segmentGap(point, body.from, body.to) - body.half);
  const dx = Math.max(body.x - point.x, 0, point.x - (body.x + body.width));
  const dy = Math.max(body.y - point.y, 0, point.y - (body.y + body.height));
  return Math.hypot(dx, dy);
}

export function partBounds(part: Part, spot?: Point): Box {
  let box = bodyBox(bodyOf(part, spot));
  for (const hole of part.at) {
    const point = holePoint(hole);
    box = joined(box, { x: point.x - 4, y: point.y - 4, width: 8, height: 8 });
  }
  return box;
}

export function partAt(point: Point, circuit: Circuit, reach = 0): string | null {
  const spots = offBoardSpots(circuit);
  let best: string | null = null;
  let bestGap = Number.POSITIVE_INFINITY;
  for (const part of circuit.parts) {
    const gap = bodyGap(point, bodyOf(part, spots.get(part.id)));
    if (gap <= reach && gap <= bestGap) {
      bestGap = gap;
      best = part.id;
    }
  }
  return best;
}

export function wireBend(wire: Wire): Point {
  const from = holePoint(wire.from);
  const to = holePoint(wire.to);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const number = Number(wire.id.slice(1)) || 1;
  const side = number % 2 === 0 ? -1 : 1;
  const bulge = side * Math.min(16, 5 + length * 0.07 + (number % 3) * 2);
  return { x: (from.x + to.x) / 2 + (-dy / length) * bulge, y: (from.y + to.y) / 2 + (dx / length) * bulge };
}

export function wirePath(wire: Wire): string {
  const from = holePoint(wire.from);
  const to = holePoint(wire.to);
  const bend = wireBend(wire);
  return `M${from.x} ${from.y}Q${round(bend.x)} ${round(bend.y)} ${to.x} ${to.y}`;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export function wireGap(point: Point, wire: Wire): number {
  const from = holePoint(wire.from);
  const to = holePoint(wire.to);
  const bend = wireBend(wire);
  let best = Number.POSITIVE_INFINITY;
  let last = from;
  for (let step = 1; step <= 12; step += 1) {
    const t = step / 12;
    const next = { x: (1 - t) * (1 - t) * from.x + 2 * (1 - t) * t * bend.x + t * t * to.x, y: (1 - t) * (1 - t) * from.y + 2 * (1 - t) * t * bend.y + t * t * to.y };
    best = Math.min(best, segmentGap(point, last, next));
    last = next;
  }
  return best;
}

function occupantHit(circuit: Circuit, hole: Hole, occupant: Taken): Hit {
  if ("wire" in occupant) return { what: "wire-end", id: occupant.wire, end: occupant.end, hole };
  const part = circuit.parts.find((one) => one.id === occupant.part) as Part;
  const shape = catalogue[part.kind].footprint;
  if (shape === "row" || shape === "button") return { what: "part", id: part.id };
  return { what: "leg", part: part.id, leg: part.at.indexOf(hole), hole };
}

export function hitTest(point: Point, circuit: Circuit, reach: number): Hit {
  const board = circuit.board;
  const hole = nearestHole(point, board, reach);
  const holeGap = hole === null ? Number.POSITIVE_INFINITY : Math.hypot(point.x - holePoint(hole).x, point.y - holePoint(hole).y);
  const used = taken(circuit);
  const onHole = hole !== null && holeGap <= pitch * 0.45;
  const occupant = hole !== null ? used.get(hole) : undefined;
  let wire: Wire | null = null;
  let wireDistance = Number.POSITIVE_INFINITY;
  for (const one of circuit.wires) {
    const gap = wireGap(point, one);
    if (gap < wireDistance) {
      wireDistance = gap;
      wire = one;
    }
  }
  if (onHole && hole !== null && occupant !== undefined) return occupantHit(circuit, hole, occupant);
  if (wire !== null && wireDistance <= 3.5) return { what: "wire", id: wire.id };
  const under = partAt(point, circuit, 0);
  if (under !== null && onHole && hole !== null && occupant === undefined && circuit.parts.some((part) => part.id === under && part.kind !== "oled" && breakouts.includes(part.kind))) return { what: "hole", hole };
  if (under !== null) return { what: "part", id: under };
  if (onHole && hole !== null) return { what: "hole", hole };
  const near = partAt(point, circuit, reach * 0.6);
  const choices: { gap: number; hit: Hit }[] = [];
  if (hole !== null) {
    const hit: Hit = occupant === undefined ? { what: "hole", hole } : occupantHit(circuit, hole, occupant);
    choices.push({ gap: holeGap, hit });
  }
  if (wire !== null && wireDistance <= reach) choices.push({ gap: wireDistance, hit: { what: "wire", id: wire.id } });
  if (near !== null) {
    const spots = offBoardSpots(circuit);
    const part = circuit.parts.find((one) => one.id === near) as Part;
    choices.push({ gap: bodyGap(point, bodyOf(part, spots.get(part.id))), hit: { what: "part", id: near } });
  }
  choices.sort((left, right) => left.gap - right.gap);
  return choices[0]?.hit ?? { what: "nothing" };
}

export function coveredHoles(circuit: Circuit): Hole[] {
  const boxes: Box[] = [];
  const own = new Set<string>();
  for (const part of circuit.parts) {
    if (!breakouts.includes(part.kind)) continue;
    const body = bodyOf(part);
    if (body.shape === "box") boxes.push(body);
    for (const hole of part.at) own.add(hole);
  }
  if (boxes.length === 0) return [];
  return holesOf(circuit.board).filter((hole) => {
    if (own.has(hole)) return false;
    const point = holePoint(hole);
    return boxes.some((box) => point.x > box.x && point.x < box.x + box.width && point.y > box.y && point.y < box.y + box.height);
  });
}

export function underPico(circuit: Circuit): Set<Hole> {
  const hidden = new Set<Hole>();
  for (const part of circuit.parts) {
    if (part.kind !== "pico") continue;
    for (const column of new Set(part.at.map((hole) => splitHole(hole)?.column ?? 0))) for (const row of ["d", "e", "f", "g"]) hidden.add(`${row}${column}`);
  }
  return hidden;
}

export function fitBox(circuit: Circuit): Box {
  let box = grown(boardBox(circuit.board), 6);
  const spots = offBoardSpots(circuit);
  for (const part of circuit.parts) {
    const spot = spots.get(part.id);
    if (spot !== undefined) box = joined(box, grown(bodyBox(bodyOf(part, spot)), 8));
  }
  return box;
}

export function pitchPx(view: View): number {
  return view.k * pitch;
}

export function toWorld(view: View, point: Point): Point {
  return { x: (point.x - view.x) / view.k, y: (point.y - view.y) / view.k };
}

export function toScreen(view: View, point: Point): Point {
  return { x: point.x * view.k + view.x, y: point.y * view.k + view.y };
}

function inside(size: Size, cover: Cover): Box {
  return { x: cover.left, y: cover.top, width: Math.max(40, size.width - cover.left - cover.right), height: Math.max(40, size.height - cover.top - cover.bottom) };
}

export function fitView(box: Box, size: Size, cover: Cover = noCover, pad = 10): View {
  const room = inside(size, cover);
  const k = Math.min(mostPitchPx / pitch, Math.max(0.05, Math.min((room.width - 2 * pad) / box.width, (room.height - 2 * pad) / box.height)));
  return { k, x: room.x + room.width / 2 - (box.x + box.width / 2) * k, y: room.y + room.height / 2 - (box.y + box.height / 2) * k };
}

export function fitFor(circuit: Circuit, size: Size, cover: Cover = noCover): View {
  const box = fitBox(circuit);
  const whole = fitView(box, size, cover);
  const least = reachPx / pitch;
  if (whole.k >= least || whole.k < least * 0.85) return whole;
  const room = inside(size, cover);
  return { k: least, x: room.x + room.width / 2 - (box.x + box.width / 2) * least, y: room.y + room.height / 2 - (box.y + box.height / 2) * least };
}

export function tapZoomScale(board: Board, size: Size, cover: Cover = noCover): number {
  const room = inside(size, cover);
  return Math.min(mostPitchPx / pitch, Math.max(tapZoomPitchPx / pitch, Math.min((room.height - 8) / (boardBox(board).height + 8), fitLeastPx / pitch)));
}

function wireBox(wire: Wire): Box {
  const from = holePoint(wire.from);
  const to = holePoint(wire.to);
  const bend = wireBend(wire);
  const x = Math.min(from.x, to.x, bend.x) - 4;
  const y = Math.min(from.y, to.y, bend.y) - 4;
  return { x, y, width: Math.max(from.x, to.x, bend.x) + 4 - x, height: Math.max(from.y, to.y, bend.y) + 4 - y };
}

export function contentBox(circuit: Circuit): Box | null {
  const spots = offBoardSpots(circuit);
  let box: Box | null = null;
  for (const part of circuit.parts) {
    const bounds = partBounds(part, spots.get(part.id));
    box = box === null ? bounds : joined(box, bounds);
  }
  for (const wire of circuit.wires) box = box === null ? wireBox(wire) : joined(box, wireBox(wire));
  return box;
}

export function workBox(board: Board): Box {
  const plastic = boardBox(board);
  return { x: plastic.x, y: plastic.y, width: Math.min(plastic.width, 14.5 * pitch - plastic.x), height: plastic.height };
}

export function panBounds(circuit: Circuit): Box {
  return fitBox(circuit);
}

export function fitCircuit(circuit: Circuit, size: Size, cover: Cover = noCover, pad = 10, extra?: Box): View {
  const found = contentBox(circuit);
  const content = extra === undefined ? found : found === null ? extra : joined(found, extra);
  const box = content === null ? workBox(circuit.board) : grown(content, 2 * pitch);
  const room = inside(size, cover);
  const whole = fitView(fitBox(circuit), size, cover, pad).k;
  const wanted = Math.min((room.width - 2 * pad) / box.width, (room.height - 2 * pad) / box.height);
  const roomy = Math.max(wanted, Math.min(whole, fitMostPx / pitch));
  const snug = content === null ? null : grown(content, pitch * 0.75);
  const k = roomy >= fitLeastPx / pitch || snug === null ? clamp(roomy, fitLeastPx / pitch, fitMostPx / pitch) : Math.max(leastScale(circuit.board, size), Math.min(fitLeastPx / pitch, (room.width - 2 * pad) / snug.width, (room.height - 2 * pad) / snug.height));
  const bounds = panBounds(circuit);
  const axis = (from: number, span: number, start: number, length: number, outer: number, outerLength: number): number => (outerLength * k <= span ? from + span / 2 - (outer + outerLength / 2) * k : from + span / 2 - (start + length / 2) * k);
  const view = { k, x: axis(room.x, room.width, box.x, box.width, bounds.x, bounds.width), y: axis(room.y, room.height, box.y, box.height, bounds.y, bounds.height) };
  return clampView(view, circuit.board, size, cover, bounds);
}

export function visibleWorld(view: View, size: Size, cover: Cover = noCover): Box {
  const room = inside(size, cover);
  const from = toWorld(view, { x: room.x, y: room.y });
  return { x: from.x, y: from.y, width: room.width / view.k, height: room.height / view.k };
}

export function sameBox(a: Box, b: Box): boolean {
  return Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;
}

export function clearHit(point: Point, circuit: Circuit, reach: number): Hit | null {
  const spots = offBoardSpots(circuit);
  const near: Hit[] = [];
  for (const part of circuit.parts) {
    const body = bodyGap(point, bodyOf(part, spots.get(part.id)));
    const leg = Math.min(...part.at.map((hole) => Math.hypot(point.x - holePoint(hole).x, point.y - holePoint(hole).y)));
    if (Math.min(body, leg) <= reach) near.push({ what: "part", id: part.id });
  }
  for (const wire of circuit.wires) if (wireGap(point, wire) <= reach) near.push({ what: "wire", id: wire.id });
  return near.length === 1 ? (near[0] as Hit) : null;
}

export function netsOf(circuit: Circuit): Map<string, number> {
  const parent = new Map<string, string>();
  const root = (strip: string): string => {
    let at = strip;
    while (parent.get(at) !== at) at = parent.get(at) as string;
    parent.set(strip, at);
    return at;
  };
  const add = (strip: string) => {
    if (strip !== "" && !parent.has(strip)) parent.set(strip, strip);
  };
  const join = (a: string, b: string) => {
    add(a);
    add(b);
    const left = root(a);
    const right = root(b);
    if (left !== right) parent.set(right, left);
  };
  for (const part of circuit.parts) {
    for (const hole of part.at) add(stripOf(hole));
    if (part.kind === "button" && part.at.length === 4) {
      join(stripOf(part.at[0] as Hole), stripOf(part.at[2] as Hole));
      join(stripOf(part.at[1] as Hole), stripOf(part.at[3] as Hole));
    }
  }
  for (const wire of circuit.wires) join(stripOf(wire.from), stripOf(wire.to));
  const order = [...parent.keys()].sort((left, right) => stripRank(left) - stripRank(right));
  const numbers = new Map<string, number>();
  const nets = new Map<string, number>();
  for (const strip of order) {
    const top = root(strip);
    if (!numbers.has(top)) numbers.set(top, numbers.size);
    nets.set(strip, numbers.get(top) as number);
  }
  return nets;
}

function stripRank(strip: string): number {
  const rails = ["tp", "tn", "bp", "bn"];
  if (rails.includes(strip)) return rails.indexOf(strip);
  return 10 + Number(strip.slice(0, -1)) * 2 + (strip.endsWith("t") ? 0 : 1);
}

export function stripName(hole: Hole): string {
  const split = splitHole(hole);
  if (split === null) return hole;
  if (split.row === "tp") return "the bottom + rail";
  if (split.row === "tn") return "the bottom − rail";
  if (split.row === "bp") return "the top + rail";
  if (split.row === "bn") return "the top − rail";
  return `column ${split.column} (${split.row <= "e" ? "a–e" : "f–j"})`;
}

export function stripPath(strip: string, board: Board): string {
  if (/^[tb][pn]$/.test(strip)) return `M${pitch} ${holePoint(`${strip}1`).y}H${columnsOf(board) * pitch}`;
  const column = strip.slice(0, -1);
  const [from, to] = (strip.endsWith("t") ? ["e", "a"] : ["j", "f"]).map((row) => holePoint(`${row}${column}`)) as [Point, Point];
  return `M${from.x} ${from.y}V${to.y}`;
}

export function leastScale(board: Board, size: Size): number {
  return Math.min(fitView(worldBox(board), size).k, fitView(grown(boardBox(board), 6), size).k);
}

export const cornerRoom = 64;

export function clampView(view: View, board: Board, size: Size, cover: Cover = noCover, bounds?: Box): View {
  const world = bounds ?? worldBox(board);
  const room = inside(size, cover);
  const k = clamp(view.k, leastScale(board, size), mostPitchPx / pitch);
  const slack = bounds === undefined ? 36 : 24;
  const axis = (offset: number, start: number, length: number, from: number, span: number, lift: number, sink: boolean): number => {
    if (length * k <= span) return clamp(offset, Math.min(from - start * k, from + span - lift - (start + length) * k), sink ? from + span - (start + length) * k : from + (span - length * k) / 2 - start * k);
    return clamp(offset, from + span - Math.max(slack, lift) - (start + length) * k, from + slack - start * k);
  };
  return { k, x: axis(view.x, world.x, world.width, room.x, room.width, 0, true), y: axis(view.y, world.y, world.height, room.y, room.height, cover.bottom > 0 || bounds === undefined ? 0 : cornerRoom, bounds === undefined) };
}

export function zoomAbout(view: View, point: Point, factor: number, board: Board, size: Size): View {
  const k = clamp(view.k * factor, leastScale(board, size), mostPitchPx / pitch);
  const ratio = k / view.k;
  return { k, x: point.x - (point.x - view.x) * ratio, y: point.y - (point.y - view.y) * ratio };
}

export function pinched(view: View, before: { middle: Point; spread: number }, after: { middle: Point; spread: number }, board: Board, size: Size): View {
  const factor = before.spread > 0 && after.spread > 0 ? after.spread / before.spread : 1;
  const zoomed = zoomAbout(view, before.middle, factor, board, size);
  return { k: zoomed.k, x: zoomed.x + after.middle.x - before.middle.x, y: zoomed.y + after.middle.y - before.middle.y };
}

export function zoomedTo(view: View, point: Point, board: Board, size: Size, cover: Cover = noCover, bounds?: Box): View {
  const world = toWorld(view, point);
  const k = Math.max(view.k, tapZoomScale(board, size, cover));
  const room = inside(size, cover);
  const centre = { x: room.x + room.width / 2, y: room.y + room.height / 2 };
  const target = { x: point.x + (centre.x - point.x) * 0.3, y: point.y + (centre.y - point.y) * 0.3 };
  return clampView({ k, x: target.x - world.x * k, y: target.y - world.y * k }, board, size, cover, bounds);
}

export function framed(view: View, box: Box, board: Board, size: Size, cover: Cover, bounds?: Box, pad = 16): View {
  const room = inside(size, cover);
  const most = Math.min((room.width - 2 * pad) / box.width, (room.height - 2 * pad) / box.height);
  if (view.k <= most) return shownWhole(view, box, board, size, cover, pad, bounds);
  const k = Math.max(leastScale(board, size), most);
  return clampView({ k, x: room.x + room.width / 2 - (box.x + box.width / 2) * k, y: room.y + room.height / 2 - (box.y + box.height / 2) * k }, board, size, cover, bounds);
}

export function shownWhole(view: View, box: Box, board: Board, size: Size, cover: Cover, pad = 16, bounds?: Box): View {
  const room = inside(size, cover);
  const left = box.x * view.k + view.x;
  const top = box.y * view.k + view.y;
  const right = left + box.width * view.k;
  const bottom = top + box.height * view.k;
  let dx = 0;
  let dy = 0;
  if (box.width * view.k + 2 * pad > room.width) dx = room.x + room.width / 2 - (left + right) / 2;
  else if (left < room.x + pad) dx = room.x + pad - left;
  else if (right > room.x + room.width - pad) dx = room.x + room.width - pad - right;
  if (box.height * view.k + 2 * pad > room.height) dy = room.y + room.height / 2 - (top + bottom) / 2;
  else if (top < room.y + pad) dy = room.y + pad - top;
  else if (bottom > room.y + room.height - pad) dy = room.y + room.height - pad - bottom;
  if (dx === 0 && dy === 0) return view;
  return clampView({ k: view.k, x: view.x + dx, y: view.y + dy }, board, size, cover, bounds);
}

export function between(from: View, to: View, t: number): View {
  const eased = 1 - (1 - t) * (1 - t) * (1 - t);
  const k = from.k * (to.k / from.k) ** eased;
  return { k, x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased };
}

export function sameView(a: View, b: View): boolean {
  return Math.abs(a.k - b.k) < 1e-4 && Math.abs(a.x - b.x) < 0.25 && Math.abs(a.y - b.y) < 0.25;
}

export function loupeScale(view: View): number {
  return Math.min(mostPitchPx / pitch, Math.max(view.k * 2.5, 44 / pitch));
}

export type LoupeSpot = { x: number; y: number; side: "above" | "left" | "right" | "below" };

export function loupeSpot(finger: Point, size: Size): LoupeSpot {
  const half = loupeSize / 2;
  const lift = half + 52;
  const edge = 6;
  const label = 30;
  if (finger.y - lift - half - label >= edge) return { x: clamp(finger.x, half + edge, size.width - half - edge), y: finger.y - lift, side: "above" };
  const y = clamp(finger.y, half + edge + label, Math.max(half + edge + label, size.height - half - edge));
  if (finger.x - lift - half >= edge && finger.x >= size.width / 2) return { x: finger.x - lift, y, side: "left" };
  if (finger.x + lift + half <= size.width - edge) return { x: finger.x + lift, y, side: "right" };
  if (finger.x - lift - half >= edge) return { x: finger.x - lift, y, side: "left" };
  return { x: clamp(finger.x, half + edge, size.width - half - edge), y: Math.min(size.height - half - edge, finger.y + lift + label), side: "below" };
}

export function loupeView(view: View, finger: Point): View {
  const k = loupeScale(view);
  const world = toWorld(view, finger);
  return { k, x: loupeSize / 2 - world.x * k, y: loupeSize / 2 - world.y * k };
}

const bandColours: readonly string[] = ["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey", "white"];

export function resistorBands(ohms: number): string[] {
  if (!Number.isFinite(ohms) || ohms <= 0) return ["black", "black", "black", "gold"];
  let exponent = Math.floor(Math.log10(ohms)) - 1;
  let digits = Math.round(ohms / 10 ** exponent);
  if (digits >= 100) {
    digits = Math.round(digits / 10);
    exponent += 1;
  }
  const multiplier = exponent === -1 ? "gold" : exponent === -2 ? "silver" : (bandColours[exponent] ?? "white");
  return [bandColours[Math.floor(digits / 10)] as string, bandColours[digits % 10] as string, multiplier, "gold"];
}

export const holeKeys: readonly string[] = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"];

export function keyStep(hole: Hole, key: string, board: Board): Hole {
  const split = splitHole(hole);
  if (split === null) return "a1";
  const columns = columnsOf(board);
  let row = split.rowIndex;
  let column = Math.min(columns, Math.max(1, split.column));
  if (key === "ArrowLeft") column -= 1;
  else if (key === "ArrowRight") column += 1;
  else if (key === "ArrowUp") row -= 1;
  else if (key === "ArrowDown") row += 1;
  else if (key === "Home") column = 1;
  else if (key === "End") column = columns;
  else if (key === "PageUp") column -= 5;
  else if (key === "PageDown") column += 5;
  column = Math.min(columns, Math.max(1, column));
  return holeNamed(row, column, board) ?? hole;
}

export function startHole(view: View, size: Size, board: Board, cover: Cover = noCover): Hole {
  const room = inside(size, cover);
  const middle = toWorld(view, { x: room.x + room.width / 2, y: room.y + room.height / 2 });
  return nearestHole(middle, board, Number.POSITIVE_INFINITY) ?? "a1";
}

export function aimRelease(pitchSeen: number, slid: boolean): "zoom" | "drop" {
  return pitchSeen < actPitchPx && !slid ? "zoom" : "drop";
}
