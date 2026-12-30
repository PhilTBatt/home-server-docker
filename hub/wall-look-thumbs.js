// @ts-check
import { Pen } from "./wall-look-pen.js";
import { bedroom, city, outside, trainStop } from "./wall-look-things.js";

/** @typedef {import("./wall-look-pen.js").Point} Point */

export const thumbEveryMs = 50;
export const thumbSize = 12.4;
const turn = Math.PI * 2;
/** @param {Pen} pen @param {string} [tone] @param {number} [w] @param {number} [d] */
const slab = (pen, tone = "slab", w = 8, d = 8) => pen.box(-w / 2, -d / 2, -0.4, w, d, 0.4, tone, { L: -2 });
/** @param {number} r @param {number} z @param {number} [count] @param {number} [from] @param {number} [share] @returns {Point[]} */
const ringOf = (r, z, count = 28, from = 0, share = 1) => Array.from({ length: count + 1 }, (_, i) => [r * Math.cos(from + (i / count) * turn * share), r * Math.sin(from + (i / count) * turn * share), z]);

/** @param {number} x @param {number} y */
const land = (x, y) => 0.55 + 0.7 * Math.sin(x * 0.75 + 1.1) * Math.cos(y * 0.7) + 0.35 * Math.sin(y * 1.1 + x * 0.4);
/** @param {Pen} pen @param {number} t */
function daymap(pen, t) {
  slab(pen, "slab");
  const n = 6, at = (/** @type {number} */ i) => -4 + (i * 8) / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const q = /** @type {Point[]} */ ([[at(i), at(j)], [at(i + 1), at(j)], [at(i + 1), at(j + 1)], [at(i), at(j + 1)]].map(([x, y]) => [x, y, Math.max(0.05, land(x, y))]));
    pen.face(q, q[0][2] > 0.9 ? "civic" : "field", { two: 1, L: -1, fl: 0.8, ed: 0.35, up: 0.2 });
  }
  const way = Array.from({ length: 26 }, (_, i) => {
    const x = -3.3 + i * 0.264, y = 2.2 - 0.17 * i + 0.8 * Math.sin(i * 0.36);
    return [x, y, Math.max(0.05, land(x, y)) + 0.18];
  });
  pen.wire(way, "watch", 5, { L: 1, up: 1 });
  for (const [i, c] of /** @type {[number, string][]} */ ([[0, "line"], [12, "civic"], [25, "next"]])) {
    pen.wire([way[i], [way[i][0], way[i][1], way[i][2] + 1.5]], c, 3, { L: 1, up: 1 });
    pen.ball([way[i][0], way[i][1], way[i][2] + 1.7], 0.34, c, { L: 2, up: 2, glow: i === 25 ? 4 : 0 });
  }
  pen.ball(way[Math.floor((t * 4) % 26)], 0.2, "line", { L: 2, up: 2, glow: 5 });
}

/** @param {Pen} pen @param {number} t */
function calendar(pen, t) {
  slab(pen);
  /** @type {Record<number, string>} */
  const days = { 1: "next", 5: "civic", 7: "watch", 9: "next", 13: "field" };
  for (let x = 0; x < 5; x++) for (let y = 0; y < 3; y++) {
    const tone = days[x * 3 + y];
    const now = x * 3 + y === 7;
    pen.box(-3.7 + x * 1.5, -3 + y * 2.1, 0, 1.25, 1.75, tone === undefined ? 0.22 : now ? 2.1 + 0.15 * Math.sin(t * 1.4) : 1.2, tone ?? "slab");
  }
}

