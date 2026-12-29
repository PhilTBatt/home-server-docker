// @ts-check
import { mix } from "./wall-look-pen.js";
import { printBed } from "./wall-look-print.js";
import { rowOf } from "./wall-look-day.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").LookTab} LookTab */
/** @typedef {{ id: string, tab: LookTab, draw: Record<string, any>, grey: boolean, sky: Record<string, any> | null, cold: boolean, facts?: any }} HomeThing */
/** @typedef {[number, number, number]} Spot3 */

/** @type {[number, number][]} */
const stands = [[-5, 0.1], [-3.3, -1.8], [-3, 1.7], [-1.5, -0.7], [-1, 1.5]];
const players = [...stands.map(([x, y]) => ({ x, y, c: "jarvis" })), ...[0, 1, 3, 4, 2].map((i) => ({ x: -stands[i][0], y: -stands[i][1], c: "bad" }))];
/** @param {number} r @param {number} [x] @param {number} [y] @param {number} [z] @param {number} [n] @returns {Spot3[]} */
const circle = (r, x = 0, y = 0, z = 0.03, n = 24) => Array.from({ length: n + 1 }, (_, i) => [x + r * Math.cos((i / n) * Math.PI * 2), y + r * Math.sin((i / n) * Math.PI * 2), z]);
const middle = circle(1.1);
/** @type {any} */
const film = { bare: 1, nb: 1, two: 1, see: 0 };

/** @template T @param {HomeThing} one @param {(one: HomeThing) => T} make @returns {T} */
const factsOf = (one, make) => (one.facts ??= make(one));

/** @param {Pen} pen @param {number} t @param {Record<string, any> | null} weather @param {number} h @param {number} wide @param {number} deep @param {number} high */
function rain(pen, t, weather, h, wide, deep, high) {
  if (weather === null || !(weather.wet > 0)) return;
  const drops = Math.round(mix(14, 44, h) * weather.wet);
  for (let i = 0; i < drops; i++) {
    const x = (pen.u[i * 11 + 5] - 0.5) * wide, y = (pen.v[i * 11 + 5] - 0.5) * deep;
    const fall = (pen.w[i * 11 + 5] + t * (weather.snow ? 0.12 : 0.9)) % 1;
    const z = high * (1 - fall);
    if (weather.snow) {
      pen.ball([x + 0.3 * Math.sin(t + i), y, z], 0.09, "line", { L: 3 });
      continue;
    }
    pen.wire([[x, y, z], [x, y, Math.max(0, z - 0.9)]], "#9CCBFF", 3, { L: 3, a: 0.8, plain: 1 });
    if (h > 0.5 && i % 2 === 0 && fall < 0.45) pen.wire(circle(0.1 + fall * 0.9, x, y, 0.03, 10), "#9CCBFF", 1.8, { L: -0.5, a: 0.8 * (1 - fall / 0.45) * h, plain: 1 });
  }
}

/** @param {HomeThing} one @returns {{ yes: number, asked: number, words: string | null }} */
export const comingOf = (one) => factsOf(one, ({ tab }) => {
  const said = /^(\d+) of (\d+)$/.exec(rowOf(tab, "Coming") ?? "");
  return said === null || Number(said[2]) > 10 || Number(said[1]) > Number(said[2]) ? { yes: 10, asked: 10, words: rowOf(tab, "Coming") } : { yes: Number(said[1]), asked: Number(said[2]), words: said[0] };
});
/** @param {number} yes @returns {Spot3} */
export const missingAt = (yes) => [players[yes]?.x ?? 0, players[yes]?.y ?? 0, 0.5];

