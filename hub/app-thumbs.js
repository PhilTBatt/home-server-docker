// @ts-check
import { Pen } from "./wall-look-pen.js";
import { bedroom, city, outside } from "./wall-look-things.js";
import { thumbs } from "./wall-look-thumbs.js";

/** @typedef {import("./wall-look-pen.js").Point} Point */
/** @typedef {(pen: Pen, t: number) => void} Draw */

const turn = Math.PI * 2;
/** @param {Pen} pen @param {string} [tone] */
const slab = (pen, tone = "slab") => pen.box(-4, -4, -0.4, 8, 8, 0.4, tone, { L: -2, fl: 0.8 });
/** @param {number} r @param {number} z @param {number} [count] @returns {Point[]} */
const ringOf = (r, z, count = 30) => Array.from({ length: count + 1 }, (_, i) => [r * Math.cos((i / count) * turn), r * Math.sin((i / count) * turn), z]);

/** @type {Draw} */
function network(pen) {
  slab(pen);
  pen.box(-1, -1, 0, 2, 2, 1, "field", { fl: 1.6 });
  for (const r of [1.6, 2.4, 3.2]) pen.wire(ringOf(r, 1 + r * 0.3, 30), "field", 2.6, { L: 1, plain: 1, a: 1.1 - r * 0.22 });
  for (let i = 0; i < 6; i++) {
    const g = (i / 6) * turn + 0.3, x = 3.1 * Math.cos(g), y = 3.1 * Math.sin(g);
    pen.wire([[0, 0, 0.6], [x, y, 0.3]], "post", 2, { L: -1, plain: 1 });
    pen.box(x - 0.45, y - 0.45, 0, 0.9, 0.9, 0.6 + 0.5 * (i % 3), ["watch", "civic", "next"][i % 3]);
  }
}

/** @type {Draw} */
function pads(pen) {
  slab(pen);
  pen.box(-3.1, -2.6, 0, 2.6, 2.6, 1.1, "field", { fl: 1.3 });
  pen.ball([-1.8, -1.3, 1.5], 0.75, "slab", { up: 1 });
  pen.wire([[-1.8, -1.3, 2.1], [-1.35, -0.9, 2.1]], "next", 5, { up: 2 });
  pen.box(0.4, -2.8, 0, 2.8, 3.6, 0.6, "civic");
  for (let i = 0; i < 9; i++) pen.box(0.62 + (i % 3) * 0.84, -2.58 + Math.floor(i / 3) * 1.12, 0.6, 0.66, 0.84, 0.35, i === 4 ? "watch" : "metal", { up: 1 });
  pen.box(-2.8, 1.2, 0, 2.2, 2, 0.9, "watch", { fl: 1.2 });
  pen.wire([[-0.6, 2.2, 0.4], [1, 2.6, 0.3], [3.2, 2.2, 0.3]], "wall", 5, { up: 1 });
  pen.ball([-1.7, 2.2, 1.05], 0.25, "next", { up: 2, glow: 4 });
}

/** @type {Draw} */
function shapes(pen) {
  slab(pen);
  pen.box(-3.2, -3, 0, 2.6, 2.6, 2.6, "media");
  pen.ball([1.8, -1.4, 1.4], 1.4, "voice");
  pen.wire([...ringOf(1.4, 0.05, 26).map(([x, y, z]) => [x - 1.4, y + 2, z])], "civic", 4);
  const top = [-1.4, 2, 3];
  for (let i = 0; i < 26; i += 5) pen.wire([[-1.4 + 1.4 * Math.cos((i / 26) * turn), 2 + 1.4 * Math.sin((i / 26) * turn), 0.05], top], "civic", 2.6, { up: 1 });
  pen.box(1.2, 1.4, 0, 2.2, 2, 0.8, "watch");
}

/** @type {Draw} */
function folder(pen) {
  slab(pen);
  ["civic", "voice", "watch"].forEach((c, i) => {
    pen.box(-3 + i * 0.25, -2 + i * 1.5, 0, 5.6, 0.3, 3.8 - i * 0.7, c, { fl: 1.2 });
    pen.wire([[-2.4 + i * 0.25, -1.66 + i * 1.5, 3 - i * 0.7], [0.8 + i * 0.25, -1.66 + i * 1.5, 3 - i * 0.7]], "line", 3, { up: 1, plain: 1 });
  });
}

