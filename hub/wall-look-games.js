// @ts-check
import { ease, lookTheme } from "./wall-look-pen.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").Point} Point */
/** @typedef {import("./wall-look-pen.js").LookFrame} LookFrame */
/** @typedef {{ name: string, label: string, parts: number[], best: boolean, ahead: boolean }} Day */
/** @typedef {{ name: string, tone: string }} Game */
/** @typedef {{ name: string, share: number, label: string, tone: string }} Band */

const tallest = 5.2;
const tallestBothEnds = 4.2;
const inTheWay = 2.6;
const anHour = 1.15;
const full = Math.PI * 2;

/** @param {Day[]} days @returns {number} */
function mostOf(days) {
  return days.reduce((top, day) => Math.max(top, day.parts.reduce((sum, one) => sum + one, 0)), 0);
}

/** @param {Day[]} days @returns {number} */
export function hourHeight(days) {
  const most = mostOf(days);
  const plain = Math.min(anHour, tallest / Math.max(most, 0.01));
  const bothEnds = mostOf(days.slice(0, 2)) * plain > inTheWay && mostOf(days.slice(-3)) * plain > inTheWay;
  return bothEnds ? Math.min(plain, tallestBothEnds / most) : plain;
}

/** @param {Day[]} days @returns {boolean} */
export function namesOnRight(days) {
  const scale = hourHeight(days);
  return mostOf(days.slice(0, 2)) * scale > inTheWay;
}

/** @param {Pen} pen @param {LookFrame} f @param {{ days: Day[], games: Game[] }} draw @param {number} whole */
function week(pen, f, { days, games }, whole) {
  const { a } = f;
  const scale = hourHeight(days);
  pen.camera(0.36 + 0.05 * Math.sin(f.t * 0.3) + f.spin, 0.5, 64, 1255, 690);
  pen.lamp(1255, 600, 620, "civic", 0.16 * a);
  pen.begin();
  pen.box(-7.4, -1.5, -0.3, 14.8, 3, 0.3, "slab", { L: -2, fl: 0.8 });
  const tops = days.map((day, d) => {
    let z = 0;
    day.parts.forEach((hours, q) => {
      if (hours <= 0) return;
      const h = Math.max(0.06, hours * scale) * ease(a * 1.6 - d * 0.06);
      pen.box(-6.8 + d * 2, -0.8, z, 1.6, 1.6, h, games[q]?.tone ?? "stone", { L: q });
      z += h;
    });
    return z;
  });
  pen.end(a);
  days.forEach((day, d) => {
    const foot = pen.project([-6 + d * 2, 1.9, 0]);
    const head = pen.project([-6 + d * 2, 0, tops[d]]);
    pen.text(day.name, foot[0], foot[1] + 24, 36, day.best ? lookTheme.ink : lookTheme.soft, a * whole * (day.ahead ? 0.45 : 1), "center", 700);
    pen.text(day.label, head[0], head[1] - 58, 38, day.best ? "next" : lookTheme.ink, a * whole, "center", 700);
  });
  const x = namesOnRight(days) ? 1530 : 700;
  games.forEach((game, j) => {
    const y = 197 + j * 50;
    pen.card(x, y - 13, 26, 26, a * whole, { bg: pen.colour(game.tone), f: 1, r: 6 });
    pen.text(pen.clip(game.name, x === 700 ? 280 : 250, 32, 500, true), x + 42, y, 32, lookTheme.ink, a * whole, "left", 500, true);
  });
}

/** @param {number[]} shares @param {number} tall @returns {number[]} */
export function slotsOf(shares, tall) {
  const slots = shares.map((share) => Math.max(share * tall + 26, 92));
  const over = slots.reduce((all, one) => all + one, 0) - 690;
  if (over <= 0) return slots;
  const biggest = slots.indexOf(Math.max(...slots));
  return slots.map((slot, i) => (i === biggest ? slot - over : slot));
}

