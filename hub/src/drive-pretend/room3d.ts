import { BufferAttribute, DataTexture, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, SRGBColorSpace, type Material, type Texture } from "three";
import { door, glass, room, rug, things, type Thing } from "../../drive-pretend-room.js";
import { createMould, hex, type Mould, type V3 } from "./build.js";
import { createLight, pane, shell, sunlight, type Block, type Light, type Rgb } from "./light.js";
import { boards, carpet, cloth, createDice, duvet, grain, monitor, outdoors, pictures, plaster } from "./paint.js";

const m = (mm: number): number => mm / 1000;
const spot = (x: number, y: number, z: number): V3 => [m(x), m(z), -m(y)];
const radians = (degrees: number): number => (degrees * Math.PI) / 180;
const scale = 3;

export type Room3d = { group: Group; light: Light; free: () => void };

const named = (id: string): Thing => {
  const found = things.find((one) => one.id === id);
  if (found === undefined) throw new Error(`There's no ${id} in the room`);
  return found;
};

const high: readonly (Block & { from?: string })[] = [
  { x: -1.03, y: 0.33, z: -1.27, w: 0.9, h: 0.2, d: 2 },
  { x: -1.03, y: 0.62, z: -2.275, w: 0.94, h: 0.84, d: 0.05 },
  { x: 1.39, y: 0.735, z: -1.55, w: 0.62, h: 0.03, d: 1.36 },
  { x: 1.5, y: 1.06, z: -1.62, w: 0.05, h: 0.34, d: 0.6 },
  { x: 0.7, y: 0.45, z: -1.66, w: 0.42, h: 0.03, d: 0.41, turn: radians(14) },
  { x: -0.42, y: 1.5, z: -2.24, w: 0.2, h: 1.36, d: 0.09 },
  { x: 1.02, y: 1.5, z: -2.24, w: 0.2, h: 1.36, d: 0.09 },
  { x: -0.4, y: 0.62, z: -2.13, w: 0.3, h: 0.45, d: 0.26 },
];

export function blocksOf(): Block[] {
  return [
    ...things.map((one) => ({ x: m(one.x), y: m(one.z + one.h / 2), z: -m(one.y), w: m(one.w) * (one.round ? 0.86 : 0.97), h: m(one.h), d: m(one.d) * (one.round ? 0.86 : 0.97), turn: radians(one.turn) })),
    ...high,
  ];
}

const books = ["#c4553b", "#e0a83e", "#3c7a89", "#5b4779", "#d9cfb8", "#2f4858", "#7da87b", "#b7506a", "#e5814c", "#40566b"].map(hex);
const white = hex("#efece4");
const wood = hex("#d8b283");
const steel = hex("#aeb6bf");
const dark = hex("#262b33");