/** @type {Draw} */
function rack(pen, t) {
  slab(pen);
  for (let i = 0; i < 3; i++) {
    pen.box(-2.4, -2.4, i * 1.5, 4.8, 4.8, 1.2, "civic", { fl: 1.1 });
    pen.ball([1.8, 2.42, i * 1.5 + 0.6], 0.22, "watch", { up: 3, glow: 4 + Math.sin(t * 2 + i) });
    pen.wire([[-1.8, 2.42, i * 1.5 + 0.6], [0.6, 2.42, i * 1.5 + 0.6]], "line", 3, { up: 3, plain: 1, a: 0.6 });
  }
}

/** @type {Draw} */
function key(pen) {
  slab(pen);
  pen.wire(ringOf(1.4, 1.2, 26).map(([x, y, z]) => [x - 1.7, y, z]), "next", 9);
  pen.wire([[-0.3, 0, 1.2], [3.2, 0, 1.2]], "next", 9);
  pen.wire([[3, 0, 1.2], [3, 1.1, 1.2]], "next", 7);
  pen.wire([[2, 0, 1.2], [2, 0.8, 1.2]], "next", 7);
}

/** @type {Draw} */
function screen(pen) {
  slab(pen);
  pen.box(-3.4, -0.4, 0.9, 6.8, 0.4, 4.2, "slab", { fl: 1.3 });
  pen.face([[-3, 0.02, 4.8], [3, 0.02, 4.8], [3, 0.02, 1.2], [-3, 0.02, 1.2]], "voice", { n: [0, 1], up: 1, fl: 1.2, m: [0, 0.1, 0], hot: 0.4 });
  pen.box(-1.4, -1.1, 0, 2.8, 1.8, 0.25, "metal");
  pen.wire([[0, -0.2, 0.25], [0, -0.2, 1]], "metal", 7);
  /** @type {[string, number][]} */ ([["next", 1.6], ["watch", 2.6], ["civic", 1.2]]).forEach(([c, h], i) => pen.wire([[-1.8 + i * 1.6, 0.05, 1.4], [-1.8 + i * 1.6, 0.05, 1.4 + h]], c, 8, { up: 2, L: 1 }));
}

/** @type {Draw} */
function models(pen) {
  slab(pen);
  for (let i = 1; i < 6; i++) {
    pen.wire([[-4 + i * 1.33, -4, 0.02], [-4 + i * 1.33, 4, 0.02]], "grid", 1.4, { L: -1, a: 0.7, plain: 1 });
    pen.wire([[-4, -4 + i * 1.33, 0.02], [4, -4 + i * 1.33, 0.02]], "grid", 1.4, { L: -1, a: 0.7, plain: 1 });
  }
  pen.box(-3, -2.9, 0, 3.4, 2.4, 1.3, "print", { fl: 1.4 });
  pen.wire([[-2.6, -0.48, 0.65], [0, -0.48, 0.65]], "line", 3, { up: 2, plain: 1, a: 0.7 });
  for (let i = 0; i < 4; i++) pen.wire(Array.from({ length: 9 }, (_, q) => [1.6 + i * 0.6, 0.9 + 0.75 * Math.cos((q / 8) * Math.PI), 0.1 + 0.9 * Math.sin((q / 8) * Math.PI)]), "print", 4, { up: i * 0.4 });
  pen.box(-2.8, 1.3, 0, 1.1, 1.9, 1.9, "print", { fl: 1.2 });
  pen.wire([[-1.7, 2.2, 1.6], [-0.6, 2.2, 1.6], [-0.4, 2.2, 2.2]], "print", 6, { up: 1 });
}

