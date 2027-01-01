import type { SceneLive, SceneSky } from "../room-twin.js";
import { against, brightness, mix, type Solid, type Triple } from "./room-solids.js";

export type Ask = { shape: string; width: number; height: number; depth: number; colour: string | null; live: SceneLive | null; sky: SceneSky | null; hangs: boolean };
export type Glass = { at: Triple; wide: number; tall: number };
export type Shape = { solids: Solid[]; screen?: Glass };
type Size = { w: number; h: number; d: number };
type Maker = (size: Size, colour: string, ask: Ask) => Shape;

const dark = "#2b3038";
const steel = "#8d96a3";
const linen = "#ece8e0";
const none = "#8fa3b8";
export const stateColours: Record<string, string> = { good: "#5ee3b0", warn: "#ffc552", bad: "#ff6b52", unknown: "#7d8694", printing: "#5ee3b0", idle: "#8fa8ff", paused: "#ffc552", problem: "#ff6b52", off: "#3a414c" };
export const defaults: Record<string, string> = { bed: "#5f76b5", desk: "#a17a55", chair: "#4a5468", shelf: "#b28a5e", wardrobe: "#a58867", drawers: "#a58867", "tv-stand": "#8b6a4a", sofa: "#6f7f9c", table: "#a17a55", rug: "#6a5a8c", lamp: "#e9dcc0", plant: "#4f9a62", speaker: "#2b3038", door: "#cdc6ba", window: "#eceae5", tv: "#171a20", monitor: "#1d2129", screen: "#e6e9ee", server: "#262b34", printer: "#4b535f", pullup: "#3b424d", basket: "#b99a6b", rack: "#a58867", mirror: "#9c7b55", box: "#a88f6c" };

const count = (size: number, each: number, least: number, most: number) => Math.min(Math.max(Math.round(size / each), least), most);
const each = (many: number) => Array.from({ length: many }, (_, index) => index);
const both = [-1, 1];
const scatter = (index: number, by: number) => Math.abs((Math.sin((index + 1) * by) * 43758.5) % 1);

const bed: Maker = ({ w, h, d }, colour) => {
  const top = Math.min(h * 0.72, 60);
  const head = Math.min(7, d * 0.06);
  const frame = brightness(colour) < 0.16 ? "#4a4038" : "#6f543b";
  const many = w < 115 ? 1 : 2;
  const long = d - head;
  const from = -d / 2 + head;
  const wide = (w * 0.9) / many;
  return {
    solids: [
      { size: [w, h, head], at: [0, 0, -d / 2 + head / 2], colour: frame, round: 2.5 },
      ...both.flatMap((x) => both.map((z): Solid => ({ size: [5, top * 0.2, 5], at: [x * (w / 2 - 5), 0, head / 2 + z * (long / 2 - 5)], colour: frame }))),
      { size: [w - 1, top * 0.32, long], at: [0, top * 0.16, head / 2], colour: frame, round: 1.5 },
      { size: [w - 4, top * 0.5, long - 3], at: [0, top * 0.44, head / 2 - 1], colour: linen, round: 6, soft: true },
      { size: [w, top * 0.46, long * 0.68], at: [0, top * 0.6, d / 2 - long * 0.34], colour, round: 7, soft: true },
      { size: [w * 0.995, top * 0.34, long * 0.13], at: [0, top * 0.76, d / 2 - long * 0.68], colour: mix(colour, "#ffffff", 0.35), round: 6, soft: true },
      ...each(many).map((index): Solid => ({ size: [wide * 0.94, top * 0.3, long * 0.2], at: [(index - (many - 1) / 2) * wide, top * 0.9, from + long * 0.13], colour: mix(linen, colour, 0.12), round: 14, soft: true, lean: [0.16, 0, 0] })),
    ],
  };
};

const desk: Maker = ({ w, h, d }, colour) => {
  const thick = Math.min(3.5, h * 0.1);
  const legs = brightness(colour) < 0.2 ? steel : dark;
  const tall = h - thick;
  return {
    solids: [
      { size: [w, thick, d], at: [0, tall, 0], colour, round: 0.8 },
      ...both.flatMap((x): Solid[] => [
        ...both.map((z): Solid => ({ size: [4, tall, 4], at: [x * (w / 2 - 5), 0, z * (d / 2 - 6)], colour: legs })),
        { size: [4, 3, d - 10], at: [x * (w / 2 - 5), 0, 0], colour: legs },
        { size: [4, 3, d - 10], at: [x * (w / 2 - 5), tall - 3, 0], colour: legs },
      ]),
      { size: [w - 10, tall * 0.2, 1.5], at: [0, tall * 0.78, -d / 2 + 6], colour: legs },
    ],
  };
};

