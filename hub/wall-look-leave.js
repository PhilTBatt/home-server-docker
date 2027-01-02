// @ts-check
import { ease, lookTheme, mix } from "./wall-look-pen.js";
import { rounded } from "./wall-look-daymap.js";
import { outside, pitch, trainStop } from "./wall-look-things.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").Point} Point */
/** @typedef {import("./wall-look-pen.js").LookFrame} LookFrame */

const ends = ["football", "marker", "train"];
/** @type {Point} */
const from = [872, 476];
/** @type {Point} */
const to = [1500, 690];
const widest = 150;
const longestOver = 70;

/** @returns {Point[]} */
export function plainWay() {
  /** @type {Point[]} */
  const way = [];
  for (let u = 0; u <= 1.001; u += 0.04) {
    const v = 1 - u;
    way.push([v * v * v * from[0] + 3 * v * v * u * 1180 + 3 * v * u * u * 1080 + u * u * u * to[0], v * v * v * from[1] + 3 * v * v * u * 400 + 3 * v * u * u * 790 + u * u * u * to[1]]);
  }
  return way;
}

/** @param {Point[]} shape @returns {Point[] | null} */
export function wayOnto(shape) {
  const [a, b] = [shape[0], shape[shape.length - 1]];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (shape.length < 2 || long < 40) return null;
  const dx = (b[0] - a[0]) / long, dy = (b[1] - a[1]) / long;
  const turned = shape.map(([x, y]) => [((x - a[0]) * dx + (y - a[1]) * dy) / long, ((y - a[1]) * dx - (x - a[0]) * dy) / long]);
  const span = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const side = Math.max(...turned.map(([, v]) => Math.abs(v))) * span;
  const squash = side > widest ? widest / side : 1;
  const over = longestOver / span;
  const walked = lengths(shape);
  const strays = turned.some(([u]) => u < -over || u > 1 + over);
  const ux = (to[0] - from[0]) / span, uy = (to[1] - from[1]) / span;
  return rounded(turned.map(([u, v], i) => {
    const along = (strays ? walked[i] / walked[walked.length - 1] : u) * span;
    const out = v * squash * span;
    return [from[0] + ux * along - uy * out, from[1] + uy * along + ux * out];
  }));
}

/** @param {Point[]} q @returns {number[]} */
function lengths(q) {
  const far = [0];
  for (let i = 1; i < q.length; i++) far.push(far[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]));
  return far;
}

/** @param {Point[]} q @param {number[]} far @param {number} at @returns {Point} */
export function pointOn(q, far, at) {
  let i = 1;
  while (i < q.length - 1 && far[i] < at) i++;
  const gap = far[i] - far[i - 1];
  const z = gap === 0 ? 0 : Math.max(0, Math.min(1, (at - far[i - 1]) / gap));
  return [mix(q[i - 1][0], q[i][0], z), mix(q[i - 1][1], q[i][1], z)];
}

/** @param {Pen} pen @param {LookFrame} f @param {Record<string, any>} draw */
function ring(pen, f, draw) {
  const x = 1250, y = 545, { a } = f;
  const share = draw.share * ease(a);
  pen.lamp(x, y, 520, "next", 0.28 * a);
  for (let j = 0; j < 60; j++) {
    const g = -Math.PI / 2 + (j / 60) * Math.PI * 2;
    const big = j % 5 === 0;
    const on = j / 60 < share;
    const near = big ? 292 : 302;
    pen.line([[x + Math.cos(g) * near, y + Math.sin(g) * near], [x + Math.cos(g) * 322, y + Math.sin(g) * 322]], on ? "next" : "#FFFFFF", big ? 6 : 3, a * (on ? 1 : 0.2));
  }
  const end = -Math.PI / 2 + Math.PI * 2 * share;
  if (share > 0) {
    pen.arc(x, y, 350, -Math.PI / 2, end, "next", 10, a);
    pen.lamp(x + Math.cos(end) * 350, y + Math.sin(end) * 350, 60, "#FFFFFF", a);
  } else pen.arc(x, y, 350, 0, Math.PI * 2, "bad", 6, a * (0.45 + 0.35 * Math.sin(f.t * 2)));
  if (draw.minutes === 0) {
    pen.text("Go", x, y, 240, lookTheme.ink, a, "center", 700);
    return;
  }
  pen.text(String(draw.minutes), x, y - 20, 300, lookTheme.ink, a, "center", 700);
  pen.text(draw.minutes === 1 ? "minute" : "minutes", x, y + 160, 54, lookTheme.soft, a, "center", 500, true);
}