/** @param {Pen} pen @param {number} t */
function sky(pen, t) {
  slab(pen, "civic");
  for (let i = 0; i < 16; i++) pen.ball([(pen.u[i * 7 + 2] - 0.5) * 8, (pen.v[i * 7 + 2] - 0.5) * 7, 2.6 + 3.6 * pen.w[i * 7 + 2]], 0.09 + 0.05 * Math.sin(t * 1.5 + i), "line", { L: 1, glow: 3 });
  pen.ball([0.6, -0.6, 4.6], 1.25, "wall", { L: 2, up: 2, glow: 1.6 });
  for (const [x, y] of [[-2.6, 0.9], [-0.6, 2.9], [-2.6, 2.9]]) pen.wire([[-1.6, 1.9, 1.5], [x, y, 0]], "metal", 3);
  for (let i = 0; i < 5; i++) pen.box(-2.1 + i * 0.42, 1.9 - i * 0.42, 1.3 + i * 0.36, 0.72 + i * 0.05, 0.72 + i * 0.05, 0.6, i === 4 ? "next" : "metal", { up: 1 + i * 0.6, fl: 1.4 });
}

/** @param {Pen} pen @param {number} t */
function departures(pen, t) {
  slab(pen, "slab", 8, 5);
  for (const x of [-3, 3]) pen.wire([[x, 0, 0], [x, 0, 1.6]], "post", 5);
  pen.box(-3.7, -0.3, 1.5, 7.4, 0.6, 4, "slab", { fl: 1.4 });
  /** @type {[string, number][]} */ ([["watch", 5.2], ["next", 4.2], ["line", 4.8], ["line", 3.6]]).forEach(([tone, long], i) => {
    const z = 4.95 - i * 0.88, flick = i === Math.floor(t * 0.7) % 4 ? 0.55 + 0.45 * Math.abs(Math.sin(t * 5)) : 1;
    pen.wire([[-3.2, 0.32, z], [-2.2, 0.32, z]], "next", 5, { L: 1, up: 1, plain: 1, a: flick });
    pen.wire([[-1.6, 0.32, z], [-1.6 + long * 0.88, 0.32, z]], tone, 5, { L: 1, up: 1, plain: 1, a: 0.85 * flick });
  });
}

/** @param {Pen} pen @param {number} t */
function inbox(pen, t) {
  slab(pen);
  pen.box(-3, -2.4, 0, 6, 4.8, 0.3, "slab");
  for (const [x, y, w, d] of [[-3, -2.4, 6, 0.25], [-3, -2.4, 0.25, 4.8], [2.75, -2.4, 0.25, 4.8]]) pen.box(x, y, 0.3, w, d, 1.1, "slab", { up: x > 0 ? 3 : -3 });
  ["field", "watch", "next"].forEach((tone, i) => {
    const z = 0.6 + i * 0.75 + (i === 2 ? 0.35 + 0.2 * Math.sin(t * 1.6) : 0);
    const x = i * 0.18 - 0.1;
    pen.box(x - 2.1, -1.5, z, 4.2, 3, 0.18, "wall", { up: i * 0.4 });
    pen.wire([[x - 2.1, -1.5, z + 0.2], [x, 0.35, z + 0.2], [x + 2.1, -1.5, z + 0.2]], tone, 4, { up: i * 0.4 + 0.3, plain: 1 });
  });
  pen.ball([2.3, 1.7, 3], 0.42, "bad", { L: 3, up: 3, glow: 3 + Math.sin(t * 2) });
}

/** @param {Pen} pen @param {number} t */
function music(pen, t) {
  slab(pen, "slab");
  pen.face(ringOf(3.5, 0.45, 40).slice(0, 40), "slab", { two: 1, fl: 1.5 });
  for (const r of [3.5, 2.8, 2.1]) pen.wire(ringOf(r, 0.5, 40), "media", r > 3 ? 4 : 2, { up: 0.5, plain: 1, a: r > 3 ? 1 : 0.6 });
  pen.face(ringOf(1.2, 0.55, 24).slice(0, 24), "roof", { two: 1, up: 1, fl: 2 });
  pen.wire([[0, 0, 0.6], [1.1 * Math.cos(t * 1.6), 1.1 * Math.sin(t * 1.6), 0.6]], "line", 4, { up: 1.4 });
  pen.ball([3.4, -3.4, 0.5], 0.45, "metal", { up: 1 });
  pen.wire([[3.4, -3.4, 1], [3.1, 0.2, 1], [2.2, 1.3, 0.8]], "metal", 5, { L: 1, up: 2 });
}