const table: Maker = ({ w, h, d }, colour) => {
  const thick = Math.min(4, h * 0.12);
  return {
    solids: [
      { size: [w, thick, d], at: [0, h - thick, 0], colour, round: 1.5 },
      { size: [w * 0.84, h * 0.08, d * 0.8], at: [0, h - thick - h * 0.08, 0], colour: against(colour, 0.14) },
      ...both.flatMap((x) => both.map((z): Solid => ({ size: [6, h - thick, 6], at: [x * (w * 0.42 - 2), 0, z * (d * 0.4 - 2)], colour: against(colour, 0.1), tube: true, top: 1.6, sides: 8 }))),
    ],
  };
};

const chair: Maker = ({ w, h, d }, colour) => {
  const seat = h * 0.5;
  const reach = Math.min(w, d) * 0.46;
  const arms = against(colour, 0.25);
  return {
    solids: [
      ...each(5).flatMap((index): Solid[] => {
        const turn = (index / 5) * Math.PI * 2;
        return [
          { size: [3, 3, reach], at: [(Math.sin(turn) * reach) / 2, 4, (Math.cos(turn) * reach) / 2], colour: dark, lean: [0, turn, 0] },
          { size: [5, 5, 5], at: [Math.sin(turn) * reach, 0, Math.cos(turn) * reach], colour: "#15181d", round: 9 },
        ];
      }),
      { size: [4.5, seat - 10, 4.5], at: [0, 5, 0], colour: steel, tube: true, sides: 8 },
      { size: [w * 0.5, 3, d * 0.5], at: [0, seat - 8, 0], colour: dark },
      { size: [w * 0.84, 9, d * 0.82], at: [0, seat - 6, d * 0.05], colour, round: 5, soft: true },
      { size: [5, h * 0.3, 2.5], at: [0, seat - 8, -d * 0.42], colour: dark },
      { size: [w * 0.78, h * 0.44, 7], at: [0, h * 0.56, -d * 0.4], colour, round: 6, soft: true, lean: [-0.1, 0, 0] },
      ...both.flatMap((x): Solid[] => [
        { size: [2.5, h * 0.2, 3.5], at: [x * w * 0.44, seat - 5, -d * 0.02], colour: dark },
        { size: [5, 3, d * 0.5], at: [x * w * 0.44, seat + h * 0.15, 0], colour: arms, round: 1.5 },
      ]),
    ],
  };
};

const spines = ["#b5564d", "#d9a44e", "#4f7f9e", "#6f9a6a", "#d8d2c4", "#7a628f", "#3f4f6e"];

function inCube(index: number, x: number, y: number, wide: number, tall: number, deep: number): Solid[] {
  const kind = [0, 3, 1, 2, 3, 0, 2, 3, 1][index % 9];
  if (kind === 3) return [];
  if (kind === 2) return [{ size: [wide * 0.9, tall * 0.72, deep * 0.86], at: [x, y, 0], colour: spines[(index * 3 + 4) % 7], round: 1 }, { size: [wide * 0.24, 1.6, 0.8], at: [x, y + tall * 0.5, deep * 0.43], colour: dark }];
  if (kind === 1) return [{ size: [wide * 0.42, tall * 0.34, wide * 0.42], at: [x - wide * 0.1, y, 0], colour: linen, tube: true, top: 0.7, sides: 10 }, { size: [wide * 0.6, tall * 0.4, wide * 0.5], at: [x - wide * 0.1, y + tall * 0.28, 0], colour: "#5b9468", round: 20, soft: true }];
  const thick = wide * 0.13;
  return each(5).map((book): Solid => ({ size: [thick * 0.94, tall * (0.62 + ((book * 7 + index) % 4) * 0.08), deep * 0.66], at: [x - wide / 2 + thick * (book + 0.7), y, -deep * 0.08], colour: spines[(book + index * 2) % 7] }));
}

const shelf: Maker = ({ w, h, d }, colour) => {
  const thick = Math.min(2.6, w * 0.05, h * 0.3);
  if (h < 14) return { solids: [{ size: [w, h, d], at: [0, 0, 0], colour, round: 0.8 }] };
  const columns = count(w, 36, 1, 8);
  const rows = count(h, 36, 1, 8);
  const wide = (w - thick) / columns;
  const tall = (h - thick) / rows;
  return {
    solids: [
      { size: [w - 1, h - 1, 1], at: [0, 0.5, -d / 2 + 0.6], colour: mix(colour, "#000000", 0.35) },
      ...each(columns + 1).map((column): Solid => ({ size: [thick, h, d], at: [-w / 2 + thick / 2 + column * wide, 0, 0], colour, round: column % columns === 0 ? 0.5 : 0 })),
      ...each(rows + 1).map((row): Solid => ({ size: [w - 0.4, thick, d - 0.6], at: [0, row * tall, 0], colour })),
      ...each(columns * rows).flatMap((index) => inCube(index, -w / 2 + thick / 2 + ((index % columns) + 0.5) * wide, thick + Math.floor(index / columns) * tall, wide - thick, tall - thick, d)),
    ],
  };
};

