import type { Bounds, Vec } from "../model/view.js";

export type Where = "start" | "above" | "below" | "left" | "right" | "front" | "back" | "inside";
export type Way = "as-printed" | "upside-down" | "on-its-side" | "stood-up";
export type ScenePiece = { id: string; name: string; min: Vec; max: Vec; size: Vec; yaw: number; middle: Vec };
export type SceneStep = { pieces: string[]; on: string | null; where: Where; way: Way; stop: string };
export type Scene = { places: "real" | "rough"; pieces: ScenePiece[]; steps: SceneStep[] };
export type Tilt = { axis: "x" | "y"; quarters: 0 | 1 | 2 };
export type Look = "done" | "now" | "later" | "clear" | "hidden";
export type Pose = { id: string; look: Look; at: Vec; from: Vec; tilt: Tilt; yaw: number; middle: Vec };
export type StepPoses = { poses: Pose[]; bounds: Bounds };

type Spot = { at: Vec; half: Vec; tilt: Tilt };
type Move = { ids: string[]; to: Map<string, Spot>; from: Map<string, Vec>; toward: Vec };
type Member = { id: string; half: Vec };
type Slot = { on: string; at: Vec };
type Plan = { before: Map<string, Spot>[]; moves: Move[] };

export const gapShare = 0.1;
export const stillShare = 0.45;
export const mostSpread = 1.1;
export const overhang = 1.1;
export const offTheFloor = 0.06;
export const touching = 0.01;
const flat: Tilt = { axis: "x", quarters: 0 };
const towards: Readonly<Record<Where, Vec>> = { start: [0, 0, 1], above: [0, 0, 1], inside: [0, 0, 1], below: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0], front: [0, -1, 0], back: [0, 1, 0] };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isVec(value: unknown): value is Vec {
  return Array.isArray(value) && value.length === 3 && value.every((one) => typeof one === "number" && Number.isFinite(one));
}

function isPiece(value: unknown): value is ScenePiece {
  return isObject(value) && typeof value.id === "string" && /^p[1-9]\d?$/.test(value.id) && typeof value.name === "string" && value.name.length > 0 && value.name.length <= 80 && isVec(value.min) && isVec(value.max) && isVec(value.size) && isVec(value.middle) && typeof value.yaw === "number" && Number.isFinite(value.yaw);
}

export function readScene(value: unknown): Scene | null {
  if (!isObject(value) || (value.places !== "real" && value.places !== "rough") || !Array.isArray(value.pieces) || !Array.isArray(value.steps)) return null;
  if (value.pieces.length < 1 || value.pieces.length > 40 || !value.pieces.every(isPiece) || value.steps.length > 40) return null;
  const ids = value.pieces.map((piece) => (piece as ScenePiece).id);
  const steps: SceneStep[] = [];
  for (const one of value.steps as unknown[]) {
    if (!isObject(one) || !Array.isArray(one.pieces) || !one.pieces.every((id) => typeof id === "string" && ids.includes(id))) return null;
    if (!(one.on === null || (typeof one.on === "string" && ids.includes(one.on))) || typeof one.where !== "string" || !Object.hasOwn(towards, one.where)) return null;
    if (typeof one.way !== "string" || !["as-printed", "upside-down", "on-its-side", "stood-up"].includes(one.way) || typeof one.stop !== "string" || one.stop.length > 80) return null;
    steps.push({ pieces: one.pieces as string[], on: one.on as string | null, where: one.where as Where, way: one.way as Way, stop: one.stop });
  }
  return { places: value.places, pieces: value.pieces as ScenePiece[], steps };
}

const add = (a: Vec, b: Vec, by = 1): Vec => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by];
const less = (a: Vec, b: Vec): Vec => add(a, b, -1);
const boxOf = (spot: Pick<Spot, "at" | "half">): Bounds => ({ min: less(spot.at, spot.half), max: add(spot.at, spot.half) });
const middleOf = (box: Bounds): Vec => add(box.min, less(box.max, box.min), 0.5);
const halfOf = (box: Bounds): Vec => less(box.max, box.min).map((one) => one / 2) as Vec;
const inEachOther = (a: Bounds, b: Bounds): boolean => [0, 1, 2].every((axis) => a.min[axis] < b.max[axis] - touching && a.max[axis] > b.min[axis] + touching);

