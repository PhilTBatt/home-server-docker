import type { Num, Shape, Vec } from "./model.js";

export const wheel = { r: 30, rollers: 6, roller: 6, long: 16.8, half: 6.5, cap: 3, post: 28.2, bore: 5, bolts: 11, boltsFrom: 15, pin: 22, slices: 6 } as const;
export const pinAt = wheel.r - wheel.roller;
export const rowApart = wheel.half * 2;
export const wheelWide = rowApart + wheel.roller * 2;

const three = (value: number): number => Math.round(value * 1000) / 1000;

export function rollerAt(along: number): number {
  return three(Math.sqrt(wheel.r ** 2 - along ** 2) - pinAt);
}

export const at = (shape: Shape, place: Vec, turn?: Vec): Shape => ({ ...shape, at: place, ...(turn === undefined ? {} : { turn }) });
export const join = (...of: Shape[]): Shape => ({ kind: "join", of });
export const cut = (from: Shape, ...away: Shape[]): Shape => ({ kind: "cut", of: [from, ...away] });
export const cyl = (r: Num, h: Num, place: Vec = [0, 0, 0], turn?: Vec): Shape => at({ kind: "cylinder", r, h }, place, turn);
export const box = (size: Vec, place: Vec = [0, 0, 0], turn?: Vec): Shape => at({ kind: "box", size }, place, turn);
export const ring = (of: Shape, count: number, turn = 0): Shape => ({ kind: "ring", of, count, around: "z", ...(turn === 0 ? {} : { turn: [0, 0, turn] as Vec }) });
export const prism = (outline: [Num, Num][], h: Num, place?: Vec, turn?: Vec): Shape => ({ kind: "extrude", outline, h, ...(place === undefined ? {} : { at: place }), ...(turn === undefined ? {} : { turn }) });

export function roller(): Shape {
  const half = wheel.long / 2;
  const step = wheel.long / wheel.slices;
  const slices: Shape[] = Array.from({ length: wheel.slices }, (_, k) => ({ kind: "cone", r: rollerAt(k * step - half), top: rollerAt((k + 1) * step - half), h: three(step), at: [0, 0, three(k * step)] as Vec }));
  return cut(join(...slices), cyl("axle/2+gap", wheel.long + 2, [0, 0, -1]));
}

export const bite = 1.45;

export function star(thick: number, side: 1 | -1 = 1, hole = 1.7): Shape[] {
  const pocket: [Num, Num][] = [[17.2, -5], [18.3, `-${wheel.long / 2}-gap`], [40, `-${wheel.long / 2}-gap`], [40, `${wheel.long / 2}+gap`], [18.3, `${wheel.long / 2}+gap`], [17.2, 5]];
  return [ring(prism(pocket, thick + 2, [0, 0, -1]), wheel.rollers), ring(cyl(hole, thick + 2, [wheel.bolts, 0, -1]), 3, side * wheel.boltsFrom)];
}

export const grooves = (z: number): Shape => ring(cyl("axle/2+0.05", wheel.pin + 0.4, [pinAt, wheel.pin / 2 + 0.2, z], [90, 0, 0]), wheel.rollers);

export function half(): Shape {
  return cut(cyl(wheel.post, wheel.half), ...star(wheel.half), grooves(wheel.half), cyl(wheel.bore, wheel.half + 2, [0, 0, -1]));
}

export function cap(): Shape {
  return cut(cyl(wheel.post, wheel.cap), ...star(wheel.cap, -1), grooves(wheel.cap), cyl(wheel.bore, wheel.cap + 2, [0, 0, -1]));
}

export function barrel(): Shape {
  return join({ kind: "cone", r: rollerAt(-wheel.long / 2), top: wheel.roller, h: wheel.long / 2, at: [0, 0, -wheel.long / 2] }, { kind: "cone", r: wheel.roller, top: rollerAt(wheel.long / 2), h: wheel.long / 2 });
}