function furniture(plain: Mould, timber: Mould, fabric: Mould, covers: Mould): void {
  const dice = createDice(99);
  for (const one of things) {
    const turn = radians(one.turn);
    const middle = spot(one.x, one.y, one.z + one.h / 2);
    const size: V3 = [m(one.w), m(one.h), m(one.d)];
    if (one.id.startsWith("bed-leg")) timber.box(middle, size, hex("#a77b4e"), { uv: 2 });
    else if (one.id.startsWith("desk-leg")) plain.box(middle, size, white, {});
    else if (one.id.startsWith("chair-leg")) timber.turned(middle[0], middle[2], [[0.012, 0], [0.018, 0.1], [0.018, 0.44]], hex("#c99a62"), { around: 10 });
    else if (one.id === "blanket") {
      const rows = 54;
      const start = one.y - one.d / 2;
      const wave = (k: number): number => Math.sin((k / rows) * Math.PI * 11) * 0.011;
      for (let i = 0; i < rows; i += 1) {
        const from = -m(start + (i * one.d) / rows);
        covers.sheet([m(one.x) + wave(i), m(one.z), from], [wave(i + 1) - wave(i), 0, -m(one.d / rows)], [-0.012, m(one.h) - 0.05, 0], [1, 1, 1], { cell: 0.07, uv: [-from * 0.9, 0, -from * 0.9 + m(one.d / rows) * 0.9, 0.36] });
      }
    } else if (one.id === "drawers") {
      plain.box(middle, size, white, { cell: 0.1 });
      for (let i = 0; i < 3; i += 1) {
        const y = m(one.z) + 0.03 + i * 0.22;
        plain.box([middle[0] - size[0] / 2 - 0.008, y + 0.1, middle[2]], [0.018, 0.2, size[2] - 0.03], hex("#f6f3ec"), { cell: 0.1 });
        plain.box([middle[0] - size[0] / 2 - 0.026, y + 0.15, middle[2]], [0.014, 0.014, 0.13], steel, {});
      }
    } else if (one.id === "radiator") {
      for (let i = 0; i < 17; i += 1) plain.soft([m(one.x - one.w / 2 + ((i + 0.5) * one.w) / 17), middle[1], middle[2]], [0.054, size[1], size[2]], 0.02, white, { cuts: 4 });
      for (const side of [-1, 1]) plain.box([m(one.x) + side * 0.45, 0.06, middle[2]], [0.018, 0.12, 0.018], steel, {});
    } else if (one.id === "bookcase") bookcase(one, plain, timber, dice);
    else if (one.id === "cardboard-box") {
      const card = hex("#b98a57");
      timber.box(middle, size, card, { turn, skip: "top", uv: 0.6, cell: 0.06 });
      timber.box([middle[0], middle[1] + 0.01, middle[2]], [size[0] - 0.014, size[1] - 0.02, size[2] - 0.014], hex("#6d4d2d"), { turn, skip: "under left right back front" });
      for (const [side, lean] of [[-1, -0.7], [1, 0.5]] as const) {
        const out = side * (size[0] / 2);
        const cos = Math.cos(turn);
        const sin = Math.sin(turn);
        const from: V3 = [middle[0] + out * cos + (size[2] / 2) * sin * -1, m(one.h), middle[2] + out * sin + (size[2] / 2) * cos];
        for (const flip of [0, 1]) {
          const right: V3 = [size[2] * sin, 0, -size[2] * cos];
          const up: V3 = [Math.abs(lean) * side * 0.13 * cos, 0.085, Math.abs(lean) * side * 0.13 * sin];
          timber.sheet(flip === 0 ? from : [from[0] + right[0], from[1], from[2] + right[2]], flip === 0 ? right : [-right[0], 0, -right[2]], up, card, { cell: 0.06 });
        }
      }
      plain.box([middle[0], middle[1], middle[2]], [0.05, size[1] + 0.002, size[2] + 0.004], hex("#d9c49a"), { turn, skip: "top under left right" });
    } else if (one.id === "rucksack") {
      const lean = 0.08;
      fabric.soft(middle, size, 0.08, hex("#4a6b57"), { turn, lean, cuts: 9, uv: 3 });
      fabric.soft([middle[0] + 0.02, middle[1] - 0.075, middle[2] + 0.105], [0.21, 0.18, 0.08], 0.035, hex("#3b5746"), { turn, cuts: 7, uv: 3 });
      fabric.soft([middle[0] + 0.02, middle[1] + 0.1, middle[2] + 0.1], [0.22, 0.12, 0.07], 0.03, hex("#577c65"), { turn, cuts: 7, uv: 3 });
      plain.box([middle[0] + 0.03, middle[1] - 0.03, middle[2] + 0.15], [0.1, 0.012, 0.008], hex("#e0a83e"), { turn });
    } else if (one.id === "bin") {
      plain.turned(middle[0], middle[2], [[0.09, 0.002], [0.098, 0.01], [0.12, 0.28], [0.122, 0.29], [0.114, 0.29], [0.1, 0.06], [0, 0.06]], hex("#e3b23c"), { around: 28 });
    } else if (one.id === "plant") plant(one, plain, dice);
    else if (one.id === "books") {
      [["#3c7a89", 26, 0], ["#e0a83e", 20, 9], ["#b7506a", 28, -6], ["#2f4858", 18, 4]].reduce((up, [colour, tall, off]) => {
        const [thick, by] = [m(Number(tall)), radians(Number(off))];
        const wide: V3 = [m(one.w) * (1 - up * 0.8), thick, m(one.d) * (1 - up * 0.8)];
        plain.box([middle[0], up + thick / 2, middle[2]], wide, hex(String(colour)), { turn: turn + by });
        plain.box([middle[0] + 0.004, up + thick / 2, middle[2]], [wide[0] + 0.001, thick - 0.007, wide[2] + 0.001], hex("#f1e9d6"), { turn: turn + by, skip: "top under left" });
        return up + thick;
      }, 0);
    } else if (one.id.startsWith("trainer")) trainer(one, plain, fabric);
    else if (one.id === "cushion") fabric.soft([middle[0], 0.062, middle[2]], [0.44, 0.12, 0.42], 0.058, hex("#d98a4a"), { turn, cuts: 12, uv: 3, bulge: 0.35 });
    else if (one.id === "ball") {
      const outline = Array.from({ length: 21 }, (_, i): [number, number] => [Math.sin((i / 20) * Math.PI) * 0.11, 0.11 - Math.cos((i / 20) * Math.PI) * 0.11]);
      const inks = ["#e4573d", "#f3e7d0", "#2f5d73", "#f3e7d0"].map(hex);
      for (let i = 0; i < 8; i += 1) plain.turned(middle[0], middle[2], outline, inks[i % 4] as Rgb, { around: 5, from: i / 8, share: 1 / 8 });
    } else plain.box(middle, size, wood, { turn });
  }
}