const wardrobe: Maker = ({ w, h, d }, colour) => {
  const many = count(w, 50, 1, 5);
  const wide = w / many;
  const foot = Math.min(7, h * 0.05);
  const knob = brightness(colour) < 0.3 ? "#b9c0ca" : dark;
  return {
    solids: [
      { size: [w - 1, foot, d - 7], at: [0, 0, -1.5], colour: mix(colour, "#000000", 0.5) },
      { size: [w, h - foot, d - 4.6], at: [0, foot, -2.3], colour: mix(colour, "#000000", 0.1), round: 0.8 },
      { size: [w - 1.6, h - foot - 2, 1], at: [0, foot + 1, d / 2 - 4.6], colour: mix(colour, "#000000", 0.7) },
      ...each(many).flatMap((index): Solid[] => {
        const x = (index - (many - 1) / 2) * wide;
        const hand = many === 1 || index % 2 === 1 ? -1 : index === many - 1 ? -1 : 1;
        return [
          { size: [wide - 1, h - foot - 1.6, 2.4], at: [x, foot + 0.8, d / 2 - 3], colour, round: 0.9 },
          { size: [1.5, Math.min(30, h * 0.16), 1.8], at: [x + hand * (wide / 2 - 4.5), h * 0.46, d / 2 - 0.9], colour: knob, round: 0.5 },
        ];
      }),
    ],
  };
};

const drawers: Maker = ({ w, h, d }, colour) => {
  const rows = count(h, 24, 1, 7);
  const columns = w > h * 1.5 && w > 90 ? 2 : 1;
  const foot = Math.min(5, h * 0.08);
  const tall = (h - foot - 2.4) / rows;
  const wide = w / columns;
  const knob = brightness(colour) < 0.3 ? "#b9c0ca" : dark;
  return {
    solids: [
      { size: [w - 4, foot, d - 7], at: [0, 0, -1], colour: mix(colour, "#000000", 0.5) },
      { size: [w - 0.6, h - foot, d - 4.4], at: [0, foot, -2.2], colour: mix(colour, "#000000", 0.1) },
      { size: [w - 1.8, h - foot - 2.4, 1], at: [0, foot, d / 2 - 4.4], colour: mix(colour, "#000000", 0.7) },
      { size: [w, 2.4, d - 1.2], at: [0, h - 2.4, -0.6], colour, round: 0.8 },
      ...each(rows * columns).flatMap((index): Solid[] => {
        const x = ((index % columns) - (columns - 1) / 2) * wide;
        const y = foot + Math.floor(index / columns) * tall;
        return [
          { size: [wide - 1.4, tall - 1, 2.2], at: [x, y + 0.5, d / 2 - 2.9], colour, round: 0.8 },
          { size: [Math.min(20, wide * 0.36), 1.4, 1.8], at: [x, y + tall * 0.62, d / 2 - 0.9], colour: knob, round: 0.5 },
        ];
      }),
    ],
  };
};

const tvStand: Maker = ({ w, h, d }, colour) => {
  const foot = Math.min(12, h * 0.22);
  const side = w * 0.3;
  const inner = h - foot;
  const deep = mix(colour, "#000000", 0.45);
  return {
    solids: [
      ...both.flatMap((x) => both.map((z): Solid => ({ size: [4, foot, 4], at: [x * (w / 2 - 8), 0, z * (d / 2 - 6)], colour: dark, tube: true, top: 1.5, sides: 8 }))),
      { size: [w, 2.4, d], at: [0, h - 2.4, 0], colour, round: 0.8 },
      { size: [w - 0.4, 2.4, d - 1], at: [0, foot, 0], colour },
      { size: [w - 1, inner - 2, 1.5], at: [0, foot + 1, -d / 2 + 1], colour: deep },
      { size: [w - side * 2, 1.8, d - 3], at: [0, foot + inner * 0.5, -1], colour },
      ...both.flatMap((x): Solid[] => [
        { size: [side, inner - 2, d - 3], at: [(x * (w - side)) / 2, foot + 1, -1.5], colour: deep },
        { size: [side - 0.8, inner - 5.4, 2], at: [(x * (w - side)) / 2, foot + 2.8, d / 2 - 1.8], colour, round: 0.7 },
        { size: [1.3, inner * 0.3, 1.2], at: [x * (w / 2 - side + 4), foot + inner * 0.36, d / 2 - 0.7], colour: brightness(colour) < 0.3 ? "#b9c0ca" : dark },
      ]),
    ],
  };
};

