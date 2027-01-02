// @ts-check
import { ease, lookTheme } from "./wall-look-pen.js";
import { city, fullMoon, outside, trainStop } from "./wall-look-things.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {"outside" | "city" | "print" | "train" | "week" | "moon" | "films" | "game" | "record"} Thing */
/** @typedef {{ head: string, say: string, thing: Thing | null, open: string | null, ask?: string | null }} Tile */
/** @typedef {{ kind: "ask", example: string, top?: string | null, grey: boolean, tiles: Tile[] }} Ask */

export const mostTiles = 6;
export const lettersASecond = 16;
const things = ["outside", "city", "print", "train", "week", "moon", "films", "game", "record"];
const fixed = ["record", "moon"];
const blinkOn = 0.55;

/** @param {unknown} value @returns {value is Record<string, any>} */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** @param {unknown} value @returns {boolean} */
function isLine(value) {
  return value === undefined || value === null || (typeof value === "string" && /^[a-z-]{1,32}$/.test(value));
}

/** @param {Record<string, any>} draw @returns {draw is Ask} */
export function isAsk(draw) {
  return draw.kind === "ask" && typeof draw.example === "string" && typeof draw.grey === "boolean" && isLine(draw.top) && Array.isArray(draw.tiles) && draw.tiles.length > 0 && draw.tiles.length <= mostTiles && draw.tiles.every((tile) => isObject(tile) && typeof tile.head === "string" && typeof tile.say === "string" && (tile.thing === null || things.includes(tile.thing)) && (tile.open === null || typeof tile.open === "string") && isLine(tile.ask));
}

/** @param {number} at @returns {[number, number]} */
export function tileAt(at) {
  return [700 + (at % 3) * 382, 330 + Math.floor(at / 3) * 286];
}

/** @param {string} words @param {number} age @param {boolean} still @returns {string} */
export function typed(words, age, still) {
  return still ? words : words.slice(0, Math.max(0, Math.floor(age * lettersASecond)));
}

/** @param {Pen} pen */
function printed(pen) {
  pen.box(-3.4, -3.4, -0.4, 6.8, 6.8, 0.4, "slab", { L: -2 });
  for (let i = 0; i < 5; i++) pen.box(-1.5 + i * 0.06, -1.5 + i * 0.06, i * 0.62, 3 - i * 0.12, 3 - i * 0.12, 0.5, "media", { L: i });
  pen.wire([[2.9, -2.9, 0], [2.9, -2.9, 5]], "post", 3);
  pen.wire([[2.9, -2.9, 5], [0, 0, 5]], "post", 3, { L: 6 });
  pen.box(-0.4, -0.4, 3.6, 0.8, 0.8, 1.1, "wall", { L: 7 });
}

/** @param {Pen} pen */
function week(pen) {
  pen.box(-4.2, -3, -0.4, 8.4, 6, 0.4, "slab", { L: -2 });
  for (let x = 0; x < 7; x++) {
    for (let y = 0; y < 3; y++) {
      const on = (x * 3 + y * 5) % 7 < 2;
      pen.box(-3.9 + x * 1.13, -2.5 + y * 1.8, 0, 0.95, 1.4, on ? 1.5 : 0.25, on ? (y % 2 ? "next" : "civic") : "slab");
    }
  }
}

/** @param {Pen} pen */
function films(pen) {
  pen.box(-3.8, -2.6, -0.4, 7.6, 5.2, 0.4, "slab", { L: -2 });
  ["media", "jarvis", "bad", "civic", "watch"].forEach((c, i) => pen.box(-3.3 + i * 1.4, -1.5, 0, 0.9, 3, 3.4 - (i % 3) * 0.5, c));
}

/** @param {Pen} pen */
function game(pen) {
  pen.box(-3.4, -2, -0.4, 6.8, 4, 1, "civic", { L: -1 });
  for (const [x, c] of /** @type {[number, string][]} */ ([[-1.9, "jarvis"], [1.9, "next"]])) pen.ball([x, 0, 0.9], 0.7, c, { L: 1 });
}

/** @param {Pen} pen @param {Thing} thing @param {number} t @param {number} x @param {number} y @param {number} a */
function draws(pen, thing, t, x, y, a) {
  const o = { thin: true, flat: true };
  if (thing === "outside") pen.model(outside({ cloud: 0.6, sun: true }), t, x, y + 26, 12.5, a, o);
  else if (thing === "city") pen.model(city(0), t, x, y + 24, 13, a, o);
  else if (thing === "print") pen.model(printed, t, x, y + 22, 13.5, a, o);
  else if (thing === "train") pen.model(trainStop, t, x, y + 12, 14, a, o);
  else if (thing === "week") pen.model(week, t, x, y + 12, 14, a, o);
  else if (thing === "films") pen.model(films, t, x, y + 14, 14, a, o);
  else if (thing === "game") pen.model(game, t, x, y + 8, 15, a, o);
  else if (thing === "record") {
    pen.lamp(x, y, 110, "media", 0.25 * a);
    for (const r of [66, 54, 42]) pen.arc(x, y, r, 0, 6.3, "media", 2, 0.5 * a);
    pen.arc(x, y, 18, 0, 6.3, "next", 9, a);
  } else {
    if (pen.bare) pen.arc(x, y, 52, 0, 6.3, "stone", 2, a);
    else fullMoon(pen, x, y, 46, a);
    for (let q = 0; q < 9; q++) pen.arc(x + (pen.u[q * 7 + 2] - 0.5) * 290, y + (pen.v[q * 7 + 2] - 0.5) * 130, 1.4, 0, 6.3, "next", 2, a * (0.5 + 0.4 * pen.w[q]));
  }
}