/** @param {Pen} pen @param {LookFrame} f @param {{ total: string, rows: Band[] }} draw @param {number} whole */
function split(pen, f, { total, rows }, whole) {
  const { a } = f;
  const tall = 470, x0 = 880, x1 = 1480, middle = (x0 + x1) / 2;
  const sum = rows.reduce((all, one) => all + one.share, 0);
  const slots = slotsOf(rows.map((one) => one.share / sum), tall);
  let y0 = 530 - tall / 2, y1 = 540 - slots.reduce((all, one) => all + one, 0) / 2;
  pen.lamp(x0, 530, 330, lookTheme.ink, 0.1 * a);
  rows.forEach((one, j) => {
    const h = (one.share / sum) * tall;
    const g = ease(a * 1.7 - j * 0.12);
    const from = y0 + h / 2, to = y1 + slots[j] / 2;
    /** @param {number} u @returns {Point} */
    const at = (u) => {
      const q = 1 - u;
      return [q * q * q * x0 + 3 * q * q * u * middle + 3 * q * u * u * middle + u * u * u * x1, (q * q * q + 3 * q * q * u) * from + (3 * q * u * u + u * u * u) * to];
    };
    if (g > 0.02) {
      const way = Array.from({ length: 33 }, (_, i) => at((i / 32) * g));
      /** @type {Point[]} */
      const up = way.map(([x, y]) => [x, y - h / 2]);
      /** @type {Point[]} */
      const down = way.map(([x, y]) => [x, y + h / 2]);
      pen.area([...up, ...[...down].reverse()], one.tone, 0.17 * a * whole);
      pen.line(up, one.tone, 2.2, a * whole);
      pen.line(down, one.tone, 2.2, a * whole);
      const motes = Math.round(4 + h / 9);
      for (let i = 0; i < motes; i++) {
        const q = (i * 53 + j * 911) & 4095;
        const [x, y] = at(((pen.u[q] + f.t * (0.1 + pen.w[q] * 0.1)) % 1) * g);
        pen.lamp(x, y + (pen.v[q] - 0.5) * h, 9, one.tone, a * 0.8 * whole);
      }
      if (pen.scatter > 0.02) for (let i = 0; i < 4; i++) pen.grain([up[i * 8], up[i * 8 + 8], down[i * 8 + 8], down[i * 8]], pen.colour(one.tone), j * 700 + i * 90, Math.min(420, h * 3 + 30), pen.scatter);
    }
    pen.text(pen.clip(one.name, 1824 - x1 - 28, 38, 700), x1 + 28, to - 19, 38, lookTheme.ink, g * a * whole, "left", 700);
    pen.text(one.label, x1 + 28, to + 21, 34, one.tone, g * a * whole, "left", 600);
    y0 += h;
    y1 += slots[j];
  });
  pen.settle(a);
  pen.area([[x0 - 14, 530 - tall / 2], [x0, 530 - tall / 2], [x0, 530 + tall / 2], [x0 - 14, 530 + tall / 2]], lookTheme.ink, a * whole);
  pen.text(total, x0 - 14, 530 - tall / 2 - 42, 48, lookTheme.ink, a * whole, "center", 700);
}

/** @param {Pen} pen @param {LookFrame} f @param {{ value: string, unit: string, share: number | null, label: string }} draw @param {number} whole */
function playing(pen, f, draw, whole) {
  const { a } = f;
  const x = 1250, y = 515;
  pen.arc(x, y, 330, 0, full, "#FFFFFF", 4, 0.15 * a * whole);
  if (draw.share !== null && draw.share > 0) pen.arc(x, y, 330, -Math.PI / 2, -Math.PI / 2 + full * Math.min(1, draw.share) * a, "jarvis", 12, a * whole);
  if (pen.grains > 0) pen.swarm(x, y, 235, f.t, a, { c: "media", w: 0.25 });
  else pen.lamp(x, y, 330, "media", 0.35 * a);
  pen.text(draw.value, x, y - 20, 170, "#FFFFFF", a * whole, "center", 700);
  pen.text(draw.unit, x, y + 80, 42, lookTheme.ink, a * whole, "center", 500, true);
  pen.text(draw.label, x, y + 377, 38, lookTheme.soft, a * whole, "center", 500, true);
}

/** @param {unknown} value @returns {boolean} */
const isWords = (value) => typeof value === "string";
/** @param {unknown} value @returns {boolean} */
const isSize = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits(_tab, draw) {
    if (draw.look === "days") return Array.isArray(draw.days) && draw.days.length === 7 && draw.days.every((day) => isWords(day?.name) && isWords(day.label) && Array.isArray(day.parts) && day.parts.length <= 4 && day.parts.every(isSize)) && Array.isArray(draw.games) && draw.games.every((game) => isWords(game?.name) && isWords(game.tone));
    if (draw.look === "split") return isWords(draw.total) && Array.isArray(draw.rows) && draw.rows.length > 0 && draw.rows.length <= 5 && draw.rows.every((one) => isWords(one?.name) && isWords(one.label) && isWords(one.tone) && isSize(one.share) && one.share > 0);
    return draw.look === "now" && isWords(draw.value) && isWords(draw.unit) && isWords(draw.label) && (draw.share === null || isSize(draw.share));
  },
  paint(pen, f) {
    const draw = /** @type {any} */ (f.draw);
    const whole = pen.scatter > 0.02 ? 1 - ease(pen.scatter * 1.5) : 1;
    if (draw.look === "days") week(pen, f, draw, whole);
    else if (draw.look === "split") split(pen, f, draw, whole);
    else playing(pen, f, draw, whole);
  },
  bare(pen, f) {
    pen.camera(0.36, 0.5, 64, 1255, 690);
    pen.begin();
    pen.box(-7.4, -1.5, -0.3, 14.8, 3, 0.3, "slab", { L: -2 });
    for (let d = 0; d < 7; d++) pen.box(-6.8 + d * 2, -0.8, 0, 1.6, 1.6, 0.4, "slab");
    pen.end(f.a);
  },
};