/** @param {Pen} pen @param {number} x @param {number} y @param {string} c */
function bin(pen, x, y, c) {
  const [b, w, low, high] = [0.58, 0.76, 0.22, 2.15];
  const m = /** @type {Point} */ ([x, y, 0]);
  for (const side of [-1, 1]) pen.ball([x + side * 0.5, y - 0.62, 0.22], 0.24, "slab", { up: -0.4 });
  pen.face([[x - w, y + w, high], [x + w, y + w, high], [x + b, y + b, low], [x - b, y + b, low]], c, { n: [0, 1], m, up: 0.1, fl: 1.75 });
  pen.face([[x + w, y + w, high], [x + w, y - w, high], [x + b, y - b, low], [x + b, y + b, low]], c, { n: [1, 0], m, up: 0.1, fl: 1.75 });
  pen.box(x - w - 0.1, y - w - 0.12, high, 2 * w + 0.2, 2 * w + 0.24, 0.26, c, { up: 0.3, fl: 2.1 });
  pen.wire([[x - 0.5, y - w - 0.24, high + 0.1], [x + 0.5, y - w - 0.24, high + 0.1]], "metal", 3, { up: 0.2 });
  pen.wire([[x - 0.3, y + b + 0.12, 1.1], [x + 0.3, y + b + 0.12, 1.1]], "line", 2, { up: 0.6, plain: 1, a: 0.7 });
}

/** @type {Draw} */
function kerb(pen) {
  slab(pen);
  pen.face([[-4, 1.9, 0.01], [4, 1.9, 0.01], [4, 4, 0.01], [-4, 4, 0.01]], "#39425c", { L: -1, two: 1, bare: 1, nb: 1, fl: 1.2 });
  for (let i = 0; i < 5; i++) pen.wire([[-3.6 + i * 1.65, 3, 0.03], [-2.8 + i * 1.65, 3, 0.03]], "line", 2, { L: -1, plain: 1, a: 0.6 });
  pen.box(-4, 1.65, 0, 8, 0.28, 0.16, "wall", { L: -1, fl: 1.2 });
  pen.box(-4, -4, 0, 8, 1.7, 3.5, "wall", { win: 3, lit: 0.34 });
  pen.box(-4.2, -4.1, 3.5, 8.4, 2, 0.3, "roof", { up: 0.2 });
  pen.face([[-2.9, -2.26, 2.3], [-1.7, -2.26, 2.3], [-1.7, -2.26, 0], [-2.9, -2.26, 0]], "media", { n: [0, 1], m: [-2.3, -2.2, 0], up: 0.5, fl: 1.8 });
  pen.ball([-1.35, -2.1, 2.5], 0.13, "next", { glow: 9, up: 1 });
  pen.box(1.7, -2.3, 0, 2.3, 0.4, 0.75, "grass", { up: 0.4 });
  bin(pen, -0.5, 0.72, "#8B94A8");
  bin(pen, 1.8, 0.72, "watch");
  pen.wire([[-3.3, 1.1, 0], [-3.3, 1.1, 3.7]], "post", 4, { up: 2 });
  pen.ball([-3.3, 1.1, 3.7], 0.2, "next", { glow: 6, up: 2 });
}

