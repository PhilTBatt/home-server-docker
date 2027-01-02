// @ts-check
import { finished, within } from "./finished.js";
import { ease, lookTheme } from "./wall-look-pen.js";
import { bedroom } from "./wall-look-things.js";

export const cardsMost = 4;
const ringAcross = 46;
const frame = /** @type {const} */ ([703, 167, 806, 757]);
const layers = ["none", "big", "lamp"];
const nobody = () => undefined;
const versionPattern = /^[0-9a-f]{16}$/;

/** @typedef {[number, number]} Spot */
/** @typedef {{ v: string, lamp: Spot | null, big: Spot | null }} OwnPicture */

/** @type {{ lamp: Spot, big: Spot }} */
export const usualSpots = { lamp: [0.857, 0.46], big: [0.463, 0.344] };

/** @param {OwnPicture | null} own @returns {string[]} */
export const roomAddresses = (own) => layers.map((layer) => (own === null ? `/pictures/room-${layer}.webp` : `/api/wall/room/${layer}?v=${own.v}`));

/** @param {unknown} spot @returns {boolean} */
const spotRight = (spot) => spot === null || (Array.isArray(spot) && spot.length === 2 && spot.every((one) => typeof one === "number" && one >= 0 && one <= 1));

/** @param {unknown} own @returns {boolean} */
function pictureRight(own) {
  if (own === undefined || own === null) return true;
  const { v, lamp, big } = /** @type {Record<string, unknown>} */ (own);
  return typeof v === "string" && versionPattern.test(v) && spotRight(lamp) && spotRight(big);
}

/**
 * @param {import("./wall-look-pen.js").Pen} pen @param {import("./wall-look-pen.js").LookFrame} f
 * @param {{ lamp: number, big: number, open?: boolean, own: OwnPicture | null }} now
 * @returns {{ lamp: Spot | null, big: Spot | null }}
 */
function paintRoom(pen, f, now) {
  const { state, shots } = finished(roomAddresses(now.own), pen.again);
  if (state === "waiting") return { lamp: null, big: null };
  if (state === "missing") {
    pen.model((/** @type {import("./wall-look-pen.js").Pen} */ one, /** @type {number} */ at) => bedroom(one, at, { lamp: now.lamp, big: now.big, open: now.open === true, a: f.a }), f.still ? 6 : f.t, 1130, 660, 62, f.a, { flat: true, yaw: 0.78, spin: f.spin, sway: 0.04 });
    const at = (/** @type {[number, number, number]} */ place) => /** @type {Spot} */ (pen.project(place).slice(0, 2));
    return { lamp: at([3, -2.8, 3]), big: at([0, 0.6, 4.5]) };
  }
  const k = pen.k;
  const a = Math.min(1, f.a) * (1 - ease(pen.scatter * 1.5));
  const box = within(shots[0], ...frame);
  k.save();
  [1, now.big, now.lamp].forEach((level, at) => {
    if (level <= 0) return;
    k.globalCompositeOperation = at === 0 ? "source-over" : "screen";
    k.globalAlpha = a * level;
    k.drawImage(/** @type {any} */ (shots[at]), box.x, box.y, box.w, box.h);
  });
  k.restore();
  const spots = now.own ?? usualSpots;
  const at = (/** @type {Spot | null} */ spot) => /** @type {Spot | null} */ (spot === null ? null : [box.x + spot[0] * box.w, box.y + spot[1] * box.h]);
  return { lamp: at(spots.lamp), big: at(spots.big) };
}

/** @param {unknown} picked @returns {boolean} */
const ringsRight = (picked) => picked === undefined || picked === null || (typeof picked === "object" && ["lamp", "big"].every((key) => {
  const at = /** @type {Record<string, unknown>} */ (picked)[key];
  return at === null || (typeof at === "number" && Number.isInteger(at) && at >= 0 && at < cardsMost);
}));

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 1,
  fits: (_tab, draw) => draw.kind === "room" && ringsRight(draw.picked) && pictureRight(draw.picture) && [draw.lamp, draw.big].every((level) => typeof level === "number" && level >= 0 && level <= 1) && Array.isArray(draw.cards) && draw.cards.length <= cardsMost && draw.cards.every((/** @type {unknown} */ card) => Array.isArray(card) && card.length === 3 && card.every((one) => typeof one === "string")),
  paint(pen, f) {
    const draw = /** @type {{ lamp: number, big: number, open?: boolean, cards: [string, string, string][], picked?: { lamp: number | null, big: number | null } | null, picture?: OwnPicture | null }} */ (f.draw);
    const spots = paintRoom(pen, f, { lamp: draw.lamp, big: draw.big, open: draw.open, own: draw.picture ?? null });
    const picked = draw.picked ?? null;
    if (picked !== null) {
      for (const [card, spot] of /** @type {[number | null, Spot | null][]} */ ([[picked.lamp, spots.lamp], [picked.big, spots.big]])) {
        if (card !== null && spot !== null) pen.arc(spot[0], spot[1], ringAcross, 0, Math.PI * 2, "next", 5, f.a);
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
  moves: (f) => (finished(roomAddresses(f.draw?.picture ?? null), nobody).state === "missing" ? null : [0, 0, 0, 0]),
  rests: (f) => finished(roomAddresses(f.draw?.picture ?? null), nobody).state === "ready",
  bare(pen, f) {
    pen.model((/** @type {import("./wall-look-pen.js").Pen} */ one, /** @type {number} */ at) => bedroom(one, at, { lamp: 0, big: 0 }), 6, 1130, 660, 62, f.a, { flat: true, yaw: 0.78, sway: 0 });
  },
};