const sofa: Maker = ({ w, h, d }, colour) => {
  const arm = Math.min(18, w * 0.13);
  const back = Math.min(20, d * 0.24);
  const seat = h * 0.5;
  const many = count(w - arm * 2, 75, 1, 4);
  const wide = (w - arm * 2) / many;
  const under = mix(colour, "#000000", 0.14);
  return {
    solids: [
      ...both.flatMap((x) => both.map((z): Solid => ({ size: [5, h * 0.1, 5], at: [x * (w / 2 - 7), 0, z * (d / 2 - 7)], colour: "#5a4330" }))),
      { size: [w - 2, h * 0.24, d - 2], at: [0, h * 0.08, 0], colour: under, round: 3 },
      { size: [w - arm, h * 0.84, back], at: [0, h * 0.1, -d / 2 + back / 2], colour: under, round: 6, soft: true },
      ...both.map((x): Solid => ({ size: [arm, h * 0.62, d], at: [x * (w / 2 - arm / 2), h * 0.08, 0], colour, round: 6, soft: true })),
      ...each(many).flatMap((index): Solid[] => {
        const x = (index - (many - 1) / 2) * wide;
        return [
          { size: [wide - 0.8, h * 0.22, d - back], at: [x, seat - h * 0.2, back / 2 - 0.5], colour: mix(colour, "#ffffff", 0.06), round: 5, soft: true },
          { size: [wide - 2, h * 0.48, back * 0.8], at: [x, h * 0.52, -d / 2 + back * 1.2], colour: mix(colour, "#ffffff", 0.1), round: 9, soft: true, lean: [-0.14, 0, 0] },
        ];
      }),
    ],
  };
};

const rug: Maker = ({ w, h, d }, colour) => {
  const edge = Math.min(w, d) * 0.07;
  const pale = against(colour, 0.34);
  const layer = (wide: number, deep: number, part: number, tone: string): Solid => ({ size: [wide, h * part, deep], at: [0, 0, 0], colour: tone });
  return { solids: [layer(w, d, 0.55, colour), layer(w - edge, d - edge, 0.7, pale), layer(w - edge * 1.5, d - edge * 1.5, 0.85, colour), ...each(3).map((index): Solid => ({ size: [w - edge * 4, h, edge * (index === 1 ? 1.6 : 0.5)], at: [0, 0, (index - 1) * (d / 2 - edge * 1.9)], colour: pale }))] };
};

const lamp: Maker = ({ w, h, d }, colour, { hangs }) => {
  const tall = Math.min(h * 0.45, Math.max(w, d) * 0.85);
  const shade: Solid = { size: [w, tall, d], at: [0, hangs ? 0 : h - tall, 0], colour: mix(colour, "#000000", 0.1), up: colour, tube: true, top: 0.68, sides: 20 };
  if (hangs) return { solids: [shade, { size: [1.2, h - tall, 1.2], at: [0, tall, 0], colour: dark, tube: true, sides: 6 }, { size: [w * 0.25, 2, d * 0.25], at: [0, h - 2, 0], colour: steel, tube: true }] };
  return { solids: [shade, { size: [w * 0.62, Math.min(3, h * 0.06), d * 0.62], at: [0, 0, 0], colour: dark, tube: true, top: 0.94, sides: 18 }, { size: [Math.min(2.6, w * 0.12), h - tall * 0.6, Math.min(2.6, d * 0.12)], at: [0, 0, 0], colour: dark, tube: true, sides: 8 }] };
};

const plant: Maker = ({ w, h, d }, colour) => {
  const pot = Math.min(h * 0.3, w * 0.8);
  const leaves = 15;
  return {
    solids: [
      { size: [w * 0.56, pot, d * 0.56], at: [0, 0, 0], colour: "#d7cfc0", tube: true, top: 1.35, sides: 16 },
      { size: [w * 0.66, 1, d * 0.66], at: [0, pot - 0.4, 0], colour: "#4a3a2c", tube: true, sides: 14 },
      ...each(leaves).map((index): Solid => {
        const turn = index * 2.4;
        const tip = 0.12 + (index / leaves) * 0.8;
        const long = (h - pot) * (1 - (index / leaves) * 0.42);
        const along: Triple = [Math.sin(tip) * Math.sin(turn), Math.cos(tip), Math.sin(tip) * Math.cos(turn)];
        return { size: [Math.min(long * 0.26, w * 0.32), long, Math.max(1, long * 0.05)], at: [along[0] * long * 0.5, pot - 1 + along[1] * long * 0.5 - long / 2, along[2] * long * 0.5], colour: mix(colour, "#0d2a1a", 0.4), up: mix(colour, "#d8f0a8", 0.1 + (index % 4) * 0.07), round: 400, lean: [tip, turn, 0] };
      }),
    ],
  };
};