/** @param {Pen} pen @param {number} t @param {HomeThing} one @param {number} h */
export function pitch(pen, t, one, h) {
  const { yes, asked } = comingOf(one);
  pen.box(-6, -3.5, -0.4, 12, 7, 0.4, "grass", { L: -2, fl: 1.15 });
  const z = 0.03;
  const o = { L: -1 };
  for (let i = 0; i < 3; i++) pen.face([[-6 + i * 4, -3.5, 0.01], [-4 + i * 4, -3.5, 0.01], [-4 + i * 4, 3.5, 0.01], [-6 + i * 4, 3.5, 0.01]], "line", { ...film, L: -1.5, fl: 0.13 });
  pen.wire([[-5.6, -3.1, z], [5.6, -3.1, z], [5.6, 3.1, z], [-5.6, 3.1, z], [-5.6, -3.1, z]], "line", 2.6, o);
  pen.wire([[0, -3.1, z], [0, 3.1, z]], "line", 2.6, o);
  pen.wire(middle, "line", 2.6, o);
  for (const way of [-1, 1]) {
    const x = 5.6 * way, back = 6.1 * way;
    pen.wire([[x, -1.7, z], [x - 1.5 * way, -1.7, z], [x - 1.5 * way, 1.7, z], [x, 1.7, z]], "line", 2, { L: -1, a: 0.6 });
    pen.wire([[x, -1, 0], [x, -1, 1.2], [x, 1, 1.2], [x, 1, 0]], "line", 4);
    pen.face([[x, -1, 1.2], [x, 1, 1.2], [back, 1, 0], [back, -1, 0]], "line", { ...film, fl: 0.24, up: way * 0.1 });
  }
  const bx = 3.4 * Math.sin(t * 0.43), by = 2 * Math.sin(t * 0.71 + 1);
  for (let i = 0; i < asked; i++) {
    const him = players[i];
    const near = 0.42 * Math.exp(-((bx - him.x) ** 2 + (by - him.y) ** 2) / 7);
    const x = him.x + (bx - him.x) * near + 0.22 * Math.sin(t * 0.7 + i * 2), y = him.y + (by - him.y) * near + 0.2 * Math.cos(t * 0.6 + i * 3);
    if (i < yes) pen.box(x - 0.17, y - 0.17, 0, 0.34, 0.34, 0.85, him.c);
    else pen.box(him.x - 0.17, him.y - 0.17, 0, 0.34, 0.34, 0.85, "line", { see: 0.2, fl: 0.1, ed: 0.9 });
  }
  pen.ball([bx, by, 0.2], 0.17, "line");
  for (const [x, y] of [[-6, -3.5], [6, -3.5], [-6, 3.5], [6, 3.5]]) {
    pen.wire([[x, y, 0], [x, y, mix(2.5, 4, h)]], "post", 4);
    pen.ball([x, y, mix(2.5, 4, h)], 0.2, "next", { glow: 7 });
  }
  rain(pen, t, one.sky, h, 11, 6.4, 4.6);
}

/** @type {Spot3[]} */
const roof = [[-2.2, -2, 2.2], [1.8, -2, 2.2], [1.8, 2, 2.2], [-2.2, 2, 2.2]];
/** @type {Spot3} */
const top = [-0.2, 0, 4.2];
/** @type {[Spot3[], number][]} */
const sides = [[0, 1, 0.6], [1, 2, 0.72], [2, 3, 1], [3, 0, 0.85]].map(([a, b, sh]) => [[top, roof[a], roof[b]], sh]);
const trees = [[3, -2.6, 0.7], [2.9, 2.7, 0.85], [-3, 3, 0.6]];
/** @param {number[][]} puffs @param {number} foot @returns {number[][]} */
const billow = (puffs, foot) => {
  const from = Math.min(...puffs.map(([u, , r]) => u - r)), to = Math.max(...puffs.map(([u, , r]) => u + r));
  const over = Array.from({ length: 41 }, (_, i) => {
    const u = from + ((to - from) * i) / 40;
    return [u, Math.max(foot, ...puffs.map(([cu, cz, r]) => (Math.abs(u - cu) < r ? cz + Math.sqrt(r * r - (u - cu) ** 2) : foot)))];
  });
  return [...over, [to - 0.25, foot - 0.22], [from + 0.25, foot - 0.22]];
};
const bigCloud = billow([[-1.9, 0.1, 0.75], [-0.85, 0.35, 1.05], [0.5, 0.55, 1.3], [1.75, 0.2, 0.85]], 0);
const farCloud = billow([[-1.1, 0.05, 0.6], [-0.1, 0.3, 0.9], [1, 0.1, 0.65]], 0);
/** @param {Pen} pen @param {number[][]} shape @param {number} u @param {number} z @param {string} c @param {Record<string, any>} o */
const cloudAt = (pen, shape, u, z, c, o) => {
  const { c: across, s: back } = pen.view;
  pen.face(shape.map(([v, up]) => [(v + u) * across, -(v + u) * back, z + up]), c, { two: 1, L: 2, sh: 0.92, m: [0, 0, 0], ...o });
};
/** @type {Spot3[]} */
const path = [[-0.7, 1.6, 0.02], [0.3, 1.6, 0.02], [0.3, 4, 0.02], [-0.7, 4, 0.02]];