export function around(boxes: readonly Bounds[]): Bounds | null {
  if (boxes.length === 0) return null;
  const pick = (choose: (...values: number[]) => number, side: "min" | "max"): Vec => [0, 1, 2].map((axis) => choose(...boxes.map((box) => box[side][axis]))) as Vec;
  return { min: pick(Math.min, "min"), max: pick(Math.max, "max") };
}

const spanOf = (box: Bounds): number => Math.max(1, ...[0, 1, 2].map((axis) => box.max[axis] - box.min[axis]));

export function tiltOf(way: Way, size?: Vec): Tilt {
  if (way === "upside-down") return { axis: "x", quarters: 2 };
  if (way === "on-its-side") return { axis: "x", quarters: 1 };
  const upright = size !== undefined && size[2] >= Math.max(size[0], size[1]);
  return way === "stood-up" && !upright ? { axis: "y", quarters: 1 } : flat;
}

export function halfAfter(size: Vec, tilt: Tilt): Vec {
  const [x, y, z] = [size[0] / 2, size[1] / 2, size[2] / 2];
  if (tilt.quarters % 2 === 0) return [x, y, z];
  return tilt.axis === "x" ? [x, z, y] : [z, y, x];
}

function inLine(halves: readonly number[], room: number): number[] | null {
  if (halves.length === 1) return [0];
  const full = halves.reduce((sum, half) => sum + half * 2, 0);
  if (full > room * overhang) return null;
  const gap = Math.max(0, room - full) / (halves.length - 1);
  let at = -Math.max(room, full) / 2;
  return halves.map((half) => {
    const middle = at + half;
    at += half * 2 + gap;
    return middle;
  });
}

function inLanes(halves: readonly Vec[], room: readonly [number, number], long: 0 | 1, lanes: number): [number, number][] | null {
  const short = (1 - long) as 0 | 1;
  const each = Math.ceil(halves.length / lanes);
  const rows = Array.from({ length: Math.ceil(halves.length / each) }, (_, lane) => halves.slice(lane * each, (lane + 1) * each));
  const across = inLine(rows.map((row) => Math.max(...row.map((half) => half[short]))), room[short]);
  if (across === null) return null;
  const spots: [number, number][] = [];
  for (const [lane, row] of rows.entries()) {
    const along = inLine(row.map((half) => half[long]), room[long]);
    if (along === null) return null;
    for (const at of along) spots.push(long === 0 ? [at, across[lane]] : [across[lane], at]);
  }
  return spots;
}

function sharedOut(halves: readonly Vec[], room: readonly [number, number]): [number, number][] | null {
  const count = halves.length;
  const slack = (axis: 0 | 1): number => room[axis] - halves.reduce((sum, half) => sum + half[axis] * 2, 0);
  const long = (count < 4 ? slack(0) >= slack(1) : room[0] >= room[1]) ? 0 : 1;
  const lanes = count < 4 ? 1 : count === 4 ? 2 : Math.max(1, Math.round(Math.sqrt((count * Math.min(...room)) / Math.max(1, ...room))));
  const other = (1 - long) as 0 | 1;
  const tries: [0 | 1, number][] = [[long, lanes], ...halves.flatMap((_, index): [0 | 1, number][] => [[long, index + 1], [other, index + 1]])];
  for (const [along, many] of tries) {
    const spots = inLanes(halves, room, along, many);
    if (spots !== null) return spots;
  }
  return null;
}

function slotsOn(half: Vec, where: Where, members: readonly Member[]): Map<string, Vec> {
  const toward = towards[where];
  const axis = toward.findIndex((one) => one !== 0);
  const other = axis === 0 ? 1 : 0;
  const room: [number, number] = [half[0] * 2, half[1] * 2];
  const spread = (some: readonly Member[]): [number, number][] | null => {
    if (axis === 2) return sharedOut(some.map((one) => one.half), room);
    return inLine(some.map((one) => one.half[other]), room[other])?.map((at): [number, number] => (axis === 0 ? [0, at] : [at, 0])) ?? null;
  };
  const layers: Member[][] = [];
  for (const one of members) {
    const last = layers[layers.length - 1];
    if (last !== undefined && spread([...last, one]) !== null) last.push(one);
    else layers.push([one]);
  }
  const slots = new Map<string, Vec>();
  let out = where === "inside" ? half[2] * (2 * offTheFloor - 1) : half[axis];
  for (const layer of layers) {
    const spots = spread(layer) as [number, number][];
    layer.forEach((one, index) => {
      const at: Vec = [...spots[index], one.half[2] - half[2]];
      at[axis] = toward[axis] * (out + one.half[axis]);
      slots.set(one.id, at);
    });
    out += 2 * Math.max(...layer.map((one) => one.half[axis]));
  }
  return slots;
}