/** @param {Pen} pen @param {number} t */
function library(pen, t) {
  slab(pen, "slab", 8, 5.6);
  ["media", "voice", "bad", "civic", "watch", "next"].forEach((c, i) => pen.box(-3.5 + i * 1.2, -1.6, i === 2 ? 0.45 + 0.2 * Math.sin(t * 1.3) : 0, 0.75, 3.2, 3.5 - (i % 3) * 0.55, c));
}

/** @param {Pen} pen @param {number} t */
function games(pen, t) {
  pen.box(-3.4, -1.7, 0, 6.8, 3.4, 0.95, "civic");
  for (const x of [-2.7, 2.7]) pen.box(x - 0.95, -0.1, 0, 1.9, 2.9, 0.95, "civic", { up: 0.2 });
  for (const [x, y, s] of [[-1.35, 0.55, 1], [1.35, 0.55, -1]]) pen.ball([x + 0.16 * Math.sin(t * 1.7 * s), y + 0.16 * Math.cos(t * 1.4), 1.25], 0.5, "slab", { L: 1, up: 1 });
  pen.wire([[-2.9, -0.7, 1], [-1.7, -0.7, 1]], "line", 6, { up: 1 });
  pen.wire([[-2.3, -1.3, 1], [-2.3, -0.1, 1]], "line", 6, { up: 1 });
  /** @type {[string, number, number][]} */ ([["next", 0, -1], ["watch", 0, 1], ["bad", 1, 0], ["field", -1, 0]]).forEach(([c, x, y], i) => pen.ball([2.3 + x * 0.55, -0.7 + y * 0.55, 1.05], 0.25, c, { L: 1, up: 1, glow: i === Math.floor(t * 1.2) % 4 ? 5 : 0 }));
}

/** @param {Pen} pen @param {number} t */
function maze(pen, t) {
  slab(pen, "slab", 8, 7);
  for (const [x, y, w, d] of [[-4, -3.5, 8, 0.4], [-4, 3.1, 8, 0.4], [-4, -3.5, 0.4, 7], [3.6, -3.5, 0.4, 7], [-1.9, -3.5, 0.4, 4.6], [-1.9, 0.9, 3.4, 0.4], [1.3, -1.6, 0.4, 2.9]]) pen.box(x, y, 0, w, d, 1, "pink");
  pen.face(ringOf(0.65, 0.03, 20).slice(0, 20).map(([x, y, z]) => [x + 0.2, y - 0.6, z]), "watch", { two: 1, L: -1, fl: 1.6 });
  const way = [[-2.9, -2.5], [-2.9, 2.1], [2.7, 2.1], [2.7, -2.5], [0.2, -2.5], [0.2, -0.6]];
  const far = Math.min(way.length - 1.001, (t * 0.55) % (way.length + 0.6)), i = Math.floor(far), g = far - i;
  pen.ball([way[i][0] + (way[i + 1][0] - way[i][0]) * g, way[i][1] + (way[i + 1][1] - way[i][1]) * g, 0.55], 0.55, "next", { up: 1, glow: 2.4 });
}