function bookcase(one: Thing, plain: Mould, timber: Mould, dice: () => number): void {
  const [x, z] = [m(one.x), -m(one.y)];
  const [w, h, d] = [m(one.w), m(one.h), m(one.d)];
  const thick = 0.022;
  timber.box([x - w / 2 + 0.006, h / 2, z], [0.012, h, d], wood, { skip: "left", uv: 1.4 });
  for (const side of [-1, 1]) timber.box([x, h / 2, z + side * (d / 2 - thick / 2)], [w, h, thick], wood, { uv: 1.4 });
  const shelves = 5;
  for (let i = 0; i <= shelves; i += 1) {
    const y = 0.05 + (i * (h - 0.06)) / shelves;
    timber.box([x, y, z], [w - 0.004, thick, d - thick * 2], wood, { uv: 1.4, cell: 0.08 });
    if (i === shelves) break;
    let along = z - d / 2 + thick + 0.012;
    const until = z + d / 2 - thick - 0.03 - (i % 2 === 0 ? 0.16 : 0);
    while (along < until) {
      const fat = 0.018 + dice() * 0.03;
      if (dice() < 0.08) {
        along += 0.04;
        continue;
      }
      const tall = 0.17 + dice() * 0.08;
      const deep = 0.13 + dice() * 0.05;
      plain.box([x + w / 2 - 0.05 - deep / 2 - dice() * 0.02, y + thick / 2 + tall / 2, along + fat / 2], [deep, tall, fat - 0.002], books[Math.floor(dice() * books.length)] as Rgb, { cell: 0.09 });
      along += fat;
    }
    if (i % 2 === 0) plain.turned(x + 0.03, z + d / 2 - 0.12, i === 0 ? [[0.05, y + 0.012], [0.055, y + 0.05], [0.055, y + 0.12], [0, y + 0.12]] : [[0.03, y + 0.012], [0.05, y + 0.06], [0.022, y + 0.14], [0.03, y + 0.16]], books[(i * 3 + 1) % books.length] as Rgb, { around: 16 });
  }
  timber.box([x + w / 2 - 0.01, 0.022, z], [0.016, 0.044, d - thick * 2], wood, { uv: 1.4 });
}

function plant(one: Thing, plain: Mould, dice: () => number): void {
  const [x, z] = [m(one.x), -m(one.y)];
  plain.turned(x, z, [[0.075, 0.001], [0.105, 0.2], [0.108, 0.22], [0.095, 0.22], [0.09, 0.19], [0, 0.19]], hex("#e9e3d6"), { around: 24 });
  for (let i = 0; i < 26; i += 1) {
    const angle = i * 2.4;
    const reach = 0.05 + dice() * 0.1;
    const top = 0.42 + dice() * 0.42;
    const green = [hex("#3f7d4f"), hex("#5a9a5c"), hex("#2f6644")][i % 3] as Rgb;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const wide = 0.022 + dice() * 0.02;
    let base: V3 = [x + cos * 0.02, 0.19, z + sin * 0.02];
    for (let k = 1; k <= 3; k += 1) {
      const share = k / 3;
      const next: V3 = [x + cos * reach * share ** 1.8, 0.19 + (top - 0.19) * (1 - (1 - share) ** 1.5), z + sin * reach * share ** 1.8];
      const [a, b] = [wide * [0.6, 1.2, 1.0][k - 1]!, wide * [1.2, 1.0, 0.1][k - 1]!];
      const up: V3 = [next[0] - base[0], next[1] - base[1], next[2] - base[2]];
      plain.sheet([base[0] - sin * a, base[1], base[2] + cos * a], [sin * 2 * ((a + b) / 2), 0, -cos * 2 * ((a + b) / 2)], up, green, {});
      plain.sheet([base[0] + sin * a, base[1], base[2] - cos * a], [-sin * 2 * ((a + b) / 2), 0, cos * 2 * ((a + b) / 2)], up, green, {});
      base = next;
    }
  }
}