const roomIn = (half: Vec): number => half[0] * half[1] * half[2];

function restsOn(step: SceneStep, placed: ReadonlyMap<string, Vec>): string | null {
  if (step.where === "start") return null;
  if (step.on !== null) return placed.has(step.on) ? step.on : null;
  const there = [...placed];
  if (there.length < 2 || step.where === "inside") return there.reduce<[string, Vec] | null>((best, one) => (best === null || roomIn(one[1]) > roomIn(best[1]) ? one : best), null)?.[0] ?? null;
  return null;
}

function slotsFor(scene: Scene, halfFor: (id: string, step: SceneStep) => Vec): Map<string, Slot> {
  const placed = new Map<string, Vec>();
  const groups = new Map<string, { on: string; where: Where; members: Member[] }>();
  for (const step of scene.steps) {
    const fresh = step.pieces.filter((id) => !placed.has(id)).map((id): Member => ({ id, half: halfFor(id, step) }));
    const on = restsOn(step, placed);
    if (on !== null && fresh.length > 0) {
      const key = `${on} ${step.where}`;
      const group = groups.get(key) ?? { on, where: step.where, members: [] };
      group.members.push(...fresh);
      groups.set(key, group);
    }
    for (const one of fresh) placed.set(one.id, one.half);
  }
  const slots = new Map<string, Slot>();
  for (const { on, where, members } of groups.values()) for (const [id, at] of slotsOn(placed.get(on) as Vec, where, members)) slots.set(id, { on, at });
  return slots;
}

function beside(members: readonly Member[], tilts: ReadonlyMap<string, Tilt>, others: Bounds | null): Map<string, Spot> {
  const spots = new Map<string, Spot>();
  let x = others === null ? 0 : others.max[0] + spanOf(others) * 0.3;
  for (const { id, half } of members) {
    spots.set(id, { at: [x + half[0], 0, half[2]], half, tilt: tilts.get(id) as Tilt });
    x += half[0] * 2 + Math.max(4, half[0] * 0.3);
  }
  return spots;
}

function pushedClear(to: Map<string, Spot>, others: readonly (readonly [string, Spot])[], toward: Vec, roomy: ReadonlySet<string>): Map<string, Spot> {
  const axis = toward.findIndex((one) => one !== 0);
  const still = others.filter(([id]) => !roomy.has(id)).map(([, spot]) => boxOf(spot));
  let by = 0;
  for (let more = 1; more > 0; by += more) {
    more = 0;
    for (const spot of to.values()) {
      const box = boxOf({ at: add(spot.at, toward, by), half: spot.half });
      for (const one of still) if (inEachOther(box, one)) more = Math.max(more, toward[axis] > 0 ? one.max[axis] - box.min[axis] : box.max[axis] - one.min[axis]);
    }
  }
  return new Map([...to].map(([id, spot]) => [id, { ...spot, at: add(spot.at, toward, by) }]));
}