/** @param {Pen} pen @param {number} t */
function bench(pen, t) {
  pen.box(-3.9, -2.5, -0.35, 7.8, 5, 0.6, "wall", { L: -1 });
  for (let i = 0; i < 11; i++) for (const y of [-1.9, -1.45, 1.45, 1.9]) pen.wire([[-3.4 + i * 0.68, y, 0.27], [-3.25 + i * 0.68, y, 0.27]], "slab", 3, { L: -1, up: 1, plain: 1 });
  pen.box(-1.7, -0.75, 0.25, 3, 1.5, 0.5, "board", { up: 1 });
  pen.box(-0.7, -0.4, 0.75, 0.9, 0.8, 0.22, "slab", { up: 2 });
  pen.wire([[1.3, -0.4, 0.6], [1.9, -1, 1.8], [2.7, -1.7, 0.4]], "bad", 4, { L: 1, up: 2 });
  pen.wire([[-1.7, 0.4, 0.6], [-2.3, 1, 1.7], [-3, 1.7, 0.4]], "field", 4, { L: 1, up: 2 });
  pen.wire([[2.5, 1.5, 0.3], [2.5, 1.5, 1.2]], "metal", 3, { L: 1, up: 2 });
  pen.ball([2.5, 1.5, 1.5], 0.42, "watch", { L: 1, up: 3, glow: 3 + 2.5 * Math.sin(t * 2.4) });
}

/** @param {Pen} pen @param {number} t */
function robots(pen, t) {
  slab(pen, "slab");
  const hop = 0.12 * Math.abs(Math.sin(t * 2.2));
  for (const [x, y, q] of [[-1.5, -1.6, 0], [1.5, -1.6, 1], [-1.5, 1.6, 1], [1.5, 1.6, 0]]) {
    const step = 0.45 * Math.sin(t * 2.2 + q * Math.PI);
    pen.wire([[x, y * 0.6, 1.8 + hop], [x * 1.25 + step * 0.5, y * 1.35, 1.2], [x * 1.25 + step, y * 1.35, 0]], "voice", 6, { up: 1 });
  }
  pen.box(-1.9, -1.1, 1.5 + hop, 3.8, 2.2, 1, "field", { up: 2 });
  pen.box(1.2, -0.75, 2.5 + hop, 1.3, 1.5, 1.05, "voice", { up: 3 });
  for (const y of [-0.35, 0.35]) pen.ball([2.55, y, 3.05 + hop], 0.17, "next", { L: 1, up: 4, glow: 5 });
}

/** @param {Pen} pen @param {number} t */
function drive(pen, t) {
  slab(pen, "slab");
  const roll = 0.18 * Math.sin(t * 1.6);
  for (const y of [-1.75, 1.75]) {
    pen.face(ringOf(1, 0, 20).slice(0, 20).map(([a, b]) => [a - 0.9 + roll, y, 1 + b]), "metal", { two: 1, up: 2, fl: 1.3 });
    pen.wire([[-0.9 + roll, y * 1.02, 1], [-0.9 + roll + 0.8 * Math.cos(t * 1.6), y * 1.02, 1 + 0.8 * Math.sin(t * 1.6)]], "line", 4, { L: 1, up: 3 });
  }
  pen.box(-2.3 + roll, -1.5, 0.7, 4.2, 3, 1.3, "media", { up: 1 });
  pen.box(0.9 + roll, -1.5, 2, 0.35, 3, 1.9, "slab", { up: 3, fl: 1.4 });
  pen.ball([1.3 + roll, 1, 3.4], 0.24, "next", { L: 1, up: 4, glow: 5 });
  for (let i = 0; i < 3; i++) {
    const far = 1.5 + (i + ((t * 0.7) % 1)) * 0.75;
    pen.wire([[1.3 + roll + far, 1 - far * 0.45, 3.1 - far * 0.35], [1.3 + roll + far, 1 + far * 0.35, 3.1 - far * 0.35]], "next", 4, { L: 1, up: 2, a: 0.9 - i * 0.25, plain: 1 });
  }
}

/** @param {Pen} pen @param {number} t */
function security(pen, t) {
  slab(pen, "slab");
  pen.box(-2.1, -1.5, 0, 4.2, 3, 3, "next", { fl: 1.1 });
  const loop = Array.from({ length: 17 }, (_, i) => [-1.3 * Math.cos((i / 16) * Math.PI), 0, 4 + 1.2 * Math.sin((i / 16) * Math.PI)]);
  pen.wire([[-1.3, 0, 3], ...loop, [1.3, 0, 3]], "metal", 8, { up: 2 });
  pen.ball([0, 1.52, 1.8], 0.36, "slab", { L: 1, up: 3 });
  pen.wire([[0, 1.54, 1.7], [0, 1.54, 0.9]], "slab", 7, { L: 1, up: 3 });
  const r = 3.2 + 0.7 * ((t * 0.35) % 1);
  pen.wire(ringOf(r, 0.04, 30), "watch", 3, { L: -1, plain: 1, a: 1 - ((t * 0.35) % 1) });
}