function trainer(one: Thing, plain: Mould, fabric: Mould): void {
  const turn = radians(one.turn);
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const at = (x: number, y: number, z: number): V3 => [m(one.x) + x * cos - z * sin, y, -m(one.y) + x * sin + z * cos];
  plain.soft(at(0, 0.014, 0), [0.096, 0.028, 0.275], 0.013, hex("#f4f1ea"), { turn, cuts: 8 });
  fabric.soft(at(0, 0.05, 0.055), [0.084, 0.09, 0.15], 0.034, hex("#3a6ea5"), { turn, cuts: 9, uv: 4 });
  fabric.soft(at(0, 0.041, -0.062), [0.088, 0.062, 0.145], 0.03, hex("#3a6ea5"), { turn, cuts: 9, uv: 4 });
  fabric.soft(at(0, 0.06, -0.022), [0.05, 0.062, 0.12], 0.022, hex("#f4f1ea"), { turn, cuts: 6, uv: 4 });
  plain.soft(at(0, 0.091, 0.062), [0.05, 0.016, 0.085], 0.007, hex("#1d2530"), { turn, cuts: 5 });
  for (let i = 0; i < 3; i += 1) plain.box(at(0, 0.079 + i * 0.007, -0.052 + i * 0.024), [0.052, 0.006, 0.008], hex("#e4573d"), { turn });
}

function upHigh(plain: Mould, timber: Mould, fabric: Mould, covers: Mould): void {
  timber.box([-1.03, 0.25, -1.27], [0.92, 0.09, 2.02], hex("#a77b4e"), { uv: 1.5, cell: 0.1 });
  timber.box([-1.03, 0.66, -2.275], [0.96, 0.92, 0.045], hex("#a77b4e"), { uv: 1.5 });
  fabric.soft([-1.03, 0.37, -1.27], [0.9, 0.17, 1.98], 0.05, white, { cuts: 14, uv: 3 });
  covers.soft([-1.02, 0.44, -1.05], [0.95, 0.12, 1.5], 0.055, [1, 1, 1], { cuts: 22, uv: 0.9, bulge: 0.25 });
  for (const side of [-1, 1]) fabric.soft([-1.03 + side * 0.21, 0.51, -2.02], [0.42, 0.13, 0.32], 0.06, hex("#f6f3ea"), { cuts: 12, uv: 3, bulge: 0.4, turn: side * 0.06 });
  timber.box([1.39, 0.735, -1.55], [0.62, 0.03, 1.36], hex("#e3c59a"), { uv: 1.4, cell: 0.08 });
  plain.box([1.6, 0.762, -1.62], [0.17, 0.014, 0.24], dark, {});
  plain.box([1.62, 0.86, -1.62], [0.03, 0.2, 0.05], dark, {});
  plain.soft([1.56, 1.06, -1.62], [0.035, 0.36, 0.62], 0.012, dark, { cuts: 6 });
  plain.soft([1.27, 0.757, -1.6], [0.13, 0.016, 0.4], 0.006, hex("#dfe3e8"), { cuts: 6 });
  plain.soft([1.28, 0.762, -1.29], [0.1, 0.026, 0.06], 0.012, dark, { cuts: 6 });
  plain.turned(1.55, -2.05, [[0.08, 0.751], [0.08, 0.762], [0.012, 0.768], [0.011, 1.08], [0, 1.08]], hex("#e0a83e"), { around: 18 });
  plain.turned(1.47, -2.05, [[0.075, 1.03], [0.07, 1.05], [0.03, 1.12], [0, 1.13]], hex("#e0a83e"), { around: 20 });
  plain.turned(1.3, -2.02, [[0.034, 0.751], [0.037, 0.76], [0.038, 0.84], [0.032, 0.84], [0.03, 0.78], [0, 0.78]], hex("#e4573d"), { around: 18 });
  const chair = named("chair-leg-1");
  const other = named("chair-leg-4");
  const [cx, cz] = [m(chair.x + other.x) / 2, -m(chair.y + other.y) / 2];
  const turn = radians(14);
  const from = (x: number, y: number, z: number): V3 => [cx + x * Math.cos(turn) - z * Math.sin(turn), y, cz + x * Math.sin(turn) + z * Math.cos(turn)];
  timber.soft(from(0, 0.452, 0), [0.43, 0.034, 0.42], 0.015, hex("#c99a62"), { turn, cuts: 8, uv: 2 });
  for (const side of [-1, 1]) timber.box(from(-0.19, 0.66, side * 0.17), [0.028, 0.42, 0.028], hex("#c99a62"), { turn, uv: 2 });
  for (const y of [0.62, 0.72, 0.82]) timber.soft(from(-0.19, y, 0), [0.02, 0.062, 0.37], 0.009, hex("#c99a62"), { turn, cuts: 6, uv: 2 });
  for (const side of [-1, 1]) timber.box(from(0, 0.17, side * 0.18), [0.34, 0.02, 0.02], hex("#c99a62"), { turn, uv: 2 });
}