/** @type {Draw} */
function van(pen) {
  slab(pen);
  pen.face([[-4, -0.6, 0.01], [4, -0.6, 0.01], [4, 2.6, 0.01], [-4, 2.6, 0.01]], "#39425c", { L: -1, two: 1, bare: 1, nb: 1, fl: 1.2 });
  for (let i = 0; i < 5; i++) pen.wire([[-3.7 + i * 1.65, 2.2, 0.03], [-2.9 + i * 1.65, 2.2, 0.03]], "line", 2, { L: -1, plain: 1, a: 0.6 });
  pen.box(-2.9, -0.3, 0.4, 3.5, 1.9, 2.5, "media", { fl: 1.3 });
  pen.box(0.6, -0.3, 0.4, 1.5, 1.9, 1.05, "wall", { fl: 1.3 });
  const m = /** @type {Point} */ ([1.35, 0.65, 0]);
  pen.face([[0.6, 1.6, 2.3], [1.2, 1.6, 2.3], [1.9, 1.6, 1.45], [0.6, 1.6, 1.45]], "voice", { n: [0, 1], m, up: 0.3, fl: 1.5 });
  pen.face([[1.2, 1.6, 2.3], [1.2, -0.3, 2.3], [1.9, -0.3, 1.45], [1.9, 1.6, 1.45]], "voice", { n: [1, 0], m, up: 0.3, fl: 1.9, hot: 0.3 });
  pen.face([[0.6, -0.3, 2.3], [1.2, -0.3, 2.3], [1.2, 1.6, 2.3], [0.6, 1.6, 2.3]], "wall", { m, up: 0.35, fl: 1.4 });
  pen.face([[-2.4, 1.63, 2.2], [-0.5, 1.63, 2.2], [-0.5, 1.63, 1.1], [-2.4, 1.63, 1.1]], "wall", { n: [0, 1], m: [-1.4, 1.7, 0], up: 0.6, fl: 1.6 });
  for (const x of [-2.1, 1.2]) pen.ball([x, 1.6, 0.42], 0.44, "slab", { up: 1 });
  pen.ball([2.1, 1.1, 0.95], 0.13, "#FFF0C4", { glow: 9, up: 1 });
  pen.box(1.4, -3.3, 0, 2, 1.7, 1.4, "print", { fl: 1.8 });
  pen.wire([[2.4, -3.3, 1.42], [2.4, -1.6, 1.42], [2.4, -1.6, 0]], "wall", 3, { up: 1, plain: 1 });
}

/** @type {Draw} */
function plug(pen) {
  slab(pen);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    const [x, y] = [-3.2 + j * 3.4, -3.3 + i * 2.3];
    pen.box(x, y, 0, 3, 2, 1.5, "civic", { fl: 0.9 });
    pen.box(x + 0.25, y + 0.25, 1.5, 2.5, 1.5, 0.12, ["next", "watch", "field", "media", "wall", "print"][i * 2 + j], { up: 1, fl: 1.4 });
    pen.wire([[x + 1.1, y + 2.03, 0.8], [x + 1.9, y + 2.03, 0.8]], "line", 3, { up: 2, plain: 1 });
  }
}

/** @type {Draw} */
function steps(pen, t) {
  slab(pen);
  for (let i = 0; i < 4; i++) pen.box(-3.4 + i * 1.75, -2.2, 0, 1.6, 3.6, 0.7 + i * 0.75, i === 3 ? "next" : "print", { fl: 1.2, up: i * 0.1 });
  pen.wire([[-3.4, 2.4, 0.1], [3.2, 2.4, 0.1]], "line", 3, { L: 1, plain: 1, a: 0.6 });
  pen.ball([2.65, -0.4, 3.7 + 0.15 * Math.sin(t * 1.6)], 0.6, "voice", { up: 3, glow: 3 });
}

/** @type {Draw} */
function rover(pen) {
  slab(pen);
  pen.box(-2.2, -1.7, 0.7, 4.4, 3.4, 0.7, "field", { fl: 1.3 });
  for (const [x, y] of [[-1.7, -2], [1.7, -2], [-1.7, 1.9], [1.7, 1.9]]) pen.wire(ringOf(0.75, 0, 18).map(([a, b]) => [x + a, y, 0.75 + b]), "metal", 6, { up: y > 0 ? 3 : -1 });
  pen.wire([[0, 0, 1.4], [0, 0, 3]], "post", 5, { up: 1 });
  pen.box(-0.7, -0.5, 3, 1.4, 1, 0.9, "voice", { up: 2, fl: 1.4 });
  pen.ball([0.75, 0, 3.45], 0.25, "next", { up: 4, glow: 5 });
}