/** @param {Pen} pen @param {number} t @param {number} x @param {number} y @param {number} a */
function marker(pen, t, x, y, a) {
  pen.lamp(x, y, 260, "next", 0.3 * a);
  for (const [r, w, b] of [[120, 3, 0.25], [80 + 6 * Math.sin(t * 2), 4, 0.6], [40, 5, 1]]) pen.arc(x, y, r, 0, Math.PI * 2, "next", w, a * b, 0.52);
  pen.line([[x, y], [x, y - 150]], "next", 6, a);
  pen.lamp(x, y - 172, 120, "next", 0.9 * a);
  pen.arc(x, y - 172, 26, 0, Math.PI * 2, "#FFFFFF", 7, a);
  pen.lamp(x, y - 172, 34, "#FFFFFF", a);
}

/** @param {Pen} pen @param {LookFrame} f @param {Record<string, any>} draw */
function way(pen, f, draw) {
  const { t, a } = f;
  const known = draw.shape === null ? null : wayOnto(draw.shape);
  const q = known ?? plainWay();
  const far = lengths(q);
  const whole = far[far.length - 1];
  const spin = f.spin;
  if (known !== null) pen.line(q, "jarvis", 26, a * 0.16);
  const dashes = Math.max(6, Math.round(whole / (known === null ? 44 : 56)));
  for (let i = 0; i < dashes; i++) {
    const start = (i / dashes) * whole, end = ((i + (known === null ? 0.3 : 0.55)) / dashes) * whole;
    pen.line([pointOn(q, far, start), pointOn(q, far, (start + end) / 2), pointOn(q, far, end)], known === null ? "soft" : "#FFFFFF", known === null ? 5 : 7, a * (known === null ? 0.6 : 0.8));
  }
  const weather = draw.weather ?? {};
  pen.model(outside({ cloud: weather.cloud ?? 0, wet: weather.wet ?? 0, snow: weather.snow, frost: weather.frost, sun: false }), t, 860, 386, 26, a, { c: "field", spin });
  const at = { football: [1510, 660, 34], train: [1500, 660, 40], marker: [1500, 690, 0] }[/** @type {"football" | "train" | "marker"} */ (draw.end)];
  if (draw.end === "marker") marker(pen, t, at[0], at[1], a);
  else pen.model(draw.end === "football" ? pitch : trainStop, t, at[0], at[1], at[2], a, { c: "grass", spin });
  if (known !== null) {
    const dot = pointOn(q, far, ((t * 0.12) % 1) * whole);
    pen.lamp(dot[0], dot[1], 50, "next", a);
  }
  pen.text("Home", 860, 562, 40, lookTheme.ink, a, "center", 700);
  pen.text(pen.clip(`${draw.name}, ${draw.time}`, 560, 40, 700), at[0] > 1540 ? 1540 : at[0], 866, 40, "next", a, "center", 700);
  const middle = pointOn(q, far, whole / 2);
  pen.text(draw.walk, Math.min(1560, middle[0] + 90 + pen.wide(draw.walk, 44, 700) / 2), Math.min(372, middle[1] - 74), 44, lookTheme.ink, a, "center", 700);
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits(_tab, draw) {
    if (draw.kind === "ring") return Number.isInteger(draw.minutes) && typeof draw.share === "number" && draw.share >= 0 && draw.share <= 1;
    return draw.kind === "way" && ends.includes(draw.end) && typeof draw.name === "string" && typeof draw.time === "string" && typeof draw.walk === "string" && (draw.shape === null || (Array.isArray(draw.shape) && draw.shape.length <= 200 && draw.shape.every((/** @type {any} */ p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))));
  },
  paint(pen, f) {
    const draw = /** @type {Record<string, any>} */ (f.draw);
    if (draw.kind === "ring") ring(pen, f, draw);
    else way(pen, f, draw);
  },
  bare: (pen, f) => pen.arc(1250, 545, 350, 0, Math.PI * 2, "slab", 3, f.a * 0.6),
  moves(f) {
    const draw = f.draw;
    if (draw?.kind === "ring") return draw.share > 0 ? [0, 0, 0, 0] : [880, 175, 1620, 915];
    if (draw?.kind === "way") return draw.shape === null ? [680, 165, 1810, 835] : [670, 165, 1810, 945];
    return null;
  },
};
