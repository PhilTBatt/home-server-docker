// @ts-check
import { ease } from "./wall-look-pen.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").Point} Point */

/** @param {Pen} pen @param {number} t */
export function pitch(pen, t) {
  pen.box(-6, -3.5, -0.5, 12, 7, 0.5, "grass", { L: -2, fl: 1.2 });
  const z = 0.03;
  const o = { L: -1 };
  pen.wire([[-5.6, -3.1, z], [5.6, -3.1, z], [5.6, 3.1, z], [-5.6, 3.1, z], [-5.6, -3.1, z]], "line", 2.6, o);
  pen.wire([[0, -3.1, z], [0, 3.1, z]], "line", 2.6, o);
  pen.wire(Array.from({ length: 25 }, (_, i) => [1.1 * Math.cos(i * 0.2618), 1.1 * Math.sin(i * 0.2618), z]), "line", 2.6, o);
  for (const x of [-5.6, 5.6]) pen.wire([[x, -1, 0], [x, -1, 1.2], [x, 1, 1.2], [x, 1, 0]], "line", 4);
  for (let i = 0; i < 10; i++) {
    const x = (pen.u[i * 7 + 3] - 0.5) * 9.4 + 0.5 * Math.sin(t * 0.7 + i * 2);
    const y = (pen.v[i * 7 + 3] - 0.5) * 5 + 0.4 * Math.cos(t * 0.6 + i * 3);
    pen.box(x - 0.17, y - 0.17, 0, 0.34, 0.34, 0.85, i % 2 ? "bad" : "jarvis");
  }
  pen.ball([1.4 * Math.sin(t * 0.5), 1.8 * Math.sin(t * 0.8), 0.2], 0.17, "line");
  for (const [x, y] of [[-6, -3.5], [6, -3.5], [-6, 3.5], [6, 3.5]]) {
    pen.wire([[x, y, 0], [x, y, 4]], "post", 4);
    pen.ball([x, y, 4], 0.2, "next", { glow: 7 });
  }
}

/**
 * @param {{ cloud?: number, wet?: number, snow?: boolean, frost?: boolean, night?: boolean, sun?: boolean }} [weather]
 * @returns {(pen: Pen, t: number) => void}
 */
export function outside(weather = {}) {
  const cloud = weather.cloud ?? 1;
  const wet = weather.wet ?? 0;
  return (pen, t) => {
    pen.box(-4, -4, -0.5, 8, 8, 0.5, weather.frost ? "cloud" : "field", { L: -2 });
    pen.box(-1.8, -1.6, 0, 3.2, 3.2, 2.2, "wall", { win: 3 });
    const a = [-2.2, -2, 2.2], b = [1.8, -2, 2.2], c = [1.8, 2, 2.2], d = [-2.2, 2, 2.2], top = [-0.2, 0, 4.2];
    for (const [f, sh] of /** @type {[Point[], number][]} */ ([[[top, a, b], 0.6], [[top, b, c], 0.72], [[top, c, d], 1], [[top, d, a], 0.85]])) pen.face(f, "roof", { sh, L: 1, m: [-0.2, 0, 0] });
    for (const [x, y, r] of [[3, -2.6, 0.7], [2.9, 2.7, 0.85], [-3, 3, 0.6]]) {
      pen.wire([[x, y, 0], [x, y, 1]], "post", 4);
      pen.ball([x, y, 1.3], r, weather.frost ? "cloud" : "grass");
    }
    const u = 0.3 * Math.sin(t * 0.4);
    if (weather.sun && cloud < 1) pen.ball([-0.4 + u * 0.3, 0, 7.4], 1.15, "next", { L: 2, up: 0, glow: 3 });
    if (cloud > 0) {
      const puffs = [[-1.7, 6.9, 0.9], [-0.5, 7.5, 1.25], [1, 7.2, 1.05], [2.1, 6.8, 0.7]];
      const seen = cloud >= 1 ? puffs : puffs.slice(1, 3);
      const over = weather.sun && cloud < 1 ? 1.3 : 0;
      for (const [x, z, r] of seen) pen.ball([x + u + over, 0, z - over * 0.5], r * (cloud < 1 ? 0.75 : 1), "cloud", { L: 2, up: r + 1 });
    }
    if (wet > 0) {
      const drops = Math.round(14 * wet);
      for (let i = 0; i < drops; i++) {
        const x = -3 + 6 * pen.u[i * 11 + 5];
        const y = -2 + 4 * pen.v[i * 11 + 5];
        const fall = (pen.w[i * 11 + 5] + t * (weather.snow ? 0.12 : 0.9)) % 1;
        const z = 6.2 * (1 - fall);
        if (weather.snow) pen.ball([x + 0.3 * Math.sin(t + i), y, z], 0.09, "line", { L: 3 });
        else pen.wire([[x, y, z], [x, y, Math.max(0, z - 0.7)]], "field", 2.4, { L: 3, a: 0.85, plain: 1 });
      }
    }
  };
}