/** @param {Pen} pen @param {number} t @param {HomeThing} one @param {number} h */
export function outside(pen, t, one, h) {
  const { draw } = one;
  const cloud = draw.cloud ?? 1;
  const white = draw.frost || draw.snow;
  pen.box(-4, -4, -0.4, 8, 8, 0.4, white ? "cloud" : "field", { L: -2 });
  pen.face(path, "stone", { L: -1, fl: 0.7, ed: 0.5, two: 1, plain: 1 });
  pen.box(-1.8, -1.6, 0, 3.2, 3.2, 2.2, "wall", { win: 3 });
  for (const [f, sh] of sides) pen.face(f, draw.snow ? "cloud" : "roof", { sh, L: 1, m: [-0.2, 0, 0] });
  pen.box(0.6, -0.7, 3, 0.42, 0.42, 1.5, "roof", { L: 1, up: 0.4 });
  for (const [x, y, r] of trees) {
    pen.wire([[x, y, 0], [x, y, 1]], "post", 4);
    pen.ball([x, y, 1.3], r, white ? "cloud" : "grass");
  }
  if (h > 0.2 && one.cold) for (let i = 0; i < 3; i++) {
    const k = (t * 0.16 + i / 3) % 1;
    pen.ball([0.8 + 0.5 * k, -0.5, 4.7 + 1.5 * k], 0.13 + 0.24 * k, "cloud", { L: 1.5, a: 0.55 * h * (1 - k) * Math.min(1, k * 6) });
  }
  const u = 0.3 * Math.sin(t * 0.4);
  if (draw.sun && cloud < 1) pen.ball([-0.4 + u * 0.3, 0, mix(5.7, 6.2, h)], 1.15, "next", { L: 2, up: 0, glow: 3 });
  if (!draw.sun && cloud < 1) for (let i = 0; i < 14; i++) {
    const u = -5.2 + i * 0.8 + pen.u[i * 5 + 2] * 0.5, z = 4.3 + 3 * pen.w[i * 5 + 2];
    pen.ball([u * pen.view.c, -u * pen.view.s, z], 0.05 + 0.04 * pen.v[i * 5 + 2], "line", { L: 0.5, glow: 5 + 2 * Math.sin(t * 1.3 + i) });
  }
  if (cloud > 0) {
    const over = draw.sun && cloud < 1 ? 1.3 : 0;
    const c = draw.wet > 0 && !draw.snow ? "field" : "cloud";
    if (cloud >= 1) cloudAt(pen, farCloud, 2.1 - u * 1.4, mix(5.7, 6.1, h), c, { up: 1, fl: 0.7, ed: 0.7 });
    cloudAt(pen, cloud >= 1 ? bigCloud : farCloud, -0.5 + u + over, mix(4.9, 5.4, h), c, { up: 2, fl: 0.95 });
  }
  rain(pen, t, draw, h, 7, 6, 6.2);
}

/** @param {HomeThing} one @returns {{ from: string | null, at: number, known: boolean, off: boolean, here: boolean, on: boolean, under: string }} */
export const trainOf = (one) => factsOf(one, ({ tab, draw, grey }) => {
  const { sub, kick } = tab.body ?? { sub: "", kick: "" };
  const between = /It’s between (.+?) and (.+?)\.(?: |$)/.exec(sub);
  const at = /It’s (?:at|waiting at) (.+?)\.(?: |$)/.exec(sub);
  const walk = rowOf(tab, "Walk");
  const leave = rowOf(tab, "Leave by");
  return {
    from: between?.[1] ?? at?.[1] ?? null,
    at: between !== null ? -0.6 : at !== null ? -3.6 : -1.6,
    known: between !== null || at !== null,
    off: !grey && sub.startsWith("Cancelled"),
    here: (grey || /\d/.test(draw.label)),
    on: kick === "Your train",
    under: leave !== null ? `Leave by ${leave}` : walk === null ? "" : `${walk.replace(/ minutes?$/, " minute")} walk`,
  };
});
/** @type {{ theirs: Spot3, yours: Spot3 }} */
export const stopAt = { theirs: [-4.6, 3.6, 0], yours: [3.4, 3.6, 0] };