/** @param {Pen} pen @param {string} words @param {number} x @param {number} y @param {number} a */
function saying(pen, words, x, y, a) {
  const big = pen.wrap(words, 300, 34, 9, 500, true);
  const [lines, size, step] = big.length <= 3 ? [big, 34, 46] : [pen.wrap(words, 306, 29, 4, 500, true), 29, 38];
  lines.forEach((line, i) => pen.text(line, x, y + i * step, size, lookTheme.soft, a, "left", 500, true));
}

/** @type {{ tab: string, at: number }} */
let began = { tab: "", at: 0 };

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits: (_tab, draw) => isAsk(draw),
  paint(pen, f) {
    const draw = /** @type {Ask} */ (f.draw);
    const { a, t } = f;
    const tone = draw.grey ? "stone" : f.body.tone;
    if (began.tab !== f.tab || a < 0.6 || t < began.at) began = { tab: f.tab, at: t };
    const whole = 1 - ease(pen.scatter * 1.4);
    const words = typed(draw.example, t - began.at, f.still || draw.grey);
    pen.card(700, 190, 1124, 108, a * whole, { on: 1, c: tone, r: 54, f: 0.95 });
    if (draw.grey) pen.arc(766, 244, 24, 0, 6.3, "stone", 3, a);
    else pen.swarm(766, 244, 30, f.still ? 4 : t, a, { n: 700, c: tone });
    const size = pen.wide(draw.example, 44, 500, true) > 800 ? 36 : 44;
    pen.text(words, 826, 246, size, draw.grey ? lookTheme.soft : lookTheme.ink, a * whole, "left", 500, true);
    if (!f.still && !draw.grey && t % 1 < blinkOn) {
      const x = 836 + pen.wide(words, size, 500, true);
      pen.line([[x, 222], [x, 268]], tone, 4, a * whole);
    }
    pen.text("for example", 1780, 246, 28, lookTheme.soft, 0.8 * a * whole, "right", 500, true);
    draw.tiles.forEach((tile, j) => {
      const g = ease(a * 1.6 - j * 0.07) * (draw.grey ? 0.6 : 1);
      const [x, y] = tileAt(j);
      pen.card(x, y, 360, 264, g * whole, { on: j === 0 && !draw.grey, c: tone });
      if (tile.thing === null) {
        pen.text(pen.clip(tile.head, 300, 42, 700), x + 34, y + 56, 42, j === 0 && !draw.grey ? tone : lookTheme.ink, g * whole, "left", 700);
        saying(pen, tile.say, x + 34, y + 124, g * whole);
        return;
      }
      const was = pen.bare;
      pen.bare = was || draw.grey;
      draws(pen, tile.thing, f.still ? 6 : t, x + 180, y + 86, g);
      pen.bare = was;
      pen.text(tile.head, x + 180, y + 188, 38, lookTheme.ink, g * whole, "center", 700);
      pen.text(tile.say, x + 180, y + 232, 28, j === 0 && !draw.grey ? tone : lookTheme.soft, g * whole, "center", 500, true);
    });
  },
  moves(f) {
    const draw = /** @type {Record<string, any>} */ (f.draw ?? {});
    if (!isAsk(draw)) return null;
    const last = draw.tiles.reduce((most, tile, j) => (tile.thing === null || fixed.includes(tile.thing) ? most : j), -1);
    if (last < 0) return draw.grey ? [0, 0, 0, 0] : [688, 166, 1920, 322];
    return [688, 166, 1920, tileAt(last)[1] + 272];
  },
  bare(pen, f) {
    pen.card(700, 190, 1124, 108, f.a, { r: 54, f: 0.4 });
    for (let j = 0; j < mostTiles; j++) {
      const [x, y] = tileAt(j);
      pen.card(x, y, 360, 264, f.a, { f: 0.4 });
    }
  },
  spots(f) {
    const draw = /** @type {Ask} */ (f.draw);
    if (draw.grey) return [];
    /** @type {import("./wall-look-pen.js").LookSpot[]} */
    const top = typeof draw.top === "string" ? [{ key: "ask-top", say: { id: draw.top, words: draw.example }, box: [700, 190, 1824, 298] }] : draw.tiles[0].open !== null ? [{ key: "ask-top", open: draw.tiles[0].open, box: [700, 190, 1824, 298] }] : [];
    return top.concat(draw.tiles.flatMap((tile, j) => {
      const [x, y] = tileAt(j);
      const box = /** @type {[number, number, number, number]} */ ([x, y, x + 360, y + 264]);
      if (tile.open !== null) return [{ key: `ask-${tile.open}`, open: tile.open, box }];
      return typeof tile.ask === "string" ? [{ key: `ask-${tile.ask}`, say: { id: tile.ask, words: tile.say.replace(/[“”]/g, "") }, box }] : [];
    }));
  },
};