/** @param {Pen} pen @param {number} t */
export function trainStop(pen, t) {
  pen.box(-4, -4, -0.5, 8, 8, 0.5, "stone", { L: -2 });
  for (let i = 0; i < 12; i++) pen.wire([[-3.8 + i * 0.69, -0.9, 0.02], [-3.8 + i * 0.69, 0.9, 0.02]], "post", 2, { L: -1 });
  for (const y of [-0.6, 0.6]) pen.wire([[-4, y, 0.06], [4, y, 0.06]], "line", 2.6, { L: -1 });
  const x = -3.5 + 0.7 * Math.sin(t * 0.5) + 0.4;
  pen.box(x, -0.75, 0.25, 3, 1.5, 1.9, "train", { win: 5 });
  pen.box(x + 3.15, -0.75, 0.25, 3, 1.5, 1.9, "train", { win: 6 });
  pen.box(-3.8, 1.9, 0, 7.6, 1.5, 0.55, "wall");
  pen.wire([[-2.8, 3, 0.5], [-2.8, 3, 3]], "post", 4);
  pen.ball([-2.8, 3, 3], 0.22, "next", { glow: 6 });
}

/** @type {[number, number, number, number, string][]} */
const blocks = [[-3.5, -3.5, 2, 6.2, "voice"], [-0.8, -3.4, 1.6, 4.2, "voice"], [1.8, -3.4, 1.7, 2.4, "media"], [-3.4, -0.8, 1.7, 3.2, "civic"], [-0.8, -0.9, 1.8, 2.1, "media"], [1.9, -0.8, 1.6, 1.8, "watch"], [-3.3, 1.8, 1.4, 1.5, "watch"], [-0.7, 1.8, 1.5, 1.1, "civic"]];
const downOrder = [2, 5, 4, 7, 6, 3, 1, 0];

/** @param {number | null} down @returns {(pen: Pen, t: number) => void} */
export function city(down) {
  const red = new Set(downOrder.slice(0, Math.max(0, Math.min(blocks.length, down ?? 0))));
  return (pen, t) => {
    pen.box(-4, -4, -0.5, 8, 8, 0.5, "slab", { L: -2 });
    blocks.forEach(([x, y, w, h, c], i) => {
      const bad = red.has(i);
      pen.box(x, y, 0, w, w, h, down === null ? "slab" : bad ? "bad" : c, { win: down === null || bad ? 0 : i + 1, hot: bad ? 0.5 + 0.5 * Math.sin(t * 3) : 0 });
    });
  };
}

/** @param {number} [x] @param {number} [y] @param {number} [z] @returns {[number, number, number, number, number, number]} */
export function downBlock(x = 1.8, y = -3.4, z = 0) {
  return [x, y, z, 1.7, 1.7, 2.4];
}

/** @param {string} [c] @returns {(pen: Pen) => void} */
export function plate(c = "slab") {
  return (pen) => {
    pen.box(-4, -4, -0.5, 8, 8, 0.5, c, { L: -2 });
    for (let i = 1; i < 8; i++) {
      pen.wire([[-4 + i, -4, 0.02], [-4 + i, 4, 0.02]], "grid", 1, { L: -1, a: 0.6 });
      pen.wire([[-4, -4 + i, 0.02], [4, -4 + i, 0.02]], "grid", 1, { L: -1, a: 0.6 });
    }
  };
}

/** @param {Pen} pen @param {number} x @param {number} y @param {number} r @param {number} a */
export function fullMoon(pen, x, y, r, a) {
  if (a <= 0.01) return;
  const k = pen.k;
  pen.lamp(x, y, r * 2.4, "#CFC6FF", 0.5 * a);
  const g = k.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  g.addColorStop(0, "#FFFFFF");
  g.addColorStop(1, "#B9B4DA");
  k.globalAlpha = Math.min(1, a);
  k.fillStyle = g;
  k.beginPath();
  k.arc(x, y, r, 0, 7);
  k.fill();
  k.globalAlpha = 1;
}

/** @param {Pen} pen @param {number} t @param {number} a @param {number} [spin] */
export function nothingThere(pen, t, a, spin = 0) {
  pen.lamp(1250, 520, 460, "jarvis", 0.12 * a);
  pen.camera(0.7 + spin + t * 0.02, 0.62, 48, 1250, 600);
  pen.begin();
  pen.box(-6, -4, -0.4, 12, 8, 0.4, "slab", { L: -2, fl: 0.7 });
  for (let q = -5; q <= 5; q++) pen.wire([[q, -4, 0.02], [q, 4, 0.02]], "grid", 1, { L: -1, a: 0.6 });
  pen.end(a);
}

/** @param {Pen} pen @param {number} t @param {number} a @param {boolean} still */
export function askingAgain(pen, t, a, still) {
  for (let q = 0; q < 3; q++) pen.arc(1255, 380, 60 + q * 46, 3.9, 5.5, "stone", 6, a * (still || (t * 1.2) % 4 > q ? 0.9 : 0.2));
  pen.arc(1255, 392, 12, 0, 6.3, "stone", 10, a);
}