/** @param {Pen} pen @param {number} t */
function how(pen, t) {
  slab(pen, "slab", 8, 5);
  const spots = /** @type {[number, number, string][]} */ ([[-2.9, 0.9, "voice"], [-0.9, -0.9, "civic"], [1.1, 0.9, "next"], [3, -0.9, "watch"]]);
  spots.forEach(([x, y, c], i) => {
    if (i > 0) pen.wire([[spots[i - 1][0], spots[i - 1][1], 0.7], [x, y, 0.7]], "post", 4, { L: -1 });
    pen.box(x - 0.75, y - 0.75, 0, 1.5, 1.5, 1.4 + (i === Math.floor(t * 0.9) % 4 ? 0.7 : 0), c);
  });
  const k = ((t * 0.9) % 4) / 4 * 3, i = Math.min(2, Math.floor(k)), g = k - i;
  pen.ball([spots[i][0] + (spots[i + 1][0] - spots[i][0]) * g, spots[i][1] + (spots[i + 1][1] - spots[i][1]) * g, 2.8], 0.28, "line", { L: 3, up: 3, glow: 6 });
}

/** @param {Pen} pen @param {number} t */
function settings(pen, t) {
  slab(pen, "slab", 7.6, 6);
  /** @type {[string, number][]} */ ([["watch", 0.8], ["next", 0.35 + 0.2 * Math.sin(t * 0.9)], ["voice", 0.6], ["civic", 0.15]]).forEach(([c, share], i) => {
    const y = -2.1 + i * 1.4;
    pen.box(-3, y - 0.14, 0, 6, 0.28, 0.1, "slab", { L: -1, fl: 1.6 });
    pen.box(-3, y - 0.14, 0, 6 * share, 0.28, 0.14, c, { L: -1, up: 0.4, fl: 2 });
    pen.box(-3.35 + 6 * share, y - 0.45, 0.05, 0.7, 0.9, 0.8, c, { up: 1 });
  });
}

/** @param {Pen} pen @param {number} t */
function printer(pen, t) {
  const made = 22;
  slab(pen);
  pen.box(-3, -3, 0, 6, 6, 0.55, "metal", { fl: 0.6 });
  for (let i = 0; i < 34; i++) {
    const wide = 1.72 + 0.5 * Math.sin((i / 34) * 3.5 + 0.35);
    const ring = ringOf(wide, 0.66 + i * 0.128, 24).slice(0, 24);
    if (i < made) pen.face(ring, "print", { two: 1, m: [0, 0, 0], up: 0.5 + i * 0.05, sh: 0.62 + (i / 34) * 0.55, fl: 0.85, ed: 0.7 });
    else if (i % 3 === 0) pen.wire([...ring, ring[0]], "slab", 1.3, { L: 1, a: 0.24, plain: 1 });
  }
  for (const x of [-3.35, 3]) pen.box(x, -3.2, 0, 0.35, 0.35, 5.7, "metal", { up: -3 });
  pen.box(-3.35, -3.2, 5.7, 6.7, 0.35, 0.4, "metal", { up: -3 });
  const at = ringOf(2, 0.66 + made * 0.128, 36)[Math.floor((t * 9) % 36)];
  pen.wire([[at[0], -3, at[2] + 1.6], [at[0], at[1], at[2] + 1.6]], "metal", 3, { L: 1, up: 2, a: 0.5 });
  pen.box(at[0] - 0.42, at[1] - 0.42, at[2] + 0.42, 0.84, 0.84, 1.1, "next", { L: 2 });
  pen.ball([at[0], at[1], at[2] + 0.05], 0.1, "#FFF0D2", { L: 2, glow: 9 });
}

