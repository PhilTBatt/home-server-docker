import { footprint, type Item, type ItemKind, type Part, type PartKind, type Projector, type RoomSize } from "./settings.js";

export type Surface = "back wall" | "front wall" | "left wall" | "right wall" | "floor" | "ceiling" | "item";
export type Hit = { x: number; y: number; z: number; on: Surface; item: string | null };
export type PartBeam = { kind: PartKind; corners: Hit[]; landsOn: string[] };
export type Beam = {
  lens: { x: number; y: number; z: number };
  centre: Hit;
  corners: Hit[];
  distance: number;
  width: number;
  height: number;
  surface: string;
  landsOn: string[];
  fits: boolean;
  parts: PartBeam[];
};
export type BeamResult = { beam: Beam | null; why: string | null };

type Vector = [number, number, number];

export const pictureAspect = 9 / 16;
const nearest = 0.5;

const kindWords: Record<ItemKind, string> = {
  bed: "bed",
  desk: "desk",
  sofa: "sofa",
  chair: "chair",
  table: "table",
  shelf: "shelf",
  wardrobe: "wardrobe",
  drawers: "drawers",
  "tv-stand": "TV stand",
  rug: "rug",
  lamp: "lamp",
  plant: "plant",
  speaker: "speaker",
  screen: "screen",
  door: "door",
  window: "window",
  box: "box",
};

export function itemWords(item: Pick<Item, "kind" | "name">): string {
  return item.name === "" ? kindWords[item.kind] : item.name;
}

function radians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function axes(aim: number, tilt: number): { forward: Vector; right: Vector; up: Vector } {
  const a = radians(aim);
  const t = radians(tilt);
  const forward: Vector = [Math.sin(a) * Math.cos(t), -Math.cos(a) * Math.cos(t), Math.sin(t)];
  const right: Vector = [Math.cos(a), Math.sin(a), 0];
  const up: Vector = [-Math.sin(a) * Math.sin(t), Math.cos(a) * Math.sin(t), Math.cos(t)];
  return { forward, right, up };
}

export function boxOf(item: Item): { min: Vector; max: Vector } {
  const { across, along } = footprint(item);
  return { min: [item.x - across / 2, item.y - along / 2, item.z], max: [item.x + across / 2, item.y + along / 2, item.z + item.height] };
}

function enterBox(origin: Vector, direction: Vector, min: Vector, max: Vector): number | null {
  let near = -Infinity;
  let far = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(direction[i]) < 1e-12) {
      if (origin[i] < min[i] || origin[i] > max[i]) return null;
      continue;
    }
    const a = (min[i] - origin[i]) / direction[i];
    const b = (max[i] - origin[i]) / direction[i];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  if (near > far || near <= 1e-9) return null;
  return near;
}

function leaveRoom(origin: Vector, direction: Vector, room: RoomSize): { t: number; on: Surface } {
  const sides: [number, Surface, Surface][] = [
    [room.width, "right wall", "left wall"],
    [room.depth, "front wall", "back wall"],
    [room.height, "ceiling", "floor"],
  ];
  let best = { t: Infinity, on: "floor" as Surface };
  sides.forEach(([size, high, low], i) => {
    if (Math.abs(direction[i]) < 1e-12) return;
    const t = direction[i] > 0 ? (size - origin[i]) / direction[i] : -origin[i] / direction[i];
    if (t < best.t) best = { t, on: direction[i] > 0 ? high : low };
  });
  return best;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

export function cast(origin: Vector, direction: Vector, room: RoomSize, items: readonly Item[]): Hit {
  let best = leaveRoom(origin, direction, room);
  let item: string | null = null;
  for (const one of items) {
    const { min, max } = boxOf(one);
    const t = enterBox(origin, direction, min, max);
    if (t !== null && t < best.t) {
      best = { t, on: "item" };
      item = one.id;
    }
  }
  return { x: round(origin[0] + direction[0] * best.t), y: round(origin[1] + direction[1] * best.t), z: round(origin[2] + direction[2] * best.t), on: best.on, item };
}

function rayAt(projector: Projector, across: number, upward: number): Vector {
  const { forward, right, up } = axes(projector.aim, projector.tilt);
  const wide = 1 / projector.throw;
  const tall = wide * pictureAspect;
  return [0, 1, 2].map((i) => forward[i] + across * wide * right[i] + upward * tall * up[i]) as Vector;
}

function hitWords(hit: Hit, items: readonly Item[]): string {
  if (hit.on !== "item") return hit.on;
  const item = items.find((one) => one.id === hit.item);
  return item === undefined ? "something" : itemWords(item);
}

function sameSurface(a: Hit, b: Hit): boolean {
  return a.on === b.on && a.item === b.item;
}

function landsOn(hits: readonly Hit[], items: readonly Item[]): string[] {
  return [...new Set(hits.map((hit) => hitWords(hit, items)))];
}

function partCorners(part: Part): [number, number][] {
  return [
    [part.left - 0.5, 0.5 - part.top],
    [part.left + part.width - 0.5, 0.5 - part.top],
    [part.left + part.width - 0.5, 0.5 - part.top - part.height],
    [part.left - 0.5, 0.5 - part.top - part.height],
  ];
}

export function beamOf(projector: Projector | null, room: RoomSize | null, items: readonly Item[]): BeamResult {
  if (projector === null) return { beam: null, why: "No projector is placed in this layout" };
  if (room === null) return { beam: null, why: "The room's size isn't set yet" };
  const lens: Vector = [projector.x, projector.y, projector.z];
  if (projector.x < nearest || projector.y < nearest || projector.z < nearest || projector.x > room.width - nearest || projector.y > room.depth - nearest || projector.z > room.height - nearest) {
    return { beam: null, why: "The projector is outside the room" };
  }
  const centre = cast(lens, rayAt(projector, 0, 0), room, items);
  const corners = (
    [
      [-0.5, 0.5],
      [0.5, 0.5],
      [0.5, -0.5],
      [-0.5, -0.5],
    ] as const
  ).map(([across, upward]) => cast(lens, rayAt(projector, across, upward), room, items));
  const distance = Math.hypot(centre.x - lens[0], centre.y - lens[1], centre.z - lens[2]);
  const width = distance / projector.throw;
  const parts = projector.parts.map((part) => {
    const hits = partCorners(part).map(([across, upward]) => cast(lens, rayAt(projector, across, upward), room, items));
    return { kind: part.kind, corners: hits, landsOn: landsOn(hits, items) };
  });
  return {
    beam: {
      lens: { x: projector.x, y: projector.y, z: projector.z },
      centre,
      corners,
      distance: Math.round(distance),
      width: Math.round(width),
      height: Math.round(width * pictureAspect),
      surface: hitWords(centre, items),
      landsOn: landsOn([centre, ...corners], items),
      fits: corners.every((corner) => sameSurface(corner, centre)),
      parts,
    },
    why: null,
  };
}