function guessed(scene: Scene): (step: SceneStep, placed: ReadonlyMap<string, Spot>) => Map<string, Spot> {
  const pieces = new Map(scene.pieces.map((piece) => [piece.id, piece]));
  const tilts = new Map<string, Tilt>();
  const slots = slotsFor(scene, (id, step) => {
    const { size } = pieces.get(id) as ScenePiece;
    tilts.set(id, tiltOf(step.way, size));
    return halfAfter(size, tilts.get(id) as Tilt);
  });
  const lumps = new Map<string, string>();
  const within = new Map<string, Set<string>>();
  return (step, placed) => {
    const fresh = step.pieces.filter((id) => !placed.has(id)).map((id): Member => ({ id, half: halfAfter((pieces.get(id) as ScenePiece).size, tilts.get(id) as Tilt) }));
    if (step.where === "start" || placed.size === 0) {
      for (const one of fresh) lumps.set(one.id, fresh[0].id);
      return beside(fresh, tilts, around([...placed.values()].map(boxOf)));
    }
    const on = fresh.length > 0 ? (slots.get(fresh[0].id)?.on ?? null) : step.on !== null && placed.has(step.on) ? step.on : null;
    const joins = on === null ? [...lumps.values()][0] : (lumps.get(on) as string);
    const moved = new Set(fresh.length > 0 ? [] : step.pieces.map((id) => lumps.get(id)).filter((lump) => lump !== joins));
    if (fresh.length === 0 && moved.size === 0) return new Map(step.pieces.map((id) => [id, placed.get(id) as Spot]));
    const others = [...placed].filter(([id]) => !moved.has(lumps.get(id)));
    const target = on === null ? (around(others.map(([, spot]) => boxOf(spot))) as Bounds) : boxOf(placed.get(on) as Spot);
    const middle = middleOf(target);
    let to: Map<string, Spot>;
    if (fresh.length > 0) {
      const spread = on === null ? slotsOn(halfOf(target), step.where, fresh) : null;
      to = new Map(fresh.map(({ id, half }) => [id, { at: add(middle, spread?.get(id) ?? (slots.get(id) as Slot).at), half, tilt: tilts.get(id) as Tilt }]));
    } else {
      const lump = [...placed].filter(([id]) => moved.has(lumps.get(id)));
      const box = around(lump.map(([, spot]) => boxOf(spot))) as Bounds;
      const by = less(add(middle, slotsOn(halfOf(target), step.where, [{ id: "all", half: halfOf(box) }]).get("all") as Vec), middleOf(box));
      to = new Map(lump.map(([id, spot]) => [id, { ...spot, at: add(spot.at, by) }]));
    }
    const roomy = new Set([...(on === null ? [] : (within.get(on) ?? [])), ...(on !== null && step.where === "inside" ? [on] : [])]);
    for (const id of to.keys()) {
      lumps.set(id, joins);
      within.set(id, new Set([...(within.get(id) ?? []), ...roomy]));
    }
    return pushedClear(to, others, towards[step.where], roomy);
  };
}

function clearOf(moving: Bounds, still: Bounds | null, toward: Vec, gap: number): number {
  const axis = toward.findIndex((one) => one !== 0);
  if (still === null || axis < 0) return gap;
  const over = toward[axis] > 0 ? still.max[axis] - moving.min[axis] : moving.max[axis] - still.min[axis];
  return Math.max(0, over) + gap;
}

export function planOf(scene: Scene): Plan {
  const pieces = new Map(scene.pieces.map((piece) => [piece.id, piece]));
  const placed = new Map<string, Spot>();
  const before: Map<string, Spot>[] = [];
  const moves: Move[] = [];
  const guess = guessed(scene);
  const known = (step: SceneStep): Map<string, Spot> => {
    const fresh = step.pieces.filter((id) => !placed.has(id));
    const moving = fresh.length > 0 ? fresh : step.where === "start" ? [] : step.pieces;
    return new Map(moving.map((id) => [id, { at: middleOf(pieces.get(id) as ScenePiece), half: halfOf(pieces.get(id) as ScenePiece), tilt: flat }]));
  };
  for (const step of scene.steps) {
    before.push(new Map(placed));
    const rough = scene.places === "rough";
    const to = rough ? guess(step, placed) : known(step);
    const toward = towards[step.where];
    const from = new Map<string, Vec>();
    const landing = around([...to.values()].map(boxOf));
    if (landing !== null) {
      const still = around([...placed].filter(([id]) => !to.has(id)).map(([, spot]) => boxOf(spot)));
      const whole = around([landing, ...(still === null ? [] : [still])]) as Bounds;
      const away = clearOf(landing, still, toward, spanOf(whole) * (still === null ? 0.35 : gapShare));
      for (const [id, spot] of to) from.set(id, rough && placed.has(id) ? (placed.get(id) as Spot).at : add(spot.at, toward, away));
    }
    moves.push({ ids: step.pieces, to, from, toward });
    for (const [id, spot] of to) placed.set(id, spot);
  }
  return { before, moves };
}

