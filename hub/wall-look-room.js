// @ts-check
import { lookTheme } from "./wall-look-pen.js";
import { bedroom } from "./wall-look-things.js";

export const cardsMost = 4;
const ringAcross = 46;

/** @param {unknown} picked @returns {boolean} */
const ringsRight = (picked) => picked === undefined || picked === null || (typeof picked === "object" && ["lamp", "big"].every((key) => {
  const at = /** @type {Record<string, unknown>} */ (picked)[key];
  return at === null || (typeof at === "number" && Number.isInteger(at) && at >= 0 && at < cardsMost);
}));

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 1,
  fits: (_tab, draw) => draw.kind === "room" && ringsRight(draw.picked) && [draw.lamp, draw.big].every((level) => typeof level === "number" && level >= 0 && level <= 1) && Array.isArray(draw.cards) && draw.cards.length <= cardsMost && draw.cards.every((/** @type {unknown} */ card) => Array.isArray(card) && card.length === 3 && card.every((one) => typeof one === "string")),
  paint(pen, f) {
    const draw = /** @type {{ lamp: number, big: number, open?: boolean, cards: [string, string, string][], picked?: { lamp: number | null, big: number | null } | null }} */ (f.draw);
    const t = f.still ? 6 : f.t;
    pen.model((/** @type {import("./wall-look-pen.js").Pen} */ one, /** @type {number} */ at) => bedroom(one, at, { lamp: draw.lamp, big: draw.big, open: draw.open === true, a: f.a }), t, 1130, 660, 62, f.a, { flat: true, yaw: 0.78, spin: f.spin, sway: 0.04 });
    const picked = draw.picked ?? null;
    if (picked !== null) {
      for (const [card, place] of /** @type {[number | null, [number, number, number]][]} */ ([[picked.lamp, [3, -2.8, 3]], [picked.big, [0, 0.6, 4.5]]])) {
        if (card === null) continue;
        const [x, y] = pen.project(place);
        pen.arc(x, y, ringAcross, 0, Math.PI * 2, "next", 5, f.a);
      }
    }
    draw.cards.forEach(([name, words, tone], at) => {
      const y = 192 + at * 176;
      const size = words.length > 7 ? 38 : 44;
      const g = Math.max(0, Math.min(1, f.a * 1.8 - at * 0.12));
      const level = picked === null ? null : at === picked.lamp ? draw.lamp : at === picked.big ? draw.big : null;
      pen.card(1590, y, 234, 156, g, level === null ? { c: tone } : { c: "next", on: true });
      if (level !== null && level > 0) pen.meter(1614, y + 134, 186, 8, level, "next", g);
      pen.text(pen.clip(name, 214, 28, 500, true), 1707, y + 50, 28, lookTheme.soft, g, "center", 500, true);
      pen.text(pen.clip(words, 214, size, 700), 1707, y + 104, size, tone, g, "center", 700);
    });
  },
  bare(pen, f) {
    pen.model((/** @type {import("./wall-look-pen.js").Pen} */ one, /** @type {number} */ at) => bedroom(one, at, { lamp: 0, big: 0 }), 6, 1130, 660, 62, f.a, { flat: true, yaw: 0.78, sway: 0 });
  },
};