/** @type {Draw} */
function glider(pen, t) {
  slab(pen);
  const bob = 0.12 * Math.sin(t * 1.4);
  const along = (/** @type {number} */ x) => 2.1 + bob + 0.22 * x;
  for (let i = 0; i < 6; i++) pen.ball([-3.4 + i * 0.5, 0, 0.3 + i * 0.22], 0.13, "next", { up: 1, glow: 2 });
  pen.wire([[-2.2, 0, along(-2.2)], [2.9, 0, along(2.9)]], "metal", 7, { up: 2 });
  pen.face([[1.5, 0, along(1.5)], [0.9, 3.5, along(0.9) + 0.15], [-0.3, 3.5, along(-0.3) + 0.15], [-0.4, 0, along(-0.4)]], "voice", { up: 2.4, fl: 1.5 });
  pen.face([[-0.4, 0, along(-0.4)], [-0.3, -3.5, along(-0.3) + 0.15], [0.9, -3.5, along(0.9) + 0.15], [1.5, 0, along(1.5)]], "voice", { up: 2.2, fl: 1.3 });
  pen.face([[-1.4, 0, along(-1.4)], [-2.2, 0, along(-2.2)], [-2.5, 0, along(-2.2) + 1.3], [-1.9, 0, along(-1.4) + 1.2]], "watch", { up: 2.6, fl: 1.4 });
  pen.ball([2.9, 0, along(2.9)], 0.26, "next", { up: 3, glow: 4 });
}

/** @type {Draw} */
function health(pen, t) {
  slab(pen);
  const beat = [[-3.6, 0], [-1.8, 0], [-1.1, 1.5], [-0.2, -1.2], [0.7, 2.4], [1.4, 0], [3.6, 0]];
  pen.box(-3.7, 0.2, 0, 7.4, 0.35, 4.6, "slab", { fl: 1.4 });
  pen.wire(beat.map(([x, z]) => [x * 0.95, 0.6, 2.1 + z * 0.75]), "watch", 6, { up: 3, glow: 3 });
  pen.ball([-3.2, 2.2, 0.5], 0.45, "watch", { up: 1, glow: 3 + Math.sin(t * 2) });
  pen.ball([-1.8, 2.2, 0.5], 0.45, "civic", { up: 1, glow: 2 });
}

/** @type {Draw} */
function updates(pen, t) {
  slab(pen);
  const lift = 0.25 * Math.sin(t * 1.2);
  pen.box(-3.2, -2.9, 0, 2.6, 2.6, 1.7, "field", { fl: 1.2 });
  pen.box(0.5, -2.9, 0, 2.6, 2.6, 1.7, "civic", { fl: 1.2 });
  pen.box(-1.3, 0.6, 1.1 + lift, 2.6, 2.6, 1.7, "next", { fl: 1.3, up: 2 });
  pen.wire([[0, 1.9, 0.1], [0, 1.9, 1 + lift]], "line", 4, { up: 1, plain: 1, a: 0.7 });
}

/** @type {Draw} */
function bars(pen) {
  slab(pen);
  [4.6, 3.3, 2.4, 1.2].forEach((high, i) => pen.box(-3.4 + i * 1.75, -1, 0, 1.4, 2, high, ["next", "watch", "field", "civic"][i], { fl: 1.3 }));
}

/** @type {Draw} */
function nunchuk(pen) {
  slab(pen);
  const half = [[-3.3, 0.7], [-2.6, 1.45], [-1.2, 1.75], [0.3, 1.5], [1.7, 1.05], [2.9, 0.95], [3.5, 0.45]];
  const rim = [...half.map(([x, y]) => [x, -y]), ...[...half].reverse()];
  const at = (/** @type {number} */ z, /** @type {number} */ by) => rim.map(([x, y]) => /** @type {Point} */ ([x * by, y * by, z]));
  const [low, top] = [at(0.1, 1), at(1.25, 0.9)];
  rim.forEach(([x, y], i) => {
    const next = (i + 1) % rim.length;
    const [across, along] = [rim[next][0] - x, rim[next][1] - y];
    const long = Math.hypot(across, along);
    pen.face([top[next], top[i], low[i], low[next]], "field", { n: [along / long, -across / long], m: [x, y, 0], up: 0.2, fl: 1.2 });
  });
  pen.face(top, "field", { up: 0.8, fl: 1.7 });
  pen.wire(ringOf(0.95, 1.3, 24).map(([x, y, z]) => [x - 1.5, y, z]), "voice", 4, { up: 1.4 });
  pen.wire([[-1.5, 0, 1.3], [-1.5, 0, 1.9]], "metal", 6, { up: 1.6 });
  pen.ball([-1.5, 0, 2.1], 0.6, "metal", { up: 2 });
  pen.wire([[0.5, 0, 1.3], [2.4, 0, 1.3]], "line", 2.6, { up: 1.2, plain: 1, a: 0.5 });
  pen.ball([-3.15, 0, 1.15], 0.34, "next", { up: 2, glow: 4 });
}