function curtains(fabric: Mould): void {
  for (const [from, to] of [[glass.left - 260, glass.left - 20], [glass.right + 20, glass.right + 260]] as const) {
    const cuts = 26;
    const at = (k: number): V3 => [m(from + ((to - from) * k) / cuts), 0.72, -m(room.front) + 0.06 + Math.sin(k * 1.45) * 0.028];
    for (let k = 0; k < cuts; k += 1) {
      const [a, b] = [at(k), at(k + 1)];
      fabric.sheet(a, [b[0] - a[0], 0, b[2] - a[2]], [0, 1.44, 0], hex("#4f8a86"), { cell: 0.16, uv: [k / 6, 0, (k + 1) / 6, 7] });
    }
  }
}

function walls(plain: Mould, wall: Mould, timber: Mould): void {
  const [cream, blue] = [hex("#e8dfd0"), hex("#86a7a3")];
  const cell = 0.11;
  const up = shell.top;
  const { left, right, front, back } = shell;
  const uv = (wide: number, tall: number): [number, number, number, number] => [0, 0, wide * 2, tall * 2];
  wall.sheet([left, 0, back], [0, 0, front - back], [0, up, 0], cream, { cell, uv: uv(back - front, up) });
  wall.sheet([right, 0, front], [0, 0, back - front], [0, up, 0], cream, { cell, uv: uv(back - front, up) });
  const panel = (x0: number, x1: number, y0: number, y1: number): void => wall.sheet([x0, y0, front], [x1 - x0, 0, 0], [0, y1 - y0, 0], blue, { cell, uv: uv(x1 - x0, y1 - y0) });
  panel(left, pane.left, 0, up);
  panel(pane.right, right, 0, up);
  panel(pane.left, pane.right, 0, pane.low);
  panel(pane.left, pane.right, pane.top, up);
  wall.sheet([right, 0, back], [left - right, 0, 0], [0, up, 0], cream, { cell, uv: uv(right - left, up) });
  wall.sheet([left, up, front], [right - left, 0, 0], [0, 0, back - front], hex("#f7f4ee"), { cell: 0.16, uv: uv(right - left, back - front) });
  const skirting = 0.095;
  const trim = (middle: V3, size: V3): void => plain.box(middle, size, white, { cell: 0.14 });
  trim([left + 0.008, skirting / 2, (front + back) / 2], [0.016, skirting, back - front]);
  trim([right - 0.008, skirting / 2, (front + back) / 2], [0.016, skirting, back - front]);
  trim([(left + right) / 2, skirting / 2, front + 0.008], [right - left, skirting, 0.016]);
  const [doorLeft, doorRight, doorTop] = [m(door.left), m(door.right), m(door.top)];
  trim([(left + doorLeft - 0.07) / 2, skirting / 2, back - 0.008], [doorLeft - 0.07 - left, skirting, 0.016]);
  trim([(right + doorRight + 0.07) / 2, skirting / 2, back - 0.008], [right - doorRight - 0.07, skirting, 0.016]);
  for (const x of [doorLeft - 0.035, doorRight + 0.035]) trim([x, doorTop / 2 + 0.035, back - 0.014], [0.07, doorTop + 0.07, 0.028]);
  trim([(doorLeft + doorRight) / 2, doorTop + 0.035, back - 0.014], [doorRight - doorLeft, 0.07, 0.028]);
  plain.box([(doorLeft + doorRight) / 2, doorTop / 2 + 0.004, back - 0.008], [doorRight - doorLeft - 0.006, doorTop - 0.008, 0.016], hex("#f3efe6"), { cell: 0.1 });
  for (const [x, y, w, h] of [[-0.19, 0.5, 0.26, 0.72], [0.19, 0.5, 0.26, 0.72], [-0.19, 1.42, 0.26, 0.86], [0.19, 1.42, 0.26, 0.86]] as const) plain.box([(doorLeft + doorRight) / 2 + x, y, back - 0.018], [w, h, 0.012], hex("#e6e0d3"), { cell: 0.12 });
  plain.box([doorLeft + 0.07, 1.0, back - 0.04], [0.11, 0.018, 0.018], steel, {});
  const frame = 0.05;
  const z = front + 0.012;
  const middle = (pane.left + pane.right) / 2;
  trim([middle, pane.low - 0.02, front + 0.07], [pane.right - pane.left + 0.12, 0.03, 0.14]);
  for (const x of [pane.left + frame / 2, middle, pane.right - frame / 2]) trim([x, (pane.low + pane.top) / 2, z], [frame, pane.top - pane.low, 0.05]);
  for (const y of [pane.low + frame / 2, pane.top - 0.34, pane.top - frame / 2]) trim([middle, y, z], [pane.right - pane.left, frame * 0.8, 0.045]);
  timber.box([middle, pane.top + 0.16, front + 0.075], [pane.right - pane.left + 0.7, 0.022, 0.022], hex("#a77b4e"), {});
  plain.box([left + 0.006, 0.3, 0.02], [0.01, 0.086, 0.146], white, {});
}