/** @param {Pen} pen @param {number} x @param {number} y @param {number} size @param {string} title @param {string} clock @param {number} share @param {string} c @param {number} a */
export function plainClock(pen, x, y, size, title, clock, share, c, a) {
  const g = ease(a * 1.2);
  pen.lamp(x, y, size * 1.9, c, 0.16 * g);
  pen.clockRing(x, y, size, share * g, c, g, clock);
  if (title !== "") pen.text(pen.clip(title, 620, 44, 700), x, y + size + 70, 44, "#F6F4F0", g, "center", 700);
}

/** @type {WeakMap<object, number>} */
const seenAt = new WeakMap();

/** @param {object} draw @param {number} t @returns {number} */
export function sinceSeen(draw, t) {
  const first = seenAt.get(draw);
  if (first === undefined || t < first) {
    seenAt.set(draw, t);
    return 0;
  }
  return t - first;
}

/** @param {Pen} pen @param {import("./wall-look-pen.js").Point} at @param {number} r @param {string} c @param {number} a */
function lampAt(pen, at, r, c, a) {
  const [x, y] = pen.project(at);
  pen.lamp(x, y, r, c, a);
}

/** @param {Pen} pen @param {number} t @param {{ lamp: number, big: number, open?: boolean, a?: number }} p */
export function bedroom(pen, t, p) {
  const level = p.lamp, big = p.big;
  const light = 0.52 + level * 0.42 + big * 0.35;
  pen.box(-4, -4, -0.5, 8, 8, 0.5, "slab", { L: -2, fl: light });
  pen.box(-4.25, -4.25, -0.5, 0.25, 8.25, 5, "stone", { L: -2, fl: light * 0.8 });
  pen.box(-4, -4.25, -0.5, 8, 0.25, 5, "stone", { L: -2, fl: light * 0.8 });
  const w = -3.95;
  pen.face([[-0.6, w, 3.7], [2.5, w, 3.7], [2.5, w, 1.75], [-0.6, w, 1.75]], "field", { n: [0, 1], L: -1, fl: 1.1, hot: 0.25 });
  pen.wire([[0.95, w, 3.7], [0.95, w, 1.75]], "wall", 3, { L: -1, up: 1 });
  if (p.open === true) pen.face([[2.5, w, 3.7], [2.5, w + 1.2, 3.7], [2.5, w + 1.2, 1.75], [2.5, w, 1.75]], "field", { two: 1, fl: 1.3, hot: 0.25 });
  pen.face([[w, 2.6, 3.1], [w, 0.9, 3.1], [w, 0.9, 0], [w, 2.6, 0]], "roof", { n: [1, 0], L: -1, fl: 1.2 * light, sh: 0.9 });
  pen.ball([w + 0.05, 1.2, 1.5], 0.12, "next", { L: -1, up: 1 });
  pen.face(Array.from({ length: 28 }, (_, i) => [0.7 + 1.9 * Math.cos(i * 0.2244), 1.5 + 1.5 * Math.sin(i * 0.2244), 0.02]), "civic", { L: -1, two: 1, fl: 1.1 * light });
  pen.box(-3.9, -3.7, 0, 2.6, 4, 0.55, "wall", { fl: light, up: -1 });
  pen.box(-3.9, -2.6, 0.55, 2.6, 2.9, 0.22, "civic", { fl: 1.4 * light, up: -0.8 });
  pen.box(-3.6, -3.55, 0.55, 2, 0.75, 0.32, "metal", { fl: 1.2 * light, up: -0.8 });
  for (const [x, y] of [[0.1, -2.35], [3.3, -2.35], [3.3, -3.5]]) pen.wire([[x, y, 0], [x, y, 1.6]], "post", 4);
  pen.box(-0.1, -3.7, 1.6, 3.7, 1.6, 0.18, "media", { fl: 1.2 * light, up: 0.2 });
  pen.box(0.5, -3.4, 1.8, 1.7, 0.14, 1.05, "voice", { fl: 1.5, up: 0.4 });
  const lx = 3, ly = -2.8;
  pen.box(lx - 0.25, ly - 0.25, 1.78, 0.5, 0.5, 0.1, "metal", { up: 0.6 });
  pen.wire([[lx, ly, 1.85], [lx, ly, 2.9]], "metal", 3, { up: 0.7 });
  pen.ball([lx, ly, 3], 0.36, level > 0 ? pen.blend("#8A97A5", "#FFE2B0", Math.min(1, 0.35 + level)) : "#5A6680", { glow: 1.5 + 5 * level, up: 0.8 });
  pen.wire([[0, 0.6, 5.4], [0, 0.6, 4.7]], "post", 2.6, { L: 1 });
  pen.ball([0, 0.6, 4.5], 0.3, big > 0 ? "#FFF3DC" : "#5A6680", { L: 1, glow: big > 0 ? 9 : 0 });
  if (big > 0) lampAt(pen, [0, 0.6, 1], pen.view.S * 8, "#FFE9C8", 0.18 * (p.a ?? 1));
  if (level > 0) lampAt(pen, [1.6, -1.6, 1.4], pen.view.S * (3 + 5 * level), "#FFD9A0", (0.1 + 0.34 * level) * (p.a ?? 1));
}