/** @param {Pen} pen @param {number} t @param {HomeThing} one @param {number} h */
export function railway(pen, t, one, h) {
  const { at, known, off, on } = trainOf(one);
  const here = trainOf(one).here && !off;
  const c = one.draw.tone;
  const left = mix(-4, -6.8, h), right = mix(4, 6.8, h), back = mix(-4, -2, h), front = mix(4, 3.5, h);
  pen.box(left, back, -0.4, right - left, front - back, 0.4, "slab", { L: -2, fl: 0.85 });
  for (let i = 0; i < 18; i++) pen.wire([[left + 0.3 + (i * (right - left - 0.6)) / 17, -0.9, 0.02], [left + 0.3 + (i * (right - left - 0.6)) / 17, 0.9, 0.02]], "post", 2, { L: -1, plain: 1 });
  for (const y of [-0.6, 0.6]) pen.wire([[left, y, 0.06], [right, y, 0.06]], "line", 2.6, { L: -1 });
  const x = mix(0, at, h) + 0.05 * Math.sin(t) * h + 0.5 * Math.sin(t * 0.5) * (1 - h);
  if (here) {
    if (h > 0.05) {
      pen.wire([[left, 0, 0.09], [x - 3, 0, 0.09]], c, 9, { L: -0.5, a: h });
      for (let i = 0; i < 3; i++) {
        const k = (t * 0.22 + i / 3) % 1;
        pen.ball([mix(x + 3.2, 3.4, k), 0, 0.14], 0.08, c, { L: -0.4, glow: 9, a: h * Math.min(1, k * 5) * Math.min(1, (1 - k) * 5) });
      }
    }
    pen.box(x - 3.05, -0.75, 0.22, 2.95, 1.5, 1.75, c, { win: 5 });
    pen.box(x + 0.1, -0.75, 0.22, 2.95, 1.5, 1.75, c, { win: 6 });
    if (h > 0.05) pen.ball([x + 3.08, 0.35, 0.7], 0.09, "#FFF3DC", { glow: 9, a: h, up: 2 });
  }
  const from = mix(-3.8, 1.6, h), wide = mix(7.6, 3.6, h);
  pen.box(from, 1.5, 0, wide, 1.5, 0.45, h > 0.5 ? c : "wall", {});
  if (one.grey) return;
  pen.wire([[mix(-2.8, 4.7, h), 2.6, 0.45], [mix(-2.8, 4.7, h), 2.6, 3]], "post", 4);
  pen.ball([mix(-2.8, 4.7, h), 2.6, 3], 0.2, "next", { glow: 6 });
  if (h < 0.05) return;
  if (!on) {
    pen.box(2.75, 2, 0.45, 0.36, 0.36, 0.75, "next", { a: h, up: 0.6 });
    pen.ball([2.93, 2.18, 1.42], 0.2, "next", { a: h, up: 0.7 });
  }
  if (!known) return;
  pen.box(-6.4, 1.5, 0, 3.6, 1.5, 0.45, "wall", { a: h });
  pen.wire([[-6, 2.6, 0.45], [-6, 2.6, 3]], "post", 4, { a: h });
  pen.ball([-6, 2.6, 3], 0.2, "next", { glow: 6, a: h });
}

