import { colours, envOf, evalNum, freeId, freeName, type Colour, type Design, type Num, type Op, type Part, type Shape } from "./model.js";
import type { V3 } from "./pose.js";
import { takenBoxes } from "./roughly.js";
import { freeSpot, type Box3 } from "./snap.js";

export type MakerId = "box" | "cylinder" | "sphere" | "cone" | "wedge" | "extrude" | "text" | "gear" | "rack" | "ratchet" | "cam";
export type Maker = { id: MakerId; name: string; group: "shapes" | "machines"; shape: Shape; size: V3 };

export const hookOutline: [number, number][] = [
  [0, 0],
  [30, 0],
  [30, 14],
  [25, 14],
  [25, 5],
  [5, 5],
  [5, 45],
  [0, 45],
];

export const makers: readonly Maker[] = [
  { id: "box", name: "Box", group: "shapes", shape: { kind: "box", size: [20, 20, 20] }, size: [20, 20, 20] },
  { id: "cylinder", name: "Cylinder", group: "shapes", shape: { kind: "cylinder", r: 10, h: 20 }, size: [20, 20, 20] },
  { id: "sphere", name: "Ball", group: "shapes", shape: { kind: "sphere", r: 10 }, size: [20, 20, 20] },
  { id: "cone", name: "Cone", group: "shapes", shape: { kind: "cone", r: 10, top: 0, h: 20 }, size: [20, 20, 20] },
  { id: "wedge", name: "Wedge", group: "shapes", shape: { kind: "wedge", size: [20, 20, 10] }, size: [20, 20, 10] },
  { id: "extrude", name: "Outline", group: "shapes", shape: { kind: "extrude", outline: hookOutline, h: 15 }, size: [30, 45, 15] },
  { id: "text", name: "Letters", group: "shapes", shape: { kind: "text", text: "PHIL", size: 10, h: 2 }, size: [34, 10, 2] },
  { id: "gear", name: "Gear", group: "machines", shape: { kind: "gear", teeth: 20, module: 1.5, h: 6, bore: 2.6 }, size: [33, 33, 6] },
  { id: "rack", name: "Rack", group: "machines", shape: { kind: "rack", teeth: 12, module: 1.5, h: 6, back: 4 }, size: [57, 8, 6] },
  { id: "ratchet", name: "Ratchet wheel", group: "machines", shape: { kind: "ratchet", teeth: 12, r: 16, depth: 3, h: 6, bore: 2.6 }, size: [32, 32, 6] },
  { id: "cam", name: "Cam", group: "machines", shape: { kind: "cam", r: 10, lift: 6, h: 6, bore: 2.6 }, size: [26, 22, 6] },
];

export function nextColour(design: Design): Colour {
  const order: Colour[] = ["blue", "orange", "green", "yellow", "purple", "red", "steel", "brass", "white", "grey"];
  return order[design.parts.length % order.length] ?? colours[0] ?? "grey";
}

export function newPartOps(design: Design, makerId: MakerId, boxes: Readonly<Record<string, Box3>>): { ops: Op[]; id: string } {
  const maker = makers.find((one) => one.id === makerId) ?? (makers[0] as Maker);
  const id = freeId(design, maker.id === "sphere" ? "ball" : maker.id === "extrude" ? "outline" : maker.id === "text" ? "letters" : maker.id);
  const at: V3 = freeSpot(maker.size, takenBoxes(design, boxes));
  if (maker.id === "extrude") {
    at[0] -= 15;
    at[1] -= 22;
  }
  const part: Part = { id, name: freeName(design, maker.name), colour: nextColour(design), at, turn: [0, 0, 0], shape: structuredClone(maker.shape), does: "" };
  return { ops: [{ op: "add", part }], id };
}

function stem(part: Part): string {
  return part.id.replace(/-/g, "_").slice(0, 16);
}

function freeSize(design: Design, name: string, taken: readonly string[] = []): string {
  const used = new Set([...design.sizes.map((one) => one.name), ...taken]);
  if (!used.has(name)) return name;
  for (let n = 2; ; n += 1) if (!used.has(`${name}_${n}`)) return `${name}_${n}`.slice(0, 24);
}