const evenly = (bright: number): Pick<Light, "at"> => ({ at: () => [bright, bright, bright] });

async function floorLight(light: Light, rest: () => Promise<void> | null): Promise<Texture> {
  const [wide, tall] = [192, 216];
  const dice = createDice(13);
  const soft = new Float32Array(wide * tall * 3);
  const sun = new Float32Array(wide * tall);
  for (let i = 0; i < wide * tall; i += 1) {
    const x = shell.left + (((i % wide) + 0.5) / wide) * (shell.right - shell.left);
    const z = shell.back + ((Math.floor(i / wide) + 0.5) / tall) * (shell.front - shell.back);
    const under = light.covered(x, z);
    soft.set(under ? [0.09, 0.08, 0.07] : light.soft(x, 0, z, 0, 1, 0, (dice() - 0.5) * 0.3, (dice() - 0.5) * 0.36), i * 3);
    sun[i] = under ? 0 : light.sun(x, 0, z, 0, 1, 0, 4);
    if (i % 32 === 0) await rest();
  }
  const store = (value: number): number => {
    const share = Math.min(1, value / scale);
    return Math.round(255 * (share <= 0.0031308 ? share * 12.92 : 1.055 * share ** (1 / 2.4) - 0.055));
  };
  const data = new Uint8Array(wide * tall * 4).fill(255);
  for (let k = 0; k < tall; k += 1) {
    for (let i = 0; i < wide; i += 1) {
      for (let part = 0; part < 3; part += 1) {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) sum += (soft[(Math.min(tall - 1, Math.max(0, k + dy)) * wide + Math.min(wide - 1, Math.max(0, i + dx))) * 3 + part] as number) * (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
        data[(k * wide + i) * 4 + part] = store(sum / 16 + (sun[k * wide + i] as number) * (sunlight[part] as number));
      }
    }
  }
  const made = new DataTexture(data, wide, tall);
  made.colorSpace = SRGBColorSpace;
  made.magFilter = LinearFilter;
  made.minFilter = LinearMipmapLinearFilter;
  made.generateMipmaps = true;
  made.channel = 1;
  made.needsUpdate = true;
  return made;
}