export function posesAt(scene: Scene, step: number, plan: Plan = planOf(scene)): StepPoses {
  const index = Math.min(Math.max(0, step - 1), Math.max(0, scene.steps.length - 1));
  const now = plan.moves[index];
  const done = plan.before[index] ?? new Map<string, Spot>();
  const spots = new Map<string, { look: Look; spot: Spot; from: Vec }>();
  if (now === undefined) {
    const loose = scene.places === "real" ? null : 0;
    let x = 0;
    for (const piece of scene.pieces) {
      const half = loose === null ? (less(piece.max, piece.min).map((one) => one / 2) as Vec) : halfAfter(piece.size, flat);
      const at: Vec = loose === null ? add(piece.min, less(piece.max, piece.min), 0.5) : [x + half[0], 0, half[2]];
      x += half[0] * 2 + 8;
      spots.set(piece.id, { look: "done", spot: { at, half, tilt: flat }, from: at });
    }
  } else {
    for (const [id, spot] of done) if (!now.to.has(id)) spots.set(id, { look: now.ids.includes(id) ? "now" : "done", spot, from: spot.at });
    for (const [id, spot] of now.to) spots.set(id, { look: "now", spot, from: now.from.get(id) as Vec });
    if (scene.steps[index].where === "inside" || scene.places === "rough") {
      for (const [id, one] of spots) {
        if (one.look !== "done") continue;
        const box = boxOf(one.spot);
        const hides = [...now.to.values()].some((spot) => [0, 1, 2].every((axis) => box.min[axis] <= spot.at[axis] && box.max[axis] >= spot.at[axis]));
        if (hides) one.look = "clear";
      }
    }
    const built = around([...spots.values()].flatMap((one) => [boxOf(one.spot), boxOf({ at: one.from, half: one.spot.half })])) as Bounds | null;
    const waiting: { id: string; spot: Spot; toward: Vec; away: number }[] = [];
    let edge = built;
    for (const move of plan.moves.slice(index + 1)) {
      const coming = [...move.to].filter(([id]) => !spots.has(id) && !waiting.some((one) => one.id === id));
      const landing = around(coming.map(([, spot]) => boxOf(spot)));
      if (landing === null) continue;
      const gap = spanOf(edge ?? landing) * gapShare * 0.6;
      const away = clearOf(landing, edge, move.toward, gap);
      for (const [id, spot] of coming) waiting.push({ id, spot, toward: move.toward, away });
      const pushed = { min: add(landing.min, move.toward, away), max: add(landing.max, move.toward, away) };
      edge = around([pushed, ...(edge === null ? [] : [edge])]);
    }
    const furthest = Math.max(0, ...waiting.map((one) => one.away));
    const most = built === null ? Infinity : spanOf(built) * mostSpread;
    const squeeze = furthest > most ? most / furthest : 1;
    for (const one of waiting) {
      const at = add(one.spot.at, one.toward, one.away * squeeze);
      spots.set(one.id, { look: "later", spot: { ...one.spot, at }, from: at });
    }
  }
  const poses = scene.pieces.map((piece): Pose => {
    const one = spots.get(piece.id);
    const lie = scene.places === "real" ? { yaw: 0, middle: add(piece.min, less(piece.max, piece.min), 0.5) } : { yaw: piece.yaw, middle: piece.middle };
    return one === undefined ? { id: piece.id, look: "hidden", at: lie.middle, from: lie.middle, tilt: flat, ...lie } : { id: piece.id, look: one.look, at: one.spot.at, from: one.from, tilt: one.spot.tilt, ...lie };
  });
  const bounds = around([...spots.values()].flatMap((one) => [boxOf(one.spot), boxOf({ at: one.from, half: one.spot.half })])) ?? { min: [-1, -1, -1], max: [1, 1, 1] };
  return { poses, bounds };
}

export function afterStep(poses: StepPoses): StepPoses {
  const shown = poses.poses.map((pose): Pose => ({ ...pose, from: pose.at, look: pose.look === "later" ? "hidden" : pose.look }));
  return { poses: shown, bounds: poses.bounds };
}

export function between(from: Vec, to: Vec, share: number): Vec {
  return add(from, less(to, from), share);
}

export function betweenBounds(from: Bounds, to: Bounds, share: number): Bounds {
  return { min: between(from.min, to.min, share), max: between(from.max, to.max, share) };
}

export function eased(share: number): number {
  const at = Math.min(1, Math.max(0, share));
  return at < 0.5 ? 2 * at * at : 1 - (2 - 2 * at) ** 2 / 2;
}