function wrapped(value: Num): string {
  return typeof value === "number" ? String(value) : /^[a-z][a-z0-9_]*$/.test(value) ? value : `(${value})`;
}

export function canHollow(part: Part): boolean {
  return (part.shape.kind === "box" || part.shape.kind === "cylinder") && part.shape.at === undefined && part.shape.turn === undefined;
}

export function hollowOps(design: Design, part: Part, wall = 2): { ops: Op[] } | { problem: string } {
  const shape = part.shape;
  if (!canHollow(part)) return { problem: `Only a plain box or cylinder can be hollowed, and ${part.name} is already more than that.` };
  const env = envOf(design);
  const ops: Op[] = [];
  const hasWall = design.sizes.some((one) => one.name === "wall");
  if (!hasWall) ops.push({ op: "size", name: "wall", value: wall });
  const thick = hasWall ? (env.wall as number) : wall;
  const named = (value: Num, name: string, taken: string[]): Num => {
    if (typeof value === "string") return value;
    const made = freeSize(design, `${stem(part)}_${name}`, taken);
    taken.push(made);
    ops.push({ op: "size", name: made, value });
    return made;
  };
  const taken: string[] = [];
  const round = shape.kind === "box" || shape.kind === "cylinder" ? shape.round : undefined;
  const eased = round === undefined || (evalNum(round, env) ?? 0) <= thick ? {} : { round: `max(0,${wrapped(round)}-wall)` };
  const tall = (h: Num): Num => (round === undefined || (evalNum(round, env) ?? 0) <= thick ? h : `${wrapped(h)}+${wrapped(round)}`);
  if (shape.kind === "box") {
    const size = shape.size.map((one, at) => named(one, ["w", "d", "h"][at] as string, taken)) as [Num, Num, Num];
    const smallest = Math.min(...shape.size.slice(0, 2).map((one) => evalNum(one, env) ?? 0));
    if (smallest <= thick * 2 + 0.4 || (evalNum(shape.size[2], env) ?? 0) <= thick + 0.4) return { problem: `${part.name} is too small to hollow with ${thick} mm walls.` };
    const outer: Shape = { kind: "box", size, ...(shape.round === undefined ? {} : { round: shape.round }) };
    const inner: Shape = { kind: "box", size: [`${wrapped(size[0])}-2*wall`, `${wrapped(size[1])}-2*wall`, tall(size[2])], ...eased, at: [0, 0, "wall"] };
    ops.push({ op: "shape", id: part.id, shape: { kind: "cut", of: [outer, inner] } });
  } else if (shape.kind === "cylinder") {
    const r = named(shape.r, "r", taken);
    const h = named(shape.h, "h", taken);
    if ((evalNum(shape.r, env) ?? 0) <= thick + 0.4 || (evalNum(shape.h, env) ?? 0) <= thick + 0.4) return { problem: `${part.name} is too small to hollow with ${thick} mm walls.` };
    const outer: Shape = { kind: "cylinder", r, h, ...(shape.round === undefined ? {} : { round: shape.round }) };
    ops.push({ op: "shape", id: part.id, shape: { kind: "cut", of: [outer, { kind: "cylinder", r: `${wrapped(r)}-wall`, h: tall(h), ...eased, at: [0, 0, "wall"] }] } });
  }
  return { ops };
}

export function hollowOf(part: Part): { kind: "box"; outer: [Num, Num, Num] } | { kind: "cylinder"; r: Num } | null {
  const shape = part.shape;
  if (shape.kind !== "cut" || shape.of.length < 2) return null;
  const [outer, inner] = shape.of as [Shape, Shape];
  if (inner.at?.[2] !== "wall" || inner.turn !== undefined) return null;
  if (outer.kind === "box" && inner.kind === "box") return { kind: "box", outer: outer.size };
  if (outer.kind === "cylinder" && inner.kind === "cylinder") return { kind: "cylinder", r: outer.r };
  return null;
}