const tones = ["voice", "civic", "media", "voice", "watch", "civic", "voice", "media", "watch"];
/** @typedef {{ side: number, cell: number, red: number[], blocks: { x: number, y: number, w: number, h: number, c: string, bad: boolean, plain: boolean }[] }} City */
/** @param {HomeThing} one @returns {City} */
export const cityOf = (one) => factsOf(one, ({ tab, draw: { down } }) => {
  const count = Math.max(4, Math.min(25, Number(/ of (\d+)$/.exec(rowOf(tab, "Running") ?? "")?.[1] ?? 9)));
  const red = Math.max(0, Math.min(count, down ?? 0));
  const side = count <= 9 ? 3 : count <= 16 ? 4 : 5;
  const cell = 8 / side;
  const cells = Array.from({ length: side * side }, (_, i) => ({ col: i % side, row: Math.floor(i / side) })).sort((a, b) => a.row - a.col - (b.row - b.col) || a.row - b.row);
  const kept = [...cells.slice(0, count)];
  const order = kept.map((at, i) => ({ at, i })).sort((a, b) => b.at.col - a.at.col || a.at.row - b.at.row).slice(0, red).map(({ i }) => i);
  const roll = (/** @type {number} */ i) => ((i * 7919) % 97) / 97;
  return {
    side,
    cell,
    red: order,
    blocks: kept.map(({ col, row }, i) => {
      const bad = order.includes(i);
      const w = cell * 0.74;
      const back = 1 - (row + col) / (2 * (side - 1));
      return { x: -4 + col * cell + cell * 0.13, y: -4 + row * cell + cell * 0.13, w, h: bad ? 2.1 - 0.25 * order.indexOf(i) : 0.8 + back * 3.4 * (0.55 + 0.45 * roll(i + 3)) + roll(i) * 0.7, c: down === null ? "slab" : bad ? "bad" : tones[i % tones.length], bad, plain: down === null || bad };
    }),
  };
});

/** @param {Pen} pen @param {number} t @param {HomeThing} one @param {number} h */
export function city(pen, t, one, h) {
  const { side, cell, blocks } = cityOf(one);
  pen.box(-4, -4, -0.4, 8, 8, 0.4, "slab", { L: -2, fl: 0.85 });
  if (h > 0.2) for (let k = 1; k < side; k++) {
    const at = -4 + k * cell;
    pen.wire([[at, -4, 0.02], [at, 4, 0.02]], "jarvis", 1.6, { L: -1, a: 0.4 * h, plain: 1 });
    pen.wire([[-4, at, 0.02], [4, at, 0.02]], "jarvis", 1.6, { L: -1, a: 0.4 * h, plain: 1 });
    if (one.draw.down === null) continue;
    const go = ((t * 0.12 + k * 0.37) % 1) * 8 - 4;
    pen.ball([at, go, 0.12], 0.07, "next", { L: -0.5, glow: 10, a: h });
    pen.ball([-go, at, 0.12], 0.07, "next", { L: -0.5, glow: 10, a: h });
  }
  blocks.forEach(({ x, y, w, h: tall, c, bad, plain }, i) => pen.box(x, y, 0, w, w, tall * mix(0.8, 1, h), c, { win: plain ? 0 : i + 1, hot: bad ? 0.5 + 0.5 * Math.sin(t * 3) : 0 }));
}
/** @param {LookTab} tab @returns {string[]} */
export const namesDown = (tab) => {
  if (tab.body === null || tab.body.draw === null) return [];
  const { draw } = tab.body;
  if (!(draw.down > 0) || !/down|unwell/.test(draw.label)) return [];
  const names = tab.body.sub.split(/\.(?: |$)/)[0].split(/, | and /);
  return names.length <= draw.down && names.every((name) => name.length <= 22) ? names : [];
};

/** @param {Pen} pen @param {number} _t @param {HomeThing} one */
export function gauge(pen, _t, one) {
  const { share } = one.draw;
  printBed(pen, 4);
  if (typeof share !== "number") return;
  const full = 4.6;
  const up = full * share;
  if (up > 0.05) pen.box(-1.9, -1.9, 0, 3.8, 3.8, up, one.draw.tone, { fl: 1.2 });
  for (let i = 1; i < 9 && (i * full) / 9 < up; i++) {
    const z = (i * full) / 9;
    pen.wire([[-1.9, 1.9, z], [1.9, 1.9, z], [1.9, -1.9, z]], one.draw.tone, 1.6, { L: 1, a: 0.55, plain: 1 });
  }
  if (share >= 1) return;
  for (const [x, y] of [[-1.9, 1.9], [1.9, 1.9], [1.9, -1.9]]) pen.wire([[x, y, up], [x, y, full]], "ghost", 1.6, { L: 1, a: 0.6, plain: 1 });
  pen.wire([[-1.9, -1.9, full], [1.9, -1.9, full], [1.9, 1.9, full], [-1.9, 1.9, full], [-1.9, -1.9, full]], "ghost", 1.6, { L: 1, a: 0.6, plain: 1 });
}
