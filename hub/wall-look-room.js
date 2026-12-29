// @ts-check
import { lookTheme } from "./wall-look-pen.js";
import { bedroom } from "./wall-look-things.js";

export const cardsMost = 4;

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 1,
  fits: (_tab, draw) => draw.kind === "room" && [draw.lamp, draw.big].every((level) => typeof level === "number" && level >= 0 && level <= 1) && Array.isArray(draw.cards) && draw.cards.length <= cardsMost && draw.cards.every((/** @type {unknown} */ card) => Array.isArray(card) && card.length === 3 && card.every((one) => typeof one === "string")),
  paint(pen, f) {
    const draw = /** @type {{ lamp: number, big: number, open?: boolean, cards: [string, string, string][] }} */ (f.draw);
    const t = f.still ? 6 : f.t;
    pen.model((/** @type {import("./wall-look-pen.js").Pen} */ one, /** @type {number} */ at) => bedroom(one, at, { lamp: draw.lamp, big: draw.big, open: draw.open === true, a: f.a }), t, 1130, 660, 62, f.a, { flat: true, yaw: 0.78, spin: f.spin, sway: 0.04 });
    draw.cards.forEach(([name, words, tone], at) => {
      const y = 192 + at * 176;
      const g = Math.max(0, Math.min(1, f.a * 1.8 - at * 0.12));
      pen.card(1590, y, 234, 156, g, { c: tone });
      pen.text(pen.clip(name, 214, 28, 500, true), 1707, y + 50, 28, lookTheme.soft, g, "center", 500, true);
      pen.text(pen.clip(words, 214, 44, 700), 1707, y + 104, 44, tone, g, "center", 700);
    });
  },
  bare(pen, f) {
    pen.model((/** @type {import("./wall-look-pen.js").Pen} */ one, /** @type {number} */ at) => bedroom(one, at, { lamp: 0, big: 0 }), 6, 1130, 660, 62, f.a, { flat: true, yaw: 0.78, sway: 0 });
  },
};
