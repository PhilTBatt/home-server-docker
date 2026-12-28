import type { Colour, Design } from "../forge/model.js";
import type { Explanation, Finish, Surface } from "./format.js";

export type Paint = { colour: V3; inside: V3; metal: number; rough: number; coat: number; bump: number; kind: number; grain: [number, number, number, number]; info: [number, number, number, number]; calm: V3 };
type V3 = [number, number, number];

export const kinds = { plain: 0, print: 1, wood: 2, fabric: 3, clear: 4 } as const;

const looks: Readonly<Record<Finish, { colour: V3; metal: number; rough: number; coat?: number; bump?: number; kind?: number; free: boolean }>> = {
  brass: { colour: [0.87, 0.67, 0.32], metal: 1, rough: 0.3, bump: 0.035, free: false },
  bronze: { colour: [0.86, 0.58, 0.36], metal: 1, rough: 0.3, bump: 0.03, free: false },
  steel: { colour: [0.60, 0.61, 0.63], metal: 1, rough: 0.3, bump: 0.03, free: false },
  "dark-steel": { colour: [0.16, 0.165, 0.18], metal: 1, rough: 0.42, bump: 0.05, free: false },
  nickel: { colour: [0.72, 0.70, 0.66], metal: 1, rough: 0.27, bump: 0.03, free: false },
  aluminium: { colour: [0.75, 0.76, 0.77], metal: 1, rough: 0.38, bump: 0.04, free: true },
  plastic: { colour: [0.5, 0.5, 0.5], metal: 0, rough: 0.42, bump: 0.05, free: true },
  print: { colour: [0.5, 0.5, 0.5], metal: 0, rough: 0.46, kind: kinds.print, free: true },
  clear: { colour: [0.86, 0.92, 0.95], metal: 0, rough: 0.12, kind: kinds.clear, free: true },
  rubber: { colour: [0.03, 0.03, 0.033], metal: 0, rough: 0.78, bump: 0.06, free: true },
  wood: { colour: [0.42, 0.235, 0.12], metal: 0, rough: 0.5, coat: 0.45, kind: kinds.wood, free: true },
  paint: { colour: [0.6, 0.6, 0.6], metal: 0, rough: 0.6, bump: 0.03, free: true },
  fabric: { colour: [0.2, 0.2, 0.22], metal: 0, rough: 0.92, kind: kinds.fabric, free: true },
};

const calmColours: Readonly<Record<Colour, V3>> = {
  grey: [0.22, 0.29, 0.39],
  white: [0.62, 0.68, 0.76],
  black: [0.075, 0.1, 0.145],
  red: [0.8, 0.2, 0.15],
  orange: [0.84, 0.36, 0.11],
  yellow: [0.8, 0.6, 0.16],
  green: [0.17, 0.52, 0.27],
  blue: [0.13, 0.36, 0.82],
  purple: [0.38, 0.23, 0.74],
  brass: [0.66, 0.44, 0.12],
  steel: [0.31, 0.40, 0.52],
};

const printed: Readonly<Record<Colour, V3>> = {
  grey: [0.3, 0.32, 0.35],
  white: [0.8, 0.79, 0.76],
  black: [0.028, 0.03, 0.034],
  red: [0.56, 0.055, 0.04],
  orange: [0.8, 0.22, 0.03],
  yellow: [0.78, 0.5, 0.05],
  green: [0.06, 0.31, 0.11],
  blue: [0.035, 0.15, 0.48],
  purple: [0.17, 0.07, 0.4],
  brass: [0.62, 0.42, 0.13],
  steel: [0.42, 0.45, 0.48],
};

export const linear = (hex: string): V3 => [1, 3, 5].map((at) => {
  const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}) as V3;

export function usual(colour: Colour): Surface {
  return colour === "brass" ? { finish: "brass" } : colour === "steel" ? { finish: "steel" } : { finish: "print" };
}

const alongs = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } as const;

export function paintOf(surface: Surface, colour: Colour): Paint {
  const look = looks[surface.finish];
  const inside = looks[surface.inside ?? surface.finish];
  const own = surface.colour !== undefined ? linear(surface.colour) : look.free && look.metal === 0 && ["plastic", "print", "paint"].includes(surface.finish) ? printed[colour] : look.colour;
  const cut: V3 = surface.inside === undefined ? own : inside.colour;
  const axis = surface.turned ?? surface.brushed;
  const grain = axis === undefined ? [0, 0, 0, 0] : [...alongs[axis], surface.turned !== undefined ? 1 : 2];
  return { colour: own, inside: cut, metal: look.metal, rough: look.rough, coat: look.coat ?? 0, bump: look.bump ?? 0, kind: look.kind ?? 0, grain: grain as Paint["grain"], info: surface.turned !== undefined ? [7, 0.085, 0.13, 0] : [14, 0.045, 0.14, 0], calm: surface.colour !== undefined && look.metal === 0 ? own.map((one) => 0.08 + one * 0.75) as V3 : calmColours[colour] };
}

export function surfacesOf(explanation: Explanation, design: Design, others: Readonly<Record<string, Design>> = {}): Record<string, Paint> {
  const out: Record<string, Paint> = {};
  for (const part of design.parts) out[part.id] = paintOf(explanation.surfaces[part.id] ?? usual(part.colour), part.colour);
  for (const [run, changed] of Object.entries(others)) for (const part of changed.parts) out[`${run}:${part.id}`] = paintOf(explanation.surfaces[part.id] ?? usual(part.colour), part.colour);
  for (const coil of explanation.coils) out[coil.id] = { ...paintOf(explanation.surfaces[coil.id] ?? { finish: "steel" }, "green"), info: [0, 0, 0, 0] };
  return out;
}
