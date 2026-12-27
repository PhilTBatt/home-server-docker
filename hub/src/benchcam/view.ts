import { flatColumns, flatTall, type FlatBoard, type Spot } from "./flat.js";

export type Size = { width: number; height: number };
export type Placed = { k: number; x: number; y: number };
export type Edge = { x0: number; y0: number; x1: number; y1: number };

export const boardMargin = 1.6;
export const holeMargin = 0.7;
export const mostZoom = 6;
export const settleShare = 0.06;

export function outlineOf(board: FlatBoard, margin = boardMargin): Spot[] {
  const right = flatColumns[board] - 1 + margin;
  const bottom = flatTall + margin;
  return [
    { x: -margin, y: -margin },
    { x: right, y: -margin },
    { x: right, y: bottom },
    { x: -margin, y: bottom },
  ];
}

export function edgeOf(spots: readonly Spot[]): Edge {
  return { x0: Math.min(...spots.map((spot) => spot.x)), y0: Math.min(...spots.map((spot) => spot.y)), x1: Math.max(...spots.map((spot) => spot.x)), y1: Math.max(...spots.map((spot) => spot.y)) };
}

export function fitAll(stage: Size, picture: Size): Placed {
  if (stage.width <= 0 || stage.height <= 0 || picture.width <= 0 || picture.height <= 0) return { k: 1, x: 0, y: 0 };
  const k = Math.min(stage.width / picture.width, stage.height / picture.height);
  return { k, x: (stage.width - picture.width * k) / 2, y: (stage.height - picture.height * k) / 2 };
}

function within(value: number, size: number, room: number): number {
  return size <= room ? (room - size) / 2 : Math.min(0, Math.max(room - size, value));
}

export function fitEdge(stage: Size, picture: Size, edge: Edge): Placed {
  const whole = fitAll(stage, picture);
  const wide = Math.max(1, edge.x1 - edge.x0);
  const high = Math.max(1, edge.y1 - edge.y0);
  const k = Math.min(whole.k * mostZoom, Math.max(whole.k, Math.min(stage.width / wide, stage.height / high)));
  const x = stage.width / 2 - ((edge.x0 + edge.x1) / 2) * k;
  const y = stage.height / 2 - ((edge.y0 + edge.y1) / 2) * k;
  return { k, x: within(x, picture.width * k, stage.width), y: within(y, picture.height * k, stage.height) };
}

export function isCut(placed: Placed, edge: Edge, stage: Size): boolean {
  return edge.x0 * placed.k + placed.x < 0 || edge.y0 * placed.k + placed.y < 0 || edge.x1 * placed.k + placed.x > stage.width || edge.y1 * placed.k + placed.y > stage.height;
}

export function settled(was: Placed | null, next: Placed, stage: Size, holes: Edge | null = null): Placed {
  if (was === null || (holes !== null && isCut(was, holes, stage) && !isCut(next, holes, stage))) return next;
  const far = Math.max(stage.width, stage.height) * settleShare;
  return Math.abs(was.k - next.k) > next.k * settleShare || Math.abs(was.x - next.x) > far || Math.abs(was.y - next.y) > far ? next : was;
}

export function toPicture(placed: Placed, at: Spot): Spot {
  return { x: (at.x - placed.x) / placed.k, y: (at.y - placed.y) / placed.k };
}

export function onPicture(at: Spot, picture: Size): boolean {
  return at.x >= 0 && at.y >= 0 && at.x <= picture.width && at.y <= picture.height;
}
