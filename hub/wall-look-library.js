// @ts-check
import { ease, lookTheme } from "./wall-look-pen.js";
import { poster } from "./wall-look-pictures.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").LookFrame} LookFrame */
/** @typedef {{ key: string, title: string, poster: string | null, share?: number | null, label?: string }} Item */
/** @typedef {{ item: Item, off: number }} Seat */

const middle = [1250, 500, 380, 560];
const sizes = [1, 0.8, 0.66, 0.55];
const shades = [1, 0.8, 0.5, 0.28];
const row = { top: 200, gap: 176, high: 158 };
const grid = { x: 776, step: 160, wide: 142, tall: 210, rows: [350, 680] };

/** @param {unknown} value @returns {boolean} */
function isItem(value) {
  const one = /** @type {Record<string, unknown>} */ (value);
  return typeof one === "object" && one !== null && typeof one.key === "string" && typeof one.title === "string" && (one.poster === null || typeof one.poster === "string");
}

/** @param {Item[]} items @param {string | null} pick @returns {Seat[]} */
export function seats(items, pick) {
  const n = items.length;
  const up = Math.max(0, items.findIndex((item) => item.key === pick));
  return items
    .map((item, i) => {
      const on = (i - up + n) % n;
      return { item, off: on > n / 2 ? on - n : on };
    })
    .filter((seat) => Math.abs(seat.off) <= 3)
    .sort((a, b) => Math.abs(b.off) - Math.abs(a.off) || a.off - b.off);
}

/** @param {number} off @returns {number} */
export function seatX(off) {
  const far = Math.abs(off);
  return middle[0] + (far === 0 ? 0 : Math.sign(off) * (250 + (far - 1) * 105));
}

/** @param {Pen} pen @param {Item[]} items @param {string | null} pick @param {string} tone @param {number} a @param {number} moved */
function carousel(pen, items, pick, tone, a, moved) {
  const all = seats(items, pick);
  const up = all[all.length - 1].item;
  pen.lamp(1250, 520, 560, tone, 0.2 * a);
  all.forEach(({ item, off }, i) => {
    const far = Math.abs(off);
    const g = ease(a * 1.4 - far * 0.1);
    const x = middle[0] + (seatX(off) - middle[0]) * g;
    const size = sizes[far];
    poster(pen, item, x, middle[1], middle[2] * size, middle[3] * size, g * shades[far], { skew: -Math.sign(off) * (far === 0 ? 0 : 0.75), words: far < 2 ? 44 * size : 0, seed: i + 1 });
  });
  pen.settle(a);
  pen.lock(middle[0], middle[1], 420, 600, tone, a * moved, moved);
  const under = typeof up.share === "number";
  if (typeof up.share === "number") pen.meter(middle[0] - 190, 838, middle[2], 14, up.share * a, tone, a * moved);
  if (up.label) pen.text(pen.clip(up.label, 560, 36, 500, true), middle[0], under ? 882 : 866, 36, lookTheme.soft, a * moved, "center", 500, true);
}

/** @param {Pen} pen @param {(Item & { value: string, about: string, tone: string })[]} rows @param {number} a @param {number} moved */
function downloads(pen, rows, a, moved) {
  rows.slice(0, 4).forEach((one, j) => {
    const g = ease(a * 1.5 - j * 0.1) * moved;
    const y = row.top + j * row.gap;
    pen.card(700, y, 1124, row.high, g, { on: j === 0, c: one.tone });
    const right = pen.wide(one.value, 42, 700);
    pen.text(pen.clip(one.title, 906 - right, 42, 700), 846, y + 44, 42, lookTheme.ink, g, "left", 700);
    pen.text(pen.clip(one.about, 906, 32, 500, true), 846, y + 88, 32, lookTheme.soft, g, "left", 500, true);
    pen.text(one.value, 1788, y + 48, 42, one.tone, g, "right", 700);
    pen.meter(846, y + 118, 942, 14, (one.share ?? 0) * g, one.tone, g);
    poster(pen, one, 768, y + 79, 88, 130, ease(a * 1.5 - j * 0.1), { seed: j + 1 });
  });
  pen.settle(a);
}