/** @type {Record<string, Draw>} */
export const drawings = {
  ...thumbs, nunchuk, network, pads, shapes, folder, rack, key, screen, models, kerb, van, plug, steps, rover, glider, health, updates, bars,
  home: outside({ cloud: 0 }),
  rain: outside({ cloud: 1, wet: 1 }),
  cloud: outside({ cloud: 1 }),
  sun: outside({ cloud: 0, sun: true }),
  server: city(0),
  serverbad: city(1),
  lampon: (pen, t) => bedroom(pen, t, { lamp: 1, big: 0 }),
  benchlight: (pen, t) => bedroom(pen, t, { lamp: 1, big: 0 }),
  lampoff: (pen, t) => bedroom(pen, t, { lamp: 0, big: 0 }),
};

/** @type {Map<string, { left: number, right: number, top: number, foot: number }>} */
const sizes = new Map();
/** @type {Pen | null} */
let shared = null;

/**
 * @param {CanvasRenderingContext2D} context
 * @param {(wide: number, tall: number) => HTMLCanvasElement} makeCanvas
 * @returns {Pen}
 */
export function penOn(context, makeCanvas) {
  shared ??= new Pen(context, makeCanvas);
  shared.k = context;
  shared.grains = 0;
  return shared;
}

/**
 * @param {Pen} pen
 * @param {string} id
 */
function sizeOf(pen, id) {
  const known = sizes.get(id);
  if (known !== undefined) return known;
  pen.camera(0.74, 0.62, 40, 0, 0);
  pen.begin();
  drawings[id](pen, 3);
  const size = { left: 1e9, right: -1e9, top: 1e9, foot: -1e9 };
  /** @param {number} x @param {number} y @param {number} r */
  const see = (x, y, r) => {
    size.left = Math.min(size.left, (x - r) / 40);
    size.right = Math.max(size.right, (x + r) / 40);
    size.top = Math.min(size.top, (y - r) / 40);
    size.foot = Math.max(size.foot, (y + r) / 40);
  };
  for (const one of pen.shapes) {
    if ((one.a ?? 1) < 0.15) continue;
    for (const point of one.f ?? one.l ?? []) see(pen.project(point)[0], pen.project(point)[1], 0);
    if (one.b) see(pen.project(one.b)[0], pen.project(one.b)[1], (one.r ?? 0) * 40);
  }
  sizes.set(id, size);
  return size;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {string} id
 * @param {{ t: number, wide: number, tall: number, sharp?: number, box?: { left: number, top: number, wide: number, tall: number }, sway?: number }} at
 * @returns {boolean}
 */
export function drawPicture(canvas, id, { t, wide, tall, sharp = 1, box = { left: 4, top: 4, wide: wide - 8, tall: tall - 8 }, sway = 0 }) {
  const draw = drawings[id];
  const context = canvas.getContext("2d");
  if (draw === undefined || context === null || box.wide <= 0 || box.tall <= 0) return false;
  const [w, h] = [Math.round(wide * sharp), Math.round(tall * sharp)];
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
  const pen = penOn(context, (a, b) => Object.assign(document.createElement("canvas"), { width: a, height: b }));
  const { left, right, top, foot } = sizeOf(pen, id);
  const size = Math.min(Math.min(box.wide, box.tall * 1.18) / (right - left), box.tall / (foot - top));
  const fine = Math.max(0.3, Math.min(0.9, size / 21));
  context.setTransform(sharp * fine, 0, 0, sharp * fine, 0, 0);
  context.clearRect(0, 0, wide / fine, tall / fine);
  pen.camera(0.74 + sway, 0.62, size / fine, (box.left + box.wide / 2 - ((left + right) / 2) * size) / fine, (box.top + box.tall - foot * size) / fine);
  pen.begin();
  draw(pen, t);
  pen.end(1);
  return true;
}