/** @param {Pen} pen */
function dealwatch(pen) {
  slab(pen);
  [5, 4.8, 4.3, 4.3, 3.2, 2.5, 1.8].forEach((tall, i) => pen.box(-3.7 + i * 1.08, -1, 0, 0.86, 2, tall, i === 6 ? "watch" : i > 4 ? "civic" : "slab", { fl: i === 6 ? 1.9 : 1.2 }));
  pen.wire([[-4, 1.35, 2.27], [4, 1.35, 2.27]], "next", 2.6, { L: 1 });
}

/** @param {Pen} pen @param {number} t */
function ask(pen, t) {
  slab(pen, "voice");
  for (const [r, s] of [[3.3, 0.4], [2.4, -0.6]]) pen.wire(ringOf(r, 0.05, 34, t * s, 0.86), "voice", 3, { L: -1 });
  pen.ball([0, 0, 2.8 + 0.2 * Math.sin(t * 1.4)], 1.6, "voice", { glow: 2.4, up: 3 });
}

/** @type {Record<string, (pen: Pen, t: number) => void>} */
export const thumbs = {
  daymap, calendar, sky, departures, inbox, music, library, games, maze, bench, robots, drive, security, how, settings, printer, dealwatch, ask,
  weather: outside({ cloud: 0.6, sun: true }),
  train: trainStop,
  myroom: (pen, t) => bedroom(pen, t, { lamp: 0.4, big: 0 }),
  server: city(1),
};
/** @type {Record<string, [number, number, number]>} */
const fit = { daymap: [0.883, 0.01, 1.05], calendar: [0.883, 0.01, 1.05], sky: [0.715, 0.01, 1.66], departures: [0.873, 0.01, 1.65], inbox: [0.883, 0.01, 1.05], music: [0.883, 0.01, 1.05], library: [0.984, 0.01, 1.2], games: [1.205, 0.57, 1.06], maze: [0.93, 0.01, 1.05], bench: [1.09, 0.01, 1.09], robots: [0.883, 0.01, 1.05], drive: [0.95, 0.01, 1.05], security: [0.883, 0.01, 1.05], how: [1.072, 0.01, 1.06], settings: [1.028, 0.01, 1.06], weather: [0.713, 0.01, 1.61], train: [0.883, 0.01, 0.98], myroom: [0.726, 0.02, 1.56], dealwatch: [0.812, 0.01, 1.24], printer: [0.695, 0.01, 1.68], server: [0.678, 0.01, 1.74], ask: [0.883, 0.01, 0.98] };

/** @type {Pen | null} */
let pen = null;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {string} id
 * @param {{ t: number, wide: number, tall: number, sharp?: number, size?: number, makeCanvas: (wide: number, tall: number) => HTMLCanvasElement }} at
 * @returns {boolean}
 */
export function drawThumb(canvas, id, { t, wide, tall, sharp = 1, size = thumbSize, makeCanvas }) {
  const draw = thumbs[id];
  const context = canvas.getContext("2d");
  if (draw === undefined || context === null) return false;
  const [w, h] = [Math.round(wide * sharp), Math.round(tall * sharp)];
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
  pen ??= new Pen(context, makeCanvas);
  pen.k = context;
  pen.grains = 0;
  const [swell, aside, down] = fit[id] ?? [1, 0, 0];
  const scale = size * swell;
  const fine = Math.max(0.3, Math.min(1, scale / 22));
  context.setTransform(sharp * fine, 0, 0, sharp * fine, 0, 0);
  context.clearRect(0, 0, wide / fine, tall / fine);
  pen.camera(0.74 + 0.05 * Math.sin(t * 0.3), 0.62, scale / fine, (wide / 2 + aside * size) / fine, (tall / 2 + down * size) / fine);
  pen.begin();
  draw(pen, t);
  pen.end(1);
  return true;
}