const speaker: Maker = ({ w, h, d }, colour) => {
  const ring = against(colour, 0.3);
  const cone = (wide: number, y: number): Solid[] => [
    { size: [wide, 1.4, wide], at: [0, y - 0.7, d / 2 - 1], colour: ring, tube: true, sides: 18, lean: [Math.PI / 2, 0, 0] },
    { size: [wide * 0.8, 1.2, wide * 0.8], at: [0, y - 0.6, d / 2 - 0.6], colour: "#12151a", tube: true, sides: 18, lean: [Math.PI / 2, 0, 0] },
    { size: [wide * 0.3, wide * 0.3, 1], at: [0, y - wide * 0.15, d / 2 - 0.5], colour: ring, round: 20 },
  ];
  const wide = Math.min(w * 0.74, h * 0.46);
  return { solids: [{ size: [w, h, d - 1.4], at: [0, 0, -0.7], colour, round: 1.5 }, ...cone(wide, h * 0.34), ...cone(wide * 0.5, h * 0.76)] };
};

const door: Maker = ({ w, h, d }, colour) => {
  const edge = Math.min(6, w * 0.08);
  const frame = mix(colour, "#ffffff", 0.45);
  const inner = w - edge * 2;
  return {
    solids: [
      ...both.map((x): Solid => ({ size: [edge, h, d * 0.9], at: [x * (w / 2 - edge / 2), 0, 0], colour: frame })),
      { size: [inner, edge, d * 0.9], at: [0, h - edge, 0], colour: frame },
      { size: [inner - 0.8, h - edge - 1, d * 0.5], at: [0, 0.4, 0], colour },
      ...[[0.1, 0.34], [0.52, 0.4]].flatMap(([from, tall]): Solid[] => [
        { size: [inner * 0.72, h * tall, d * 0.64], at: [0, h * from, 0], colour: against(colour, 0.16) },
        { size: [inner * 0.64, h * tall - inner * 0.08, d * 0.68], at: [0, h * from + inner * 0.04, 0], colour },
      ]),
      { size: [3, 3, d * 0.96], at: [inner * 0.42, h * 0.48, 0], colour: dark },
      { size: [inner * 0.15, 1.8, d], at: [inner * 0.37, h * 0.486, 0], colour: dark },
    ],
  };
};

const glazed: Maker = ({ w, h, d }, colour, { sky }) => {
  const edge = Math.min(5, w * 0.08, h * 0.08);
  const wide = w - edge * 2;
  const tall = h - edge * 2;
  const panes = count(w, 70, 1, 4);
  const stars = sky?.stars === true ? 26 : 0;
  return {
    solids: [
      { size: [wide, tall, d * 0.24], at: [0, edge, 0], colour: sky?.bottom ?? none, up: sky?.top ?? against(none, 0.25), glow: true },
      ...each(stars).map((index): Solid => {
        const size = index % 5 === 0 ? 1.5 : 0.8;
        return { size: [size, size, d * 0.3], at: [(scatter(index, 12.99) - 0.5) * wide * 0.94, edge + tall * (0.22 + scatter(index, 78.23) * 0.74), 0], colour: index % 3 === 0 ? "#cfdcff" : "#ffffff", glow: true };
      }),
      ...both.map((x): Solid => ({ size: [edge, h, d * 0.8], at: [x * (w / 2 - edge / 2), 0, 0], colour })),
      ...both.map((y): Solid => ({ size: [wide, edge, d * 0.8], at: [0, y < 0 ? 0 : h - edge, 0], colour })),
      ...each(panes - 1).map((index): Solid => ({ size: [edge * 0.7, tall, d * 0.7], at: [((index + 1) / panes - 0.5) * wide, edge, 0], colour })),
      { size: [w, Math.min(2.4, edge * 0.6), d], at: [0, 0, 0], colour, round: 0.5 },
    ],
  };
};

export const darkGlass = { off: "#07080b", unknown: "#39414d" };