export async function createRoom3d(sharp: number, rest: () => Promise<void> | null): Promise<Room3d> {
  const light = createLight(blocksOf());
  const group = new Group();
  const freed: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(one: T): T => {
    freed.push(one);
    return one;
  };
  const material = (map: Texture | null, more: (made: MeshBasicMaterial) => void = () => undefined): Material => {
    const made = keep(new MeshBasicMaterial({ color: "#ffffff" }));
    made.map = map === null ? null : keep(map);
    made.vertexColors = true;
    more(made);
    return made;
  };

  const [plain, timber, fabric, covers, wall, folds] = [createMould(), createMould(), createMould(), createMould(), createMould(), createMould()];
  furniture(plain, timber, fabric, covers);
  upHigh(plain, timber, fabric, covers);
  walls(plain, wall, timber);
  curtains(folds);
  const weave = keep(cloth());
  const sheets: [Mould, Material][] = [
    [plain, material(null)],
    [timber, material(grain())],
    [fabric, material(weave)],
    [covers, material(duvet(), (made) => (made.side = DoubleSide))],
    [folds, material(weave, (made) => (made.side = DoubleSide))],
    [wall, material(plaster())],
  ];
  for (const [mould, look] of sheets) group.add(new Mesh(keep(await mould.lit(light, rest)), look));

  const fall = keep(await floorLight(light, rest));
  const ground = async (corners: { left: number; right: number; back: number; front: number }, y: number, map: Texture, uv: [number, number, number, number]): Promise<void> => {
    const flat = createMould();
    flat.sheet([m(corners.left), y, -m(corners.back)], [m(corners.right - corners.left), 0, 0], [0, 0, -m(corners.front - corners.back)], [1, 1, 1], { cell: 9, uv });
    const geometry = keep(await flat.lit(evenly(1), () => null));
    const positions = geometry.getAttribute("position");
    const second = new Float32Array(positions.count * 2);
    for (let i = 0; i < positions.count; i += 1) second.set([(positions.getX(i) - shell.left) / (shell.right - shell.left), (shell.back - positions.getZ(i)) / (shell.back - shell.front)], i * 2);
    geometry.setAttribute("uv1", new BufferAttribute(second, 2));
    group.add(new Mesh(geometry, material(map, (made) => {
      made.lightMap = fall;
      made.lightMapIntensity = scale * Math.PI;
    })));
  };
  await ground(room, 0, boards(sharp), [0, 0, 2.9, 3.27]);
  await ground(rug, 0.007, carpet(sharp), [0, 0, 1, 1]);
  const edge = createMould();
  const [rugX, rugZ] = [m(rug.left + rug.right) / 2, -m(rug.back + rug.front) / 2];
  edge.box([rugX, 0.0034, rugZ], [m(rug.right - rug.left) + 0.004, 0.0068, m(rug.front - rug.back) + 0.004], hex("#a4482e"), { skip: "top under", cell: 0.1 });
  group.add(new Mesh(keep(await edge.lit(light, rest)), sheets[0]?.[1]));

  const lit = async (map: Texture, bright: number, draw: (mould: Mould) => void): Promise<void> => {
    const mould = createMould();
    draw(mould);
    group.add(new Mesh(keep(await mould.lit(evenly(bright), () => null)), material(map)));
  };
  await lit(outdoors(), 2.1, (mould) => mould.sheet([pane.left, pane.low, shell.front - 0.02], [pane.right - pane.left, 0, 0], [0, pane.top - pane.low, 0], [1, 1, 1], { cell: 9 }));
  await lit(monitor(), 0.9, (mould) => mould.sheet([1.5415, 0.9, -1.91], [0, 0, 0.58], [0, 0.32, 0], [1, 1, 1], { cell: 9 }));
  const posters = createMould();
  const poster = (corner: V3, right: V3, up: V3, uv: [number, number, number, number]): void => posters.sheet(corner, right, up, [1, 1, 1], { cell: 0.12, uv });
  poster([-1.494, 1.15, -0.72], [0, 0, -0.62], [0, 0.72, 0], [0, 0, 0.5, 1]);
  poster([1.0, 1.15, 1.294], [-0.62, 0, 0], [0, 0.62, 0], [0.5, 0, 1, 1]);
  group.add(new Mesh(keep(await posters.lit(light, rest)), material(pictures())));
  return {
    group,
    light,
    free: () => {
      for (const one of freed) one.dispose();
    },
  };
}