export function lidOps(design: Design, part: Part, box: Box3): { ops: Op[]; id: string } | { problem: string } {
  const hollow = hollowOf(part);
  if (hollow === null || !design.sizes.some((one) => one.name === "wall")) return { problem: `Hollow ${part.name} first, then it can have a lid that fits.` };
  const id = freeId(design, `${part.id}-lid`);
  const lip = 4;
  let shape: Shape;
  let wide: number;
  const env = envOf(design);
  if (hollow.kind === "box") {
    const [w, d] = [wrapped(hollow.outer[0]), wrapped(hollow.outer[1])];
    wide = evalNum(hollow.outer[0], env) ?? 20;
    const plate: Shape = { kind: "box", size: [hollow.outer[0], hollow.outer[1], "wall"] };
    const lipOut: Shape = { kind: "box", size: [`${w}-2*wall-2*gap`, `${d}-2*wall-2*gap`, lip] };
    const lipIn: Shape = { kind: "box", size: [`${w}-4*wall-2*gap`, `${d}-4*wall-2*gap`, lip + 2], at: [0, 0, -1] };
    shape = { kind: "join", of: [plate, { kind: "cut", of: [lipOut, lipIn], at: [0, 0, "wall"] }] };
  } else {
    const r = wrapped(hollow.r);
    wide = (evalNum(hollow.r, env) ?? 10) * 2;
    const plate: Shape = { kind: "cylinder", r: hollow.r, h: "wall" };
    shape = { kind: "join", of: [plate, { kind: "cut", of: [{ kind: "cylinder", r: `${r}-wall-gap`, h: lip }, { kind: "cylinder", r: `${r}-2*wall-gap`, h: lip + 2, at: [0, 0, -1] }], at: [0, 0, "wall"] }] };
  }
  const at: V3 = [Math.round((box.max[0] as number) + wide / 2 + 8), Math.round(((box.min[1] as number) + (box.max[1] as number)) / 2), 0];
  const lid: Part = { id, name: freeName(design, `${part.name} lid`.slice(0, 36)), colour: nextColour(design), at, turn: [0, 0, 0], shape, does: "" };
  return { ops: [{ op: "add", part: lid }], id };
}

export function holeOps(design: Design, part: Part, box: Box3, r: number, where: V3 | null, facing: V3 | null = null): { ops: Op[]; along: 0 | 1 | 2 } | { problem: string } {
  const env = envOf(design);
  const at = part.at.map((one) => evalNum(one, env) ?? 0) as V3;
  if (part.turn.some((one) => Math.abs(evalNum(one, env) ?? 1) > 1e-9)) return { problem: `${part.name} is turned, so a hole can't be put straight through it here: set its turn to 0 first.` };
  const along: 0 | 1 | 2 = facing === null ? 2 : Math.abs(facing[0]) > Math.abs(facing[1]) && Math.abs(facing[0]) > Math.abs(facing[2]) ? 0 : Math.abs(facing[1]) > Math.abs(facing[2]) ? 1 : 2;
  const spot: V3 = where ?? [((box.min[0] as number) + (box.max[0] as number)) / 2, ((box.min[1] as number) + (box.max[1] as number)) / 2, ((box.min[2] as number) + (box.max[2] as number)) / 2];
  const half = (value: number) => Math.round(value * 2) / 2;
  const near = (value: number) => Math.round(value * 100) / 100;
  const local: V3 = [half(spot[0] - at[0]), half(spot[1] - at[1]), half(spot[2] - at[2])];
  local[along] = near((box.min[along] as number) - (at[along] as number) - 1);
  const long = near((box.max[along] as number) - (box.min[along] as number) + 2);
  const hole: Shape = { kind: "cylinder", r, h: long, at: local, ...(along === 0 ? { turn: [0, 90, 0] as [number, number, number] } : along === 1 ? { turn: [-90, 0, 0] as [number, number, number] } : {}) };
  const shape: Shape = part.shape.kind === "cut" && part.shape.at === undefined && part.shape.turn === undefined ? { ...part.shape, of: [...part.shape.of, hole] } : { kind: "cut", of: [part.shape, hole] };
  return { ops: [{ op: "shape", id: part.id, shape }], along };
}