function slab(wide: number, tall: number, x: number, y: number, z: number, thick: number, colour: string, state: "on" | "off" | "unknown"): Solid[] {
  const glass = darkGlass[state === "unknown" ? "unknown" : "off"];
  const front = z + thick / 2;
  const edge = Math.min(1.4, wide * 0.03);
  const out: Solid[] = [
    { size: [wide, tall, thick], at: [x, y, z], colour, round: 0.6 },
    { size: [wide - edge * 2, tall - edge * 2.6, 0.3], at: [x, y + edge * 1.6, front - 0.1], colour: glass, up: state === "unknown" ? against(glass, 0.1) : "#181c26", glow: true },
  ];
  if (state !== "off") return out;
  const lean = 0.42;
  const reach = Math.min(tall * 0.62, wide * 0.5);
  return [...out, ...[[0.24, 5], [0.34, 1.6]].map(([part, size]): Solid => ({ size: [(size / 100) * wide, reach, 0.3], at: [x + wide * (0.5 - part), y + (tall - reach) / 2, front + 0.02], colour: "#12151d", up: "#2d3442", lean: [0, 0, -lean], glow: true }))];
}

const tv: Maker = ({ w, h, d }, colour, { live }) => {
  const stands = d >= 10 && h >= 20;
  const foot = stands ? h * 0.08 : 0;
  const thick = stands ? Math.min(4, d * 0.25) : Math.max(0.5, d - 0.3);
  const state = live?.is === "tv" ? live.state : "unknown";
  const edge = Math.min(1.4, w * 0.03);
  const solids = slab(w, h - foot, 0, foot, stands ? 0 : -0.15, thick, colour, state);
  if (stands) solids.push({ size: [w * 0.42, 1.4, d], at: [0, 0, 0], colour: dark, round: 0.5 }, { size: [w * 0.1, foot + 4, 2.4], at: [0, 0.6, -1.5], colour: dark });
  return { solids, screen: { at: [0, foot + edge * 1.6 + (h - foot - edge * 2.6) / 2, (stands ? 0 : -0.15) + thick / 2 + 0.14], wide: w - edge * 2, tall: h - foot - edge * 2.6 } };
};

const monitor: Maker = ({ w, h, d }, colour) => {
  const many = count(w, h * 1.7, 1, 3);
  const wide = w / many;
  const foot = d >= 8 ? h * 0.24 : 0;
  const thick = foot > 0 ? Math.min(4, d * 0.25) : Math.max(0.5, d - 0.3);
  return {
    solids: each(many).flatMap((index): Solid[] => {
      const x = (index - (many - 1) / 2) * wide;
      const face = slab(wide - 0.6, h - foot, x, foot, foot > 0 ? 0 : -0.15, thick, colour, "off");
      return foot === 0 ? face : [...face, { size: [wide * 0.4, 1.4, d], at: [x, 0, 0], colour: "#3a414c", round: 0.5 }, { size: [4, foot + 5, 2.4], at: [x, 0.5, -2], colour: "#3a414c" }];
    }),
  };
};

const screen: Maker = ({ w, h, d }, colour) => ({ solids: [{ size: [w, h, d * 0.8], at: [0, 0, -d * 0.1], colour: dark }, { size: [w - 6, h - 6, d * 0.4], at: [0, 3, d * 0.3], colour }] });

const server: Maker = ({ w, h, d }, colour, { live }) => {
  const light = stateColours[live?.is === "server" ? live.state : "unknown"];
  const slots = count(h, 7, 1, 5);
  return {
    solids: [
      { size: [w, h * 0.96, d - 0.8], at: [0, h * 0.04, -0.4], colour, round: 1.4 },
      { size: [w * 0.86, h * 0.05, d * 0.8], at: [0, 0, 0], colour: "#0f1216" },
      ...each(slots).map((index): Solid => ({ size: [w * 0.68, Math.min(1.4, h * 0.04), 0.5], at: [0, h * (0.42 + (index / slots) * 0.46), d / 2 - 0.5], colour: "#0d1014" })),
      { size: [w * 0.76, Math.max(1, h * 0.09), 0.8], at: [0, h * 0.18, d / 2 - 0.4], colour: light, glow: true },
    ],
  };
};

