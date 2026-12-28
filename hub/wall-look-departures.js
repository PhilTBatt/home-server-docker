// @ts-check
import { ease, lookTheme } from "./wall-look-pen.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {{ time: string, to: string, plat: string | null, state: string, tone: string, bus?: boolean }} BoardLine */
/** @typedef {{ name: string, said: string, next: string | null }} Asked */

const left = 700;
const wide = 1124;
const platformAt = 1494;

/** @param {Pen} pen @param {number} x @param {number} y @param {number} w @param {number} h @param {string} c @param {number} seed @param {number} g */
function dust(pen, x, y, w, h, c, seed, g) {
  if (pen.scatter > 0.02 && g > 0.02) pen.grain([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], c, seed * 331, 420, pen.scatter);
}

/** @param {Pen} pen @param {BoardLine[]} lines @param {number} lit @param {number} a */
export function board(pen, lines, lit, a) {
  lines.forEach((one, j) => {
    const g = ease(a * 1.5 - j * 0.07);
    const y = 196 + j * 100;
    const middle = y + 41;
    const mine = j === lit;
    pen.card(left, y, wide, 86, g, { on: mine, c: mine ? "next" : one.tone === "bad" ? "bad" : "#C9D3E6", r: 14 });
    dust(pen, left, y, wide, 86, one.tone, j, g);
    const right = pen.wide(one.state, 36, 700);
    const plat = one.bus === true ? "Bus" : one.plat === null ? null : `Plat ${one.plat}`;
    const end = plat === null ? left + wide - 64 - right : Math.min(platformAt, left + wide - 96 - right - pen.wide(plat, 34, 500, true) / 2);
    const most = (plat === null ? end : end - pen.wide(plat, 34, 500, true) / 2 - 24) - (left + 200);
    pen.text(one.time, left + 32, middle, 46, lookTheme.ink, g, "left", 700);
    pen.text(pen.clip(one.to, most, 38, 500, true), left + 200, middle, 38, lookTheme.ink, g, "left", 500, true);
    if (plat !== null) pen.text(plat, end, middle, 34, lookTheme.soft, g, "center", 500, true);
    pen.text(one.state, left + wide - 32, middle, 36, one.tone, g, "right", 700);
  });
}

/** @param {Pen} pen @param {string | null} quote @param {Asked[]} list @param {number} a */
function asking(pen, quote, list, a) {
  if (quote !== null) {
    pen.card(left, 210, wide, 120, a, { on: 1, c: "jarvis" });
    dust(pen, left, 210, wide, 120, "jarvis", 9, a);
    pen.text(pen.clip(quote, wide - 96, 46, 500, true), left + 48, 268, 46, lookTheme.ink, a, "left", 500, true);
  }
  list.forEach((one, j) => {
    const g = ease(a * 1.7 - 0.4 - j * 0.12);
    const y = (quote === null ? 210 : 370) + j * 150;
    pen.card(left, y, wide, 128, g, { on: j === 0, c: "watch" });
    dust(pen, left, y, wide, 128, "watch", j, g);
    const next = one.next === null ? 0 : pen.wide(one.next, 38, 700) + 40;
    pen.text(pen.clip(one.name, wide - 84 - next, 44, 700), left + 48, y + 44, 44, lookTheme.ink, g, "left", 700);
    pen.text(one.said, left + 48, y + 90, 32, lookTheme.soft, g, "left", 500, true);
    if (one.next !== null) pen.text(one.next, left + wide - 36, y + 64, 38, "watch", g, "right", 700);
  });
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits(_tab, draw) {
    if (draw.kind === "ask") return (draw.quote === null || typeof draw.quote === "string") && Array.isArray(draw.list) && draw.list.length <= 3 && draw.list.every((/** @type {any} */ one) => typeof one.name === "string" && typeof one.said === "string" && (one.next === null || typeof one.next === "string"));
    return draw.kind === "board" && typeof draw.lit === "number" && Array.isArray(draw.lines) && draw.lines.length <= 7 && draw.lines.every((/** @type {any} */ one) => [one.time, one.to, one.state, one.tone].every((x) => typeof x === "string") && (one.plat === null || typeof one.plat === "string"));
  },
  paint(pen, f) {
    if (f.draw === null) return;
    if (f.draw.kind === "ask") asking(pen, f.draw.quote, f.draw.list, f.a);
    else if (f.draw.lines.length === 0) empty(pen, f.a);
    else board(pen, f.draw.lines, f.draw.lit, f.a);
  },
  bare: (pen, f) => empty(pen, f.a),
  rests: () => true,
};

/** @param {Pen} pen @param {number} a */
function empty(pen, a) {
  for (let j = 0; j < 7; j++) pen.card(left, 196 + j * 100, wide, 86, a * (0.9 - j * 0.11), { r: 14, f: 0.35 });
}