/** @param {{ name: string, posters: Item[] }[]} rows @returns {{ item: Item, x: number, y: number, r: number }[]} */
export function places(rows) {
  return rows.slice(0, 2).flatMap((one, r) => one.posters.slice(0, 7).map((item, i) => ({ item, x: grid.x + i * grid.step, y: grid.rows[r], r })));
}

/** @param {Pen} pen @param {{ name: string, posters: Item[] }[]} rows @param {string | null} pick @param {number} a @param {number} moved */
function shelves(pen, rows, pick, a, moved) {
  rows.slice(0, 2).forEach((one, r) => pen.text(one.name, grid.x - 71, grid.rows[r] - 136, 38, lookTheme.ink, ease(a * 1.8) * moved, "left", 700));
  const all = places(rows);
  all.forEach(({ item, x, y }, i) => poster(pen, item, x, y, grid.wide, grid.tall, ease(a * 1.8 - i * 0.05) * (pick === null || pick === item.key ? 1 : 0.45), { words: 28, seed: i + 1 }));
  pen.settle(a);
  const up = all.find(({ item }) => item.key === pick);
  if (up !== undefined) pen.lock(up.x, up.y, grid.wide + 26, grid.tall + 26, "civic", a * moved, moved);
}

const outline = { key: "", title: "", poster: null };

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits(_tab, draw) {
    if (draw.look === "posters") return Array.isArray(draw.posters) && draw.posters.length > 0 && draw.posters.every(isItem);
    if (draw.look === "list") return Array.isArray(draw.rows) && draw.rows.length > 0 && draw.rows.every((one) => isItem(one) && ["value", "about", "tone"].every((name) => typeof one[name] === "string"));
    return draw.look === "rows" && Array.isArray(draw.rows) && draw.rows.length > 0 && draw.rows.every((one) => typeof one?.name === "string" && Array.isArray(one.posters) && one.posters.every(isItem));
  },
  paint(pen, f) {
    const draw = /** @type {Record<string, any>} */ (f.draw);
    const moved = pen.scatter > 0.02 ? 1 - ease(pen.scatter * 1.5) : 1;
    if (draw.look === "posters") carousel(pen, draw.posters, f.pick, f.body.tone, f.a, moved);
    else if (draw.look === "list") downloads(pen, draw.rows, f.a, moved);
    else shelves(pen, draw.rows, f.pick, f.a, moved);
  },
  bare(pen, f) {
    if (f.tab === "everything") shelves(pen, [0, 1].map(() => ({ name: "", posters: Array.from({ length: 7 }, () => outline) })), null, f.a, 1);
    else if (f.tab === "downloads") for (let j = 0; j < 4; j++) pen.card(700, row.top + j * row.gap, 1124, row.high, f.a, { c: "slab" });
    else for (const off of [-3, 3, -2, 2, -1, 1, 0]) poster(pen, outline, seatX(off), middle[1], middle[2] * sizes[Math.abs(off)], middle[3] * sizes[Math.abs(off)], f.a * shades[Math.abs(off)], { skew: -Math.sign(off) * (off === 0 ? 0 : 0.75) });
  },
  spots(f) {
    const draw = f.draw;
    if (draw === null) return [];
    if (draw.look === "rows") return places(draw.rows).map(({ item, x, y }) => ({ key: item.key, pick: item.key, box: [x - 78, y - 112, x + 78, y + 112] }));
    if (draw.look !== "posters") return [];
    return seats(draw.posters, f.pick).filter((seat) => seat.off !== 0).map(({ item, off }) => {
      const far = Math.abs(off);
      const near = [0, 212, 388, 468][far], end = [0, 386, 466, 554][far];
      const high = (middle[3] * sizes[far]) / 2;
      return { key: item.key, pick: item.key, box: off > 0 ? [middle[0] + near, middle[1] - high, middle[0] + end, middle[1] + high] : [middle[0] - end, middle[1] - high, middle[0] - near, middle[1] + high] };
    });
  },
  rests: () => true,
};