const printer: Maker = ({ w, h, d }, colour, { live }) => {
  const under = h > 60 ? h - Math.min(46, h * 0.5) : 0;
  const tall = h - under;
  const state = live?.is === "printer" ? live.state : "unknown";
  const part = live?.is !== "printer" || state === "off" || state === "idle" || state === "unknown" ? 0 : Math.min(Math.max(live.percent ?? 15, 4), 100) / 100;
  const bed = under + tall * 0.2;
  const most = tall * 0.5;
  const made = most * part;
  const bar = bed + Math.max(made, tall * 0.1) + tall * 0.05;
  const pale = "#d9dde3";
  const print = stateColours[state === "problem" || state === "paused" ? state : "printing"];
  return {
    solids: [
      ...(under === 0 ? [] : drawers({ w, h: under, d }, "#d3d6db", { shape: "drawers", width: w, height: under, depth: d, colour: null, live: null, sky: null, hangs: false }).solids),
      { size: [w * 0.94, tall * 0.12, d * 0.9], at: [0, under, 0], colour, round: 1.5 },
      { size: [w * 0.5, tall * 0.03, 0.8], at: [-w * 0.12, under + tall * 0.05, d * 0.45 + 0.2], colour: stateColours[state], glow: state !== "off" && state !== "unknown" },
      { size: [w * 0.7, tall * 0.03, d * 0.72], at: [0, bed - tall * 0.03, 0], colour: "#3a3f47", round: 0.6 },
      { size: [w * 0.1, tall * 0.08, d * 0.5], at: [0, under + tall * 0.1, 0], colour: steel },
      ...both.map((x): Solid => ({ size: [w * 0.07, tall * 0.9, d * 0.12], at: [x * w * 0.44, under + tall * 0.06, -d * 0.14], colour: pale, round: 1 })),
      { size: [w * 0.95, tall * 0.07, d * 0.12], at: [0, h - tall * 0.07, -d * 0.14], colour: pale, round: 1 },
      { size: [w * 0.84, tall * 0.07, d * 0.07], at: [0, bar, -d * 0.1], colour: steel },
      { size: [w * 0.17, tall * 0.16, d * 0.14], at: [0, bar - tall * 0.03, 0], colour: pale, round: 1.2 },
      { size: [w * 0.03, tall * 0.05, w * 0.03], at: [0, bar - tall * 0.05, 0], colour: "#c9a15a", tube: true, top: 3, sides: 8 },
      ...(part === 0 ? [] : [{ size: [w * 0.27, made, w * 0.27], at: [0, bed, 0], colour: print, tube: true, top: 1 - part * 0.35, sides: 6 } satisfies Solid]),
      { size: [w * 0.02, tall * 0.02, d], at: [w * 0.3, under, 0], colour },
      { size: [w, tall * 0.02, d * 0.3], at: [0, under, 0], colour },
    ],
  };
};

const pullup: Maker = ({ w, h, d }, colour) => {
  const grip = against(colour, 0.3);
  const post = Math.min(6, w * 0.08);
  return {
    solids: [
      ...both.flatMap((x): Solid[] => [
        { size: [post, post, d], at: [x * (w / 2 - post / 2), 0, 0], colour, round: 1 },
        { size: [post, h, post], at: [x * (w / 2 - post / 2), 0, -d * 0.3], colour, round: 1 },
        { size: [post * 0.7, h * 0.34, post * 0.7], at: [x * (w / 2 - post / 2), h * 0.02, -d * 0.06], colour, lean: [-0.5, 0, 0] },
        { size: [post * 0.8, post * 0.8, d * 0.55], at: [x * (w / 2 - post / 2), h * 0.5, -d * 0.04], colour: grip, round: 1.5 },
      ]),
      { size: [w, post, post], at: [0, h * 0.28, -d * 0.3], colour, round: 1 },
      { size: [w * 0.34, h * 0.2, 5], at: [0, h * 0.5, -d * 0.26], colour: "#1b1f26", round: 3, soft: true },
      { size: [w - post, post * 0.7, post * 0.7], at: [0, h * 0.56, -d * 0.3], colour },
      { size: [3.4, w, 3.4], at: [0, h - post * 0.9 - w / 2 + 1.7, -d * 0.3 + post * 0.3], colour: steel, tube: true, sides: 8, lean: [0, 0, Math.PI / 2] },
      ...both.map((x): Solid => ({ size: [4.4, w * 0.16, 4.4], at: [x * w * 0.22, h - post * 0.9 - w * 0.08 + 1.7, -d * 0.3 + post * 0.3], colour: "#15181d", tube: true, sides: 8, lean: [0, 0, Math.PI / 2] })),
    ],
  };
};

const basket: Maker = ({ w, h, d }, colour) => {
  const rows = count(h, 7, 3, 9);
  const tall = (h * 0.94) / rows;
  const deep = mix(colour, "#000000", 0.35);
  return {
    solids: [
      ...each(rows).map((row): Solid => {
        const wide = 0.84 + (row / rows) * 0.13;
        return { size: [w * wide, tall * 0.96, d * wide], at: [0, row * tall, 0], colour: row % 2 === 0 ? colour : mix(colour, "#000000", 0.14), round: 4 };
      }),
      ...both.flatMap((side): Solid[] => [
        { size: [w, h * 0.09, d * 0.07], at: [0, h * 0.91, side * d * 0.465], colour, round: 1.5 },
        { size: [w * 0.07, h * 0.09, d * 0.9], at: [side * w * 0.465, h * 0.91, 0], colour, round: 1.5 },
        { size: [w * 0.2, h * 0.06, d * 0.02], at: [0, h * 0.78, side * d * 0.485], colour: deep },
      ]),
      { size: [w * 0.88, 0.6, d * 0.88], at: [0, h * 0.935, 0], colour: deep },
      { size: [w * 0.6, h * 0.1, d * 0.55], at: [-w * 0.08, h * 0.89, 0], colour: "#dfe3ea", round: 9, soft: true },
      { size: [w * 0.4, h * 0.1, d * 0.4], at: [w * 0.18, h * 0.89, d * 0.14], colour: "#7f93bd", round: 9, soft: true },
    ],
  };
};

const shoes = ["#e4e6ea", "#3d4657", "#b5564d", "#8b6a4a", "#5f76b5"];

const rack: Maker = ({ w, h, d }, colour) => {
  const rows = count(h, 24, 1, 6);
  const pairs = count(w, 26, 1, 6);
  const tall = (h - 2) / rows;
  const wide = (w - 6) / pairs;
  const size = Math.min(tall * 0.4, 10);
  return {
    solids: [
      ...both.flatMap((x) => both.map((z): Solid => ({ size: [2.6, h, 2.6], at: [x * (w / 2 - 1.3), 0, z * (d / 2 - 1.3)], colour, round: 0.5 }))),
      ...each(rows).flatMap((row) => each(3).map((slat): Solid => ({ size: [w - 3, 1.4, d * 0.22], at: [0, tall * row + Math.min(6, tall * 0.2), (slat - 1) * d * 0.33], colour }))),
      { size: [w, 2, d], at: [0, h - 2, 0], colour, round: 0.6 },
      ...each(rows * pairs).flatMap((index): Solid[] => {
        if (index % 4 === 3) return [];
        const x = ((index % pairs) - (pairs - 1) / 2) * wide;
        const y = tall * Math.floor(index / pairs) + Math.min(6, tall * 0.2) + 1.4;
        const tone = shoes[index % 5];
        return both.flatMap((side): Solid[] => [
          { size: [wide * 0.34, size * 0.6, d * 0.78], at: [x + side * wide * 0.2, y, d * 0.02], colour: tone, round: 4 },
          { size: [wide * 0.32, size, d * 0.34], at: [x + side * wide * 0.2, y, -d * 0.18], colour: tone, round: 3 },
        ]);
      }),
    ],
  };
};

const mirror: Maker = ({ w, h, d }, colour) => {
  const edge = Math.min(4, w * 0.08);
  const reach = Math.min(h * 0.4, w * 0.9);
  const glint = (y: number, size: number): Solid => ({ size: [size, reach, 0.2], at: [0, y, d * 0.42], colour: "#c3d2e0", up: "#dbe6f0", lean: [0, 0, -0.5], glow: true });
  return {
    solids: [
      { size: [w, h, d * 0.8], at: [0, 0, -d * 0.1], colour, round: 1 },
      { size: [w - edge * 2, h - edge * 2, d * 0.2], at: [0, edge, d * 0.3], colour: "#8ea3b8", up: "#b7c8d8" },
      glint(h * 0.42, w * 0.1),
      { ...glint(h * 0.34, w * 0.035), at: [w * 0.16, h * 0.34, d * 0.42] },
      ...both.map((x): Solid => ({ size: [edge, h, d], at: [x * (w / 2 - edge / 2), 0, 0], colour, round: 0.8 })),
    ],
  };
};

const boxed: Maker = ({ w, h, d }, colour) => {
  const lid = Math.min(h * 0.22, 8);
  return { solids: [{ size: [w - 1.2, h - lid, d - 1.2], at: [0, 0, 0], colour, round: 0.8 }, { size: [w, lid, d], at: [0, h - lid, 0], colour: mix(colour, "#ffffff", 0.14), round: 1 }, { size: [w * 0.24, Math.min(5, h * 0.12), d - 0.6], at: [0, h * 0.46, 0], colour: mix(colour, "#ffffff", 0.45) }] };
};

const makers: Record<string, Maker> = { bed, desk, chair, shelf, wardrobe, drawers, "tv-stand": tvStand, sofa, table, rug, lamp, plant, speaker, door, window: glazed, tv, monitor, screen, server, printer, pullup, basket, rack, mirror, box: boxed };
export const shapeNames = Object.keys(makers);

export function roomShape(ask: Ask): Shape {
  const name = Object.hasOwn(makers, ask.shape) ? ask.shape : "box";
  return makers[name]({ w: ask.width, h: ask.height, d: ask.depth }, ask.colour ?? defaults[name], ask);
}
